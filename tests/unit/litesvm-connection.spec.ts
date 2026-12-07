// LiteSVM 어댑터(tests/support/litesvm-connection.ts)가 RPC처럼 구는지: 앱 없이 체인 하나로 확인한다.
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  SendTransactionError,
  type Signer,
  SystemProgram,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { expect, test } from "@playwright/test";

import { intentOfInstructions, LiteSvmChain, LiteSvmConnection, MAX_BLOCKHASH_AGE } from "../support/litesvm-connection";

function setup(slotMs?: number) {
  const chain = LiteSvmChain.create({ slotMs });
  const conn = new LiteSvmConnection(chain);
  const payer = Keypair.generate();
  chain.airdrop(payer.publicKey, 10n * BigInt(LAMPORTS_PER_SOL));
  return { chain, conn, payer };
}

async function signed(conn: LiteSvmConnection, payer: Keypair, ixs: TransactionInstruction[], signers: Signer[] = []) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash();
  const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
  tx.sign(payer, ...signers);
  return { raw: tx.serialize(), lastValidBlockHeight };
}

const transfer = (from: Keypair, lamports: number) =>
  SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: Keypair.generate().publicKey, lamports });

test("같은 바이트를 다시 보내면 already been processed, skipPreflight면 같은 서명이고 실행은 한 번", async () => {
  const { chain, conn, payer } = setup();
  const { raw } = await signed(conn, payer, [transfer(payer, 1_000_000)]);
  const sig = await conn.sendRawTransaction(raw);
  const again = await conn.sendRawTransaction(raw).catch((e: Error) => e);
  expect(again).toBeInstanceOf(SendTransactionError);
  expect((again as Error).message).toContain("This transaction has already been processed");
  expect(await conn.sendRawTransaction(raw, { skipPreflight: true })).toBe(sig);
  expect(chain.executedCount(sig)).toBe(1);
  expect(chain.executedIntentCount(raw)).toBe(1);
});

test("사전 점검 실패는 web3.js SendTransactionError 모양(메시지에 오류와 마지막 로그), 체인에는 안 들어감", async () => {
  const { chain, conn, payer } = setup();
  const before = chain.lamports(payer.publicKey);
  const { raw } = await signed(conn, payer, [transfer(payer, 100 * LAMPORTS_PER_SOL)]);
  const err = await conn.sendRawTransaction(raw).catch((e: Error) => e);
  expect(err).toBeInstanceOf(SendTransactionError);
  const msg = (err as Error).message;
  expect(msg).toContain("Simulation failed.");
  expect(msg).toContain("Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1");
  expect(msg).toMatch(/Transfer: insufficient lamports/); // 로그가 메시지에 실린다
  expect((err as SendTransactionError).logs?.length).toBeGreaterThan(0);
  expect(chain.landed()).toHaveLength(0);
  expect(chain.lamports(payer.publicKey)).toBe(before); // 수수료도 안 냄
});

test("skipPreflight면 실패하는 거래도 들어가 수수료를 내고, 상태와 getTransaction에 err", async () => {
  const { chain, conn, payer } = setup();
  const before = chain.lamports(payer.publicKey);
  const { raw } = await signed(conn, payer, [transfer(payer, 100 * LAMPORTS_PER_SOL)]);
  const sig = await conn.sendRawTransaction(raw, { skipPreflight: true });
  const { value } = await conn.getSignatureStatuses([sig, "1111111111111111111111111111111111111111111111111111111111111111"]);
  expect(value[0]).toMatchObject({ err: { InstructionError: [0, { Custom: 1 }] }, confirmationStatus: "confirmed" });
  expect(value[1]).toBeNull(); // 모르는 서명
  const tx = await conn.getTransaction(sig);
  expect(tx?.meta.err).toEqual({ InstructionError: [0, { Custom: 1 }] });
  expect(tx?.meta.fee).toBe(5000);
  expect(chain.lamports(payer.publicKey)).toBe(before - 5000);
  expect(chain.executedCount(sig)).toBe(0); // 성공한 실행은 아니다
});

test("블록해시는 150블록 유효하고, expireBlockhash 뒤에는 Blockhash not found(skipPreflight면 버려짐)", async () => {
  const { chain, conn, payer } = setup();
  const h0 = await conn.getBlockHeight();
  const { raw, lastValidBlockHeight } = await signed(conn, payer, [transfer(payer, 1_000_000)]);
  expect(lastValidBlockHeight - MAX_BLOCKHASH_AGE - h0).toBeGreaterThanOrEqual(0); // 같은 슬롯이거나 바로 다음
  expect(lastValidBlockHeight - MAX_BLOCKHASH_AGE - h0).toBeLessThanOrEqual(1);
  chain.expireBlockhash();
  expect(await conn.getBlockHeight()).toBeGreaterThan(lastValidBlockHeight);
  await expect(conn.sendRawTransaction(raw)).rejects.toThrow(/Transaction simulation failed: Blockhash not found/);
  const sig = await conn.sendRawTransaction(raw, { skipPreflight: true });
  expect((await conn.getSignatureStatuses([sig])).value[0]).toBeNull();
  const fresh = await signed(conn, payer, [transfer(payer, 1_000_000)]);
  await conn.sendRawTransaction(fresh.raw); // 새 블록해시는 된다
});

test("블록 높이는 시간으로 오른다(slotMs)", async () => {
  const { conn } = setup(5);
  const h0 = await conn.getBlockHeight();
  const b0 = (await conn.getLatestBlockhash()).blockhash;
  await new Promise((r) => setTimeout(r, 40));
  expect(await conn.getBlockHeight()).toBeGreaterThan(h0);
  expect((await conn.getLatestBlockhash()).blockhash).not.toBe(b0);
});

test("faults: 상태 조회 429, 들어간 뒤 fetch failed, 버려진 거래, processed 먼저, failNext", async () => {
  const { chain, conn, payer } = setup();

  conn.faults.statusErrorsLeft = 1;
  const s1 = await conn.sendRawTransaction((await signed(conn, payer, [transfer(payer, 1_000_000)])).raw);
  await expect(conn.getSignatureStatuses([s1])).rejects.toThrow(/^429 Too Many Requests/);
  expect((await conn.getSignatureStatuses([s1])).value[0]?.confirmationStatus).toBe("confirmed");

  conn.faults.sendThrowsAfterLanding = 1;
  const t2 = await signed(conn, payer, [transfer(payer, 2_000_000)]);
  await expect(conn.sendRawTransaction(t2.raw)).rejects.toThrow("fetch failed");
  expect(chain.executedIntentCount(t2.raw)).toBe(1); // 응답만 잃었고 거래는 들어갔다

  conn.faults.dropSends = 1;
  const t3 = await signed(conn, payer, [transfer(payer, 3_000_000)]);
  const s3 = await conn.sendRawTransaction(t3.raw);
  expect((await conn.getSignatureStatuses([s3])).value[0]).toBeNull();
  expect(await conn.sendRawTransaction(t3.raw, { skipPreflight: true })).toBe(s3); // 다시 보내면 들어간다
  expect(chain.executedCount(s3)).toBe(1);

  conn.faults.confirmLagPolls = 1;
  const s4 = await conn.sendRawTransaction((await signed(conn, payer, [transfer(payer, 4_000_000)])).raw);
  expect((await conn.getSignatureStatuses([s4])).value[0]?.confirmationStatus).toBe("processed");
  expect((await conn.getSignatureStatuses([s4])).value[0]?.confirmationStatus).toBe("confirmed");

  conn.failNext("getAccountInfo", 2);
  await expect(conn.getAccountInfo(payer.publicKey)).rejects.toThrow(/429/);
  await expect(conn.getAccountInfo(payer.publicKey)).rejects.toThrow(/429/);
  expect((await conn.getAccountInfo(payer.publicKey))?.lamports).toBeGreaterThan(0);
  expect(conn.calls.getAccountInfo).toBe(3);
});

test("getTransaction의 pre/postTokenBalances(이 거래에서 만든 계정은 pre에 없다)", async () => {
  const { chain, conn, payer } = setup();
  const mint = Keypair.generate();
  const alice = Keypair.generate().publicKey;
  const aliceAta = getAssociatedTokenAddressSync(mint.publicKey, alice);
  const payerAta = getAssociatedTokenAddressSync(mint.publicKey, payer.publicKey);
  const rent = await conn.getMinimumBalanceForRentExemption(MINT_SIZE);
  const setupIxs = [
    SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: mint.publicKey, space: MINT_SIZE, lamports: rent, programId: TOKEN_PROGRAM_ID }),
    createInitializeMint2Instruction(mint.publicKey, 6, payer.publicKey, null),
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, payerAta, payer.publicKey, mint.publicKey),
    createMintToInstruction(mint.publicKey, payerAta, payer.publicKey, 5_000_000n),
  ];
  await conn.sendRawTransaction((await signed(conn, payer, setupIxs, [mint])).raw);
  const sig = await conn.sendRawTransaction(
    (
      await signed(conn, payer, [
        createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, aliceAta, alice, mint.publicKey),
        createTransferCheckedInstruction(payerAta, mint.publicKey, aliceAta, payer.publicKey, 1_250_000n, 6),
      ])
    ).raw,
  );
  const meta = (await conn.getTransaction(sig, { maxSupportedTransactionVersion: 0 }))!.meta;
  const of = (list: typeof meta.preTokenBalances, owner: string) => list.find((b) => b.owner === owner)?.uiTokenAmount;
  expect(of(meta.preTokenBalances, payer.publicKey.toBase58())).toEqual({ amount: "5000000", decimals: 6, uiAmount: 5, uiAmountString: "5" });
  expect(of(meta.postTokenBalances, payer.publicKey.toBase58())).toEqual({ amount: "3750000", decimals: 6, uiAmount: 3.75, uiAmountString: "3.75" });
  expect(of(meta.preTokenBalances, alice.toBase58())).toBeUndefined();
  expect(of(meta.postTokenBalances, alice.toBase58())?.amount).toBe("1250000");
  expect(meta.postTokenBalances.every((b) => b.mint === mint.publicKey.toBase58() && b.programId === TOKEN_PROGRAM_ID.toBase58())).toBe(true);
  expect(chain.executedCount(sig)).toBe(1);
});

test("snapshot·restore: 상태와 기록을 되돌린다", async () => {
  const { chain, conn, payer } = setup();
  const snap = chain.snapshot();
  const before = chain.lamports(payer.publicKey);
  const { raw } = await signed(conn, payer, [transfer(payer, 1_000_000)]);
  const sig = await conn.sendRawTransaction(raw);
  chain.restore(snap);
  expect(chain.lamports(payer.publicKey)).toBe(before);
  expect((await conn.getSignatureStatuses([sig])).value[0]).toBeNull();
  expect(await conn.sendRawTransaction(raw)).toBe(sig); // 되돌린 뒤에는 다시 들어간다
});

test("없는 RPC 메서드는 바로 알려 주고, 연결 자체는 thenable이 아니다", async () => {
  const { conn, payer } = setup();
  const anyConn = conn as unknown as Record<string, unknown>;
  expect(() => (anyConn.getParsedTransaction as () => unknown)()).toThrow(/getParsedTransaction\(\)는 아직 없습니다/);
  expect(anyConn.then).toBeUndefined();
  expect(await Promise.resolve(conn)).toBe(conn);
  expect(intentOfInstructions([transfer(payer, 1)], payer.publicKey)).toMatch(/^[0-9a-f]{64}$/);
});
