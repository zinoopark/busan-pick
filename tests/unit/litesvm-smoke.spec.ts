// LiteSVM + PGlite 위에서 앱의 서버 모듈(ito.ts)로 계약 셋(발행·명부·시장)을 돈다(SOL·네트워크 안 씀). pnpm test:unit
// 토큰(Token-2022 + 양도 제한 hook) → 공고 → 우선 청약 대상 → 우선 청약 2 → 마감 → 일반 청약 2 → 마감
// → 배정(발행 + 명부) → 상장 + 풀 → 매수 → 배당 선언·받기. 그리고 실서비스 규칙: 양도 제한(KYC), hook 직접 부르기 막기,
// 관리자 정족수(2-of-3), 기한 환불, 배당 기준(선언 때의 보유량).
import { bootHarness, type Harness } from "../support/harness";

import { Metadata } from "@metaplex-foundation/mpl-token-metadata";
import { createTransferCheckedInstruction, getMint, getTokenMetadata, getTransferHook, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { type Connection, Keypair, type PublicKey, TransactionInstruction } from "@solana/web3.js";
import { expect, test } from "@playwright/test";

import { sendIxs, useConnectionsForTests } from "../../app/.server/real/chain/connection";
import { balances, ensureShareAtaIx, metadataPda, mintSupply, mintToIxs, shareAta } from "../../app/.server/real/chain/tokens";
import { sendUnits } from "../../app/.server/real/chain/units";
import { JAEMO, TOKEN_META } from "../../app/.server/real/config";
import * as ito from "../../app/.server/real/ito";
import * as P from "../../app/.server/real/program";
import { complianceKeypair, pk } from "../../app/.server/real/registry";
import { intentOfInstructions } from "../support/litesvm-connection";

let h: Harness;

test.beforeAll(async () => {
  h = await bootHarness();
  test.info().annotations.push({ type: "boot(ms)", description: JSON.stringify(h.timings) });
});

test.beforeEach(async () => {
  await h.reset();
});

const asConnection = (c: unknown) => c as Connection;
const clean = (s: string) => s.replace(/\0/g, "").trim();

/** 토큰 계정(ATA가 아닌 PDA 금고 포함)의 잔액 */
function vaultAmount(address: PublicKey): bigint {
  const info = h.chain.account(address);
  return info ? info.data.readBigUInt64LE(64) : 0n;
}

async function krwOf(owners: PublicKey[]) {
  return Promise.all(owners.map(async (o) => (await balances(o, [h.krwMint]))[0]));
}

test("ITO 한 바퀴: 토큰(Token-2022)·공고·우선/일반 청약·배정·상장·풀·매수·배당(명부)", async () => {
  const t0 = performance.now();
  const [d0, d1, , d3, d4, d5] = h.wallets.demo;
  const shop = h.wallets.shops.jaemo;
  const dbsec = h.wallets.dbsec;
  const compliance = complianceKeypair(h.reg);
  const price = BigInt(JAEMO.price);

  // ── 시드(KRW 토큰과 이름, 환전 지갑, 세 프로그램 설정, KYC) ──
  expect(await P.configExists()).toBe(true);
  const krwMd = await Metadata.fromAccountAddress(asConnection(h.rpc), metadataPda(h.krwMint));
  expect({ name: clean(krwMd.data.name), symbol: clean(krwMd.data.symbol) }).toEqual(TOKEN_META.krw);
  expect(await balances(h.wallets.exchange.publicKey, [h.usdcMint, h.krwMint])).toEqual([1_000_000n * 10n ** 6n, 1_000_000_000n]);
  expect(await P.fetchInvestors([d0.publicKey, dbsec.publicKey, shop.publicKey])).toEqual([true, true, true]);
  const startKrw = await krwOf([d0.publicKey, d1.publicKey, d3.publicKey, d4.publicKey, d5.publicKey]);
  expect(startKrw).toEqual(Array(5).fill(10_000_000_000n));

  // ── 가게 토큰(Token-2022: 양도 제한 hook + 이름) → ITO 공고(명부에 증권 등록) → 풀 ──
  const mintKp = Keypair.generate();
  const mint = mintKp.publicKey;
  const u = await ito.openUnits({ mint: mintKp, name: JAEMO.tokenName, symbol: JAEMO.symbol, shop: shop.publicKey, lpProvider: dbsec.publicKey, terms: JAEMO, compliance });
  await sendUnits([u.open], { first: u.mint });
  await sendUnits([u.pool, ...(await ito.holdingUnits(mint, [dbsec.publicKey]))]);
  const mintInfo = await getMint(asConnection(h.rpc), mint, "confirmed", TOKEN_2022_PROGRAM_ID);
  expect(mintInfo.mintAuthority?.toBase58()).toBe(P.itoPda(mint).toBase58()); // 발행 권한은 계약(ITO PDA)에만
  expect(mintInfo.decimals).toBe(0);
  expect(getTransferHook(mintInfo)?.programId.toBase58()).toBe(P.registryProgramId().toBase58()); // 양도 제한 = 명부
  const md = await getTokenMetadata(asConnection(h.rpc), mint, "confirmed", TOKEN_2022_PROGRAM_ID);
  expect({ name: md?.name, symbol: md?.symbol }).toEqual({ name: JAEMO.tokenName, symbol: JAEMO.symbol });
  const ito0 = await P.fetchIto(mint);
  expect(ito0?.phase).toBe(P.PHASE.priority);
  expect(ito0!.closeAt).toBeGreaterThan(Date.now() / 1000 + 29 * 86_400);

  // ── 우선 청약 대상 + 우선 청약 2(요청 22,000 > 우선 몫 18,000 → 비례 배정) ──
  const pri = await Promise.all(
    ([[d0, 12_000], [d1, 10_000]] as const).map(([k, q]) => ito.subscribeUnit(mint, k, q, P.PHASE.priority, { grant: compliance, holding: true })),
  );
  await sendUnits(pri);
  expect(await krwOf([d0.publicKey, d1.publicKey])).toEqual([10_000_000_000n - 12_000n * price, 10_000_000_000n - 10_000n * price]);
  expect(vaultAmount(P.escrowPda(mint))).toBe(22_000n * price);

  // ── 우선 마감 + 일반 청약 2. 요청 80,000 > 일반 몫 72,000 ──
  const close1 = await ito.closeUnit(mint, (await P.fetchIto(mint))!, P.PHASE.priority, compliance);
  const gen = await Promise.all([d3, d4].map((k) => ito.subscribeUnit(mint, k, 40_000, P.PHASE.general, { holding: true })));
  await sendUnits(gen, { first: close1 });
  expect(await P.fetchIto(mint)).toMatchObject({ phase: P.PHASE.general, generalCap: JAEMO.offerQty - JAEMO.priorityQty, generalRequested: 80_000, subCount: 4 });

  // 같은 기간에 두 번 청약하면 계약이 거절한다: 앱의 job()이 보는 "already in use"가 메시지에 있어야 한다
  const again = await sendIxs([await P.ixSubscribe(mint, d3.publicKey, 1, P.PHASE.general)], [d3]).catch((e: Error) => e);
  expect(again).toBeInstanceOf(Error);
  expect(String((again as Error).message)).toMatch(/already in use/);

  // ── 일반 마감 + 배정(발행 + 명부 기록) ──
  const round = await ito.settleAll(mint, [d0, d1, d3, d4].map((k) => k.publicKey), compliance);
  await sendUnits(round.units, { first: round.close });
  const work = [
    { k: d0, allocated: 9_818n }, // 12,000 × 18,000 / 22,000
    { k: d1, allocated: 8_181n }, // 10,000 × 18,000 / 22,000
    { k: d3, allocated: 36_000n }, // 40,000 × 72,000 / 80,000
    { k: d4, allocated: 36_000n },
  ];
  for (const w of work) expect((await balances(w.k.publicKey, [mint]))[0], w.k.publicKey.toBase58()).toBe(w.allocated);
  const holdings = await P.fetchHoldings(mint, work.map((w) => shareAta(mint, w.k.publicKey)));
  expect(holdings.map((x) => BigInt(x!.balance))).toEqual(work.map((w) => w.allocated)); // 명부 = 토큰 잔액
  const allocatedTotal = work.reduce((acc, w) => acc + w.allocated, 0n); // 89,999
  expect(await P.fetchIto(mint)).toMatchObject({ phase: P.PHASE.settling, settledCount: 4, subCount: 4, allocatedTotal: Number(allocatedTotal) });
  expect(await mintSupply(mint)).toBe(allocatedTotal);
  expect(vaultAmount(P.escrowPda(mint))).toBe(allocatedTotal * price);

  // ── 상장(대금 나누기 + 유동성 몫 발행) + DB증권이 풀에 첫 유동성 ──
  await sendUnits(await ito.listPrepUnits(mint, { lp: dbsec.publicKey, shop: shop.publicKey, krwMint: h.krwMint }));
  const list = await ito.listUnit(mint, (await P.fetchIto(mint))!, { lp: dbsec, shop: shop.publicKey, krwMint: h.krwMint, compliance });
  await sendUnits([list!]);
  const liquidity = BigInt(JAEMO.liquidityQty);
  expect((await P.fetchIto(mint))?.phase).toBe(P.PHASE.listed);
  expect(await P.fetchReserves([mint])).toEqual([{ share: JAEMO.liquidityQty, krw: JAEMO.liquidityQty * JAEMO.price }]);
  const shopKrw = allocatedTotal * price - liquidity * price; // 가게 몫 = 에스크로 - 유동성 몫
  expect(await krwOf([shop.publicKey, dbsec.publicKey])).toEqual([shopKrw, 0n]);
  expect(await mintSupply(mint)).toBe(allocatedTotal + liquidity);
  expect(vaultAmount(P.escrowPda(mint))).toBe(0n);

  // ── 매수 100개(exact out, 시장 프로그램). 계약의 amount_in_exact_out과 같은 식으로 기대값을 셈 ──
  const [r0] = await P.fetchReserves([mint]);
  const buyQty = 100;
  const krwIn = BigInt(Math.floor((r0!.krw * buyQty * 1000) / ((r0!.share - buyQty) * 997)) + 1); // 1,013,141
  await sendUnits(await ito.holdingUnits(mint, [d5.publicKey]));
  const swapSig = await sendIxs(
    [await P.ixSwap({ shareMint: mint, user: d5.publicKey, krwToShare: true, exactOut: true, amount: buyQty, limit: Number(krwIn) })],
    [d5],
  );
  expect(await P.fetchReserves([mint])).toEqual([{ share: r0!.share - buyQty, krw: r0!.krw + Number(krwIn) }]);
  expect(await balances(d5.publicKey, [mint, h.krwMint])).toEqual([BigInt(buyQty), 10_000_000_000n - krwIn]);
  const tx = await h.rpc.getTransaction(swapSig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  type Balances = { owner?: string; mint: string; uiTokenAmount: { amount: string } }[];
  const pick = (l: Balances) => Number(l.find((b) => b.owner === d5.publicKey.toBase58() && b.mint === h.krwMint.toBase58())?.uiTokenAmount.amount ?? 0);
  expect(tx?.meta.err).toBeNull();
  expect(pick(tx!.meta.postTokenBalances) - pick(tx!.meta.preTokenBalances)).toBe(-Number(krwIn));

  // ── 배당: 가게가 발행량 × 100원을 명부 금고에 넣고(선언), 보유 계좌마다 받기(풀 몫은 유동성 공급자 DB증권에게) ──
  const per = BigInt(JAEMO.dividendPerToken);
  const supply = await mintSupply(mint);
  await sendUnits([(await ito.declareUnit(mint, { shop, round: 1, perToken: JAEMO.dividendPerToken }))!]);
  expect(await ito.declareUnit(mint, { shop, round: 1, perToken: JAEMO.dividendPerToken })).toBeNull(); // 같은 회차는 한 번
  expect(vaultAmount(P.dividendVault(mint))).toBe(supply * per);
  expect((await krwOf([shop.publicKey]))[0]).toBe(shopKrw - supply * per);

  const holders = [d0, d1, d3, d4, d5].map((k) => k.publicKey);
  const shares = await Promise.all(holders.map(async (o) => (await balances(o, [mint]))[0]));
  const krwBefore = await krwOf([...holders, dbsec.publicKey]);
  const pay = await ito.payAll(mint, { round: 1, holders: [...holders, dbsec.publicKey], lp: dbsec.publicKey, krwMint: h.krwMint });
  await sendUnits(pay.units);
  const poolShare = BigInt((await P.fetchReserves([mint]))[0]!.share);
  expect(await krwOf([...holders, dbsec.publicKey])).toEqual([...shares.map((sh, i) => krwBefore[i] + sh * per), krwBefore[5] + poolShare * per]);
  expect(vaultAmount(P.dividendVault(mint))).toBe(0n); // 발행량 전부에 나눠 줬다
  expect((await ito.payAll(mint, { round: 1, holders, lp: dbsec.publicKey, krwMint: h.krwMint })).units).toEqual([]); // 두 번 받지 않는다

  const ms = Math.round(performance.now() - t0);
  const sends = h.rpc.calls.sendRawTransaction ?? 0;
  test.info().annotations.push({ type: "smoke", description: `${ms}ms, 거래 ${sends}번 보냄` });
  console.log(`[smoke] ITO 한 바퀴 ${ms}ms, sendRawTransaction ${sends}번, 부팅 ${JSON.stringify(h.timings)}`);
});

// ─── 실서비스 규칙: 양도 제한(KYC), 관리자 정족수, 기한 환불, 배당 기준 ─────────────

/** 상장까지 마친 가게 토큰(투자자 d0가 1,000개, 풀 500개) */
async function listedToken(symbol: string) {
  const [d0] = h.wallets.demo;
  const dbsec = h.wallets.dbsec;
  const shop = h.wallets.shops.samgyetang;
  const compliance = complianceKeypair(h.reg);
  const mintKp = Keypair.generate();
  const mint = mintKp.publicKey;
  const terms = { price: 10_000, offerQty: 1_000, priorityQty: 0, liquidityQty: 500, minRaiseBps: 8_000 };
  const u = await ito.openUnits({ mint: mintKp, name: `시험 ${symbol}`, symbol, shop: shop.publicKey, lpProvider: dbsec.publicKey, terms, compliance });
  await sendUnits([u.open], { first: u.mint });
  await sendUnits([u.pool, ...(await ito.holdingUnits(mint, [dbsec.publicKey]))]);
  const fill = await ito.generalFill(mint, [d0], compliance);
  await sendUnits(fill.units, { first: fill.close });
  const round = await ito.settleAll(mint, [d0.publicKey], compliance);
  await sendUnits(round.units, { first: round.close });
  await sendUnits(await ito.listPrepUnits(mint, { lp: dbsec.publicKey, shop: shop.publicKey, krwMint: h.krwMint }));
  await sendUnits([(await ito.listUnit(mint, (await P.fetchIto(mint))!, { lp: dbsec, shop: shop.publicKey, krwMint: h.krwMint, compliance }))!]);
  return { mint, shop, d0, compliance };
}

/** 가게 토큰 직접 보내기(Token-2022 transfer_checked + 명부 hook 계정) */
async function sendShare(mint: PublicKey, from: Keypair, to: PublicKey, amount: number) {
  const src = shareAta(mint, from.publicKey);
  const dst = shareAta(mint, to);
  const ix = createTransferCheckedInstruction(src, mint, dst, from.publicKey, BigInt(amount), 0, [], TOKEN_2022_PROGRAM_ID);
  ix.keys.push(...P.hookAccounts(mint, src, dst));
  return sendIxs([ensureShareAtaIx(mint, to), ix], [from]);
}

test("양도 제한: KYC 안 된 지갑(명부에 보유 계좌 없음)으로는 가게 토큰을 보낼 수 없고, KYC 뒤에는 된다", async () => {
  const { mint, d0, compliance } = await listedToken("양도");
  const outsider = Keypair.generate();
  await expect(sendShare(mint, d0, outsider.publicKey, 10)).rejects.toThrow();
  // 보유 계좌를 열려 해도 KYC(투자자 등록)가 없으면 계약이 거절한다
  await expect(sendIxs([ensureShareAtaIx(mint, outsider.publicKey), await P.ixOpenHolding(mint, outsider.publicKey)])).rejects.toThrow();
  await sendUnits(await ito.kycUnits([outsider.publicKey], compliance));
  await sendUnits(await ito.holdingUnits(mint, [outsider.publicKey]));
  await sendShare(mint, d0, outsider.publicKey, 10);
  expect((await balances(outsider.publicKey, [mint]))[0]).toBe(10n);
  const [hd, ho] = await P.fetchHoldings(mint, [shareAta(mint, d0.publicKey), shareAta(mint, outsider.publicKey)]);
  expect([hd!.balance, ho!.balance]).toEqual([990, 10]); // 명부가 hook으로 함께 옮겨졌다
  // 동결하면 보내지도 받지도 못한다
  await sendIxs([await P.ixSetFrozen(shareAta(mint, outsider.publicKey), true, compliance.publicKey)], [compliance]);
  await expect(sendShare(mint, d0, outsider.publicKey, 1)).rejects.toThrow();
});

test("명부 hook은 Token-2022의 옮기기 안에서만 돈다(직접 불러 명부를 흔들 수 없다)", async () => {
  const { mint, d0 } = await listedToken("직접");
  const src = shareAta(mint, d0.publicKey);
  const dst = P.poolShareVault(mint);
  const execute = new TransactionInstruction({
    programId: P.registryProgramId(),
    keys: [
      { pubkey: src, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: dst, isSigner: false, isWritable: false },
      { pubkey: d0.publicKey, isSigner: false, isWritable: false },
      ...P.hookAccounts(mint, src, dst).filter((m) => !m.pubkey.equals(P.registryProgramId())).sort((a, b) => Number(a.pubkey.equals(P.extraMetasPda(mint))) * -1 + Number(b.pubkey.equals(P.extraMetasPda(mint)))),
    ],
    data: Buffer.concat([Buffer.from([105, 37, 101, 197, 75, 251, 102, 26]), Buffer.from(new BigUint64Array([100n]).buffer)]),
  });
  await expect(sendIxs([execute])).rejects.toThrow();
  const [hd] = await P.fetchHoldings(mint, [src]);
  expect(hd!.balance).toBe(1_000);
});

test("관리자 정족수: 관리자 한 명(ops)만 서명한 관리 명령은 거절된다", async () => {
  const compliance = complianceKeypair(h.reg);
  const mintKp = Keypair.generate();
  const mint = mintKp.publicKey;
  const u = await ito.openUnits({ mint: mintKp, name: "시험 정족수", symbol: "QRM", shop: h.wallets.shops.samgyetang.publicKey, lpProvider: h.wallets.dbsec.publicKey, terms: { price: 10_000, offerQty: 1_000, priorityQty: 0, liquidityQty: 0, minRaiseBps: 8_000 }, compliance });
  // 준법감시 서명 없이(ops 하나만): remaining accounts에서 준법감시를 서명자가 아닌 것으로
  const lone = await P.ixAdvance(mint, compliance.publicKey);
  await sendUnits([u.open], { first: u.mint });
  lone.keys = lone.keys.map((k) => (k.pubkey.equals(compliance.publicKey) ? { ...k, isSigner: false } : k));
  await expect(sendIxs([lone])).rejects.toThrow(/0x1770|Unauthorized/); // 6000
  expect((await P.fetchIto(mint))?.phase).toBe(P.PHASE.priority);
  await sendIxs([await P.ixAdvance(mint, compliance.publicKey)], [compliance]); // 둘이면 된다
  expect((await P.fetchIto(mint))?.phase).toBe(P.PHASE.general);
});

test("기한 환불: 마감 예정 + 7일이 지나도 기간이 열려 있으면 누구나 취소하고, 청약금은 모두 돌아온다", async () => {
  const compliance = complianceKeypair(h.reg);
  const [d0] = h.wallets.demo;
  const mintKp = Keypair.generate();
  const mint = mintKp.publicKey;
  const u = await ito.openUnits({ mint: mintKp, name: "시험 기한", symbol: "EXP", shop: h.wallets.shops.samgyetang.publicKey, lpProvider: h.wallets.dbsec.publicKey, terms: { price: 10_000, offerQty: 1_000, priorityQty: 0, liquidityQty: 0, minRaiseBps: 8_000 }, compliance });
  await sendUnits([u.open], { first: u.mint });
  const fill = await ito.generalFill(mint, [d0], compliance, { total: 900 });
  await sendUnits(fill.units, { first: fill.close });
  const [before] = await krwOf([d0.publicKey]);
  await expect(sendIxs([await P.ixExpire(mint)])).rejects.toThrow(); // 아직 기한 전
  h.chain.warpClock(BigInt(ito.SUBSCRIPTION_DAYS + 8) * 86_400n);
  await sendIxs([await P.ixExpire(mint)]); // 누구나(관리자 서명 없이)
  expect((await P.fetchIto(mint))?.phase).toBe(P.PHASE.cancelled);
  const round = await ito.settleAll(mint, [d0.publicKey], compliance);
  await sendUnits(round.units);
  expect((await krwOf([d0.publicKey]))[0]).toBe(before + 900n * 10_000n);
  expect(await mintSupply(mint)).toBe(0n);
});

test("배당 기준: 선언한 때의 보유량대로. 선언 뒤에 토큰을 옮겨도 받을 몫은 그대로(두 번 받지 못한다)", async () => {
  const { mint, shop, d0, compliance } = await listedToken("기준");
  const [, d1] = h.wallets.demo;
  await sendUnits(await ito.holdingUnits(mint, [d1.publicKey]));
  await sendUnits([{ key: "fund", ixs: mintToIxs(h.krwMint, shop.publicKey, 10_000_000n) }]);
  await sendUnits([(await ito.declareUnit(mint, { shop, round: 1, perToken: 100 }))!]); // 1,000개 × 100 = 100,000
  await sendShare(mint, d0, d1.publicKey, 1_000); // 선언 뒤 모두 넘김
  const [h0, h1] = await P.fetchHoldings(mint, [shareAta(mint, d0.publicKey), shareAta(mint, d1.publicKey)]);
  expect([h0!.claimable, h1!.claimable]).toEqual([100_000, 0]);
  const [k0, k1] = await krwOf([d0.publicKey, d1.publicKey]);
  const pay = await ito.payAll(mint, { round: 1, holders: [d0.publicKey, d1.publicKey], lp: h.wallets.dbsec.publicKey, krwMint: h.krwMint });
  await sendUnits(pay.units);
  expect(await krwOf([d0.publicKey, d1.publicKey])).toEqual([k0 + 100_000n, k1]);
  expect(compliance).toBeTruthy();
});

// ─── 오류 주입: 거래 보내기(connection.ts sendIxs) ─────────────────────────
// 한 번 서명한 바이트만 보내고, 막히면 같은 바이트를 다른 RPC로, 상태도 다른 RPC에서 묻는다. 그래서 한 번만 실행된다.
// (고치기 전에는 withRpc가 함수 전체를 다시 돌아, 예비 RPC가 새 블록해시로 다시 서명해 두 번 실행됐다.)
// RPC 2개 = 프로덕션(SOLANA_RPC_URL + 공개 devnet), RPC 1개 = SOLANA_RPC_URL이 없을 때.

type Observed = {
  rpcs: number;
  resolved: boolean;
  executions: number;
  credited: bigint;
  fallbackSends: number;
  error?: string;
  ms: number;
};

/** target에 amount KRW를 찍는 거래(ATA 멱등 + 찍기, 찍기는 멱등이 아니라 두 번 실행되면 두 배)를 RPC rpcs개로 보내고 결과를 잰다 */
async function observeSend(rpcs: 1 | 2, amount: bigint, before: () => void, target = h.wallets.demo[9].publicKey): Promise<Observed> {
  const ixs = mintToIxs(h.krwMint, target, amount);
  const intent = intentOfInstructions(ixs, h.ops.publicKey);
  useConnectionsForTests((rpcs === 2 ? [h.rpc, h.fallback] : [h.rpc]) as unknown as Connection[]);
  try {
    const [start] = await balances(target, [h.krwMint]);
    const fallback0 = h.fallback.calls.sendRawTransaction ?? 0;
    const exec0 = h.chain.executedIntentCount(intent);
    before();
    const t = performance.now();
    const result = await sendIxs(ixs).then(
      () => ({ resolved: true as const }),
      (e: Error) => ({ resolved: false as const, error: String(e.message).split("\n").slice(0, 2).join(" ") }),
    );
    const ms = Math.round(performance.now() - t);
    const [end] = await balances(target, [h.krwMint]);
    const executions = h.chain.executedIntentCount(intent) - exec0;
    // 어댑터가 센 실행 횟수와 체인의 잔액 변화가 맞아야 기록을 믿을 수 있다
    expect(end - start).toBe(BigInt(executions) * amount);
    return { rpcs, ...result, executions, credited: end - start, fallbackSends: (h.fallback.calls.sendRawTransaction ?? 0) - fallback0, ms };
  } finally {
    useConnectionsForTests([h.rpc, h.fallback] as unknown as Connection[]);
  }
}

function record(label: string, o: Observed) {
  test.info().annotations.push({ type: `${label} rpcs=${o.rpcs}`, description: JSON.stringify({ ...o, credited: o.credited.toString() }) });
  console.log(
    `[${label}] RPC ${o.rpcs}개: ${o.resolved ? "성공" : "실패"}, 실행 ${o.executions}번, 예비 RPC로 보냄 ${o.fallbackSends}번, ${o.ms}ms${o.error ? `, 오류: ${o.error}` : ""}`,
  );
}

const status429 = () => {
  h.rpc.faults.statusErrorsLeft = 1; // 다음 상태 조회 한 번이 429
};

test("오류 주입: 거래가 들어간 뒤 상태 조회 429 — RPC가 하나든 둘이든 한 번만 실행되고 성공한다", async () => {
  for (const [rpcs, amount] of [[2, 3_000n], [1, 4_000n]] as const) {
    const o = await observeSend(rpcs, amount, status429);
    expect(h.rpc.faults.statusErrorsLeft).toBe(0); // 429가 실제로 났다
    record("status429", o);
    expect({ rpcs, resolved: o.resolved, executions: o.executions }).toEqual({ rpcs, resolved: true, executions: 1 });
  }
});

test("오류 주입: 들어간 뒤 응답을 잃어도(fetch failed) 같은 바이트만 다시 보내 한 번만 실행된다", async () => {
  for (const [rpcs, amount] of [[2, 5_000n], [1, 6_000n]] as const) {
    const o = await observeSend(rpcs, amount, () => {
      h.rpc.faults.sendThrowsAfterLanding = 1;
    });
    record("lost-response", o);
    expect({ rpcs, resolved: o.resolved, executions: o.executions }).toEqual({ rpcs, resolved: true, executions: 1 });
  }
});

// 마지막에 둔다: 이 뒤로 이 워커의 reset()은 공유 가게까지 시드된 상태로 돌아간다
test("시드: scripts/onchain-seed.ts의 shared()가 그대로 돈다(공유 가게 상장·청약 중·바스켓)", async () => {
  await h.seedSharedShops();
  const { bonjeon, choryang, hotteok, kalguksu } = h.reg.shared;
  const price = async (mint: string) => {
    const [r] = await P.fetchReserves([pk(mint)]);
    return r!.krw / r!.share;
  };
  // 값 만들기 목표(config.ts targetPrice)에 0.5% 안으로
  expect(Math.abs((await price(bonjeon!.mint)) / 12_400 - 1)).toBeLessThan(0.005);
  expect(Math.abs((await price(choryang!.mint)) / 10_800 - 1)).toBeLessThan(0.005);
  expect(Math.abs((await price(hotteok!.mint)) / 10_600 - 1)).toBeLessThan(0.005);
  const kal = await P.fetchIto(pk(kalguksu!.mint));
  expect(kal).toMatchObject({ phase: P.PHASE.general, generalRequested: Math.round(90_000 * 0.64) });
  test.info().annotations.push({ type: "seedSharedShops(ms)", description: String(h.timings.seedSharedShops) });
});
