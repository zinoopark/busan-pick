// LiteSVM + PGlite 위에서 앱의 서버 모듈로 ITO 한 바퀴를 돈다(SOL·네트워크 안 씀). pnpm test:unit
// 토큰(KRW·가게 토큰+Metaplex 이름) → 공고 → 우선 청약 대상 → 우선 청약 2 → 마감 → 일반 청약 2 → 마감
// → 배정(토큰 계정 만들기) → 상장 + 풀 → 매수 → 배당 선언·지급. 잔액은 앱의 읽기 함수(balances, mintSupply,
// fetchIto, fetchSubs, fetchReserves)로 확인한다.
import { bootHarness, type Harness } from "../support/harness";

import { Metadata } from "@metaplex-foundation/mpl-token-metadata";
import { getMint } from "@solana/spl-token";
import { type Connection, Keypair, type PublicKey } from "@solana/web3.js";
import { expect, test } from "@playwright/test";

import { sendIxs, useConnectionsForTests } from "../../app/.server/real/chain/connection";
import { ata, balances, createMintIxs, ensureAtaIx, metadataPda, mintSupply, mintToIxs } from "../../app/.server/real/chain/tokens";
import { JAEMO, SHARE_DECIMALS, TOKEN_META } from "../../app/.server/real/config";
import * as P from "../../app/.server/real/program";
import { pk } from "../../app/.server/real/registry";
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

test("ITO 한 바퀴: 토큰·공고·우선/일반 청약·배정·상장·풀·매수·배당", async () => {
  const t0 = performance.now();
  const [d0, d1, , d3, d4, d5] = h.wallets.demo;
  const shop = h.wallets.shops.jaemo;
  const dbsec = h.wallets.dbsec;
  const price = BigInt(JAEMO.price);

  // ── 시드(KRW 토큰과 이름, 환전 지갑, config) ──
  expect(await P.configExists()).toBe(true);
  const krwMd = await Metadata.fromAccountAddress(asConnection(h.rpc), metadataPda(h.krwMint));
  expect({ name: clean(krwMd.data.name), symbol: clean(krwMd.data.symbol) }).toEqual(TOKEN_META.krw);
  expect(await balances(h.wallets.exchange.publicKey, [h.usdcMint, h.krwMint])).toEqual([1_000_000n * 10n ** 6n, 1_000_000_000n]);
  const startKrw = await krwOf([d0.publicKey, d1.publicKey, d3.publicKey, d4.publicKey, d5.publicKey]);
  expect(startKrw).toEqual(Array(5).fill(10_000_000_000n));

  // ── 가게 토큰(Metaplex 이름) + ITO 공고: createJaemo처럼 한 거래 ──
  const mintKp = Keypair.generate();
  const mint = mintKp.publicKey;
  const { ixs: mintIxs } = await createMintIxs({ name: JAEMO.tokenName, symbol: JAEMO.symbol, decimals: SHARE_DECIMALS, mint: mintKp, handOverTo: P.itoPda(mint) });
  const createIto = await P.ixCreateIto({
    shareMint: mint,
    shop: shop.publicKey,
    lpProvider: dbsec.publicKey,
    price: JAEMO.price,
    offerQty: JAEMO.offerQty,
    priorityQty: JAEMO.priorityQty,
    liquidityQty: JAEMO.liquidityQty,
    minRaiseBps: JAEMO.minRaiseBps,
  });
  await sendIxs([...mintIxs, createIto], [mintKp]);
  const md = await Metadata.fromAccountAddress(asConnection(h.rpc), metadataPda(mint));
  expect({ name: clean(md.data.name), symbol: clean(md.data.symbol) }).toEqual({ name: JAEMO.tokenName, symbol: JAEMO.symbol });
  const mintInfo = await getMint(asConnection(h.rpc), mint);
  expect(mintInfo.mintAuthority?.toBase58()).toBe(P.itoPda(mint).toBase58()); // 발행 권한은 계약(ITO PDA)에만
  expect(mintInfo.decimals).toBe(0);
  expect((await P.fetchIto(mint))?.phase).toBe(P.PHASE.priority);

  // ── 우선 청약 대상 + 우선 청약 2(요청 22,000 > 우선 몫 18,000 → 비례 배정) ──
  for (const [k, qty] of [[d0, 12_000], [d1, 10_000]] as const) {
    await sendIxs([await P.ixGrantPriority(mint, k.publicKey), await P.ixSubscribe(mint, k.publicKey, qty, P.PHASE.priority)], [k]);
  }
  expect(await krwOf([d0.publicKey, d1.publicKey])).toEqual([10_000_000_000n - 12_000n * price, 10_000_000_000n - 10_000n * price]);
  expect(vaultAmount(P.escrowPda(mint))).toBe(22_000n * price);

  // ── 우선 마감 + 일반 청약(step2처럼 마감과 첫 청약을 한 거래로). 요청 80,000 > 일반 몫 72,000 ──
  // 마감만 따로 두 번 보내면 안 된다: sendIxs가 블록해시를 20초 재사용해서 같은 바이트가 된다(아래 "같은 명령 두 번" 테스트)
  await sendIxs([await P.ixAdvance(mint), await P.ixSubscribe(mint, d3.publicKey, 40_000, P.PHASE.general)], [d3]);
  expect(await P.fetchIto(mint)).toMatchObject({ phase: P.PHASE.general, generalCap: JAEMO.offerQty - JAEMO.priorityQty, priorityRequested: 22_000 });
  await sendIxs([await P.ixSubscribe(mint, d4.publicKey, 40_000, P.PHASE.general)], [d4]);
  expect(await P.fetchIto(mint)).toMatchObject({ generalRequested: 80_000, subCount: 4 });

  // 같은 기간에 두 번 청약하면 계약이 거절한다: 앱의 job()이 보는 "already in use"가 메시지에 있어야 한다
  const again = await sendIxs([await P.ixSubscribe(mint, d3.publicKey, 1, P.PHASE.general)], [d3]).catch((e: Error) => e);
  expect(again).toBeInstanceOf(Error);
  expect(String((again as Error).message)).toMatch(/already in use/);
  expect(String((again as Error).message)).toMatch(/custom program error: 0x0/);

  // ── 일반 마감 + 배정(step3처럼 마감과 첫 배정을 한 거래로). 배정 거래가 토큰 계정도 만든다 ──
  const work = [
    { k: d0, phase: P.PHASE.priority, allocated: 9_818n }, // 12,000 × 18,000 / 22,000
    { k: d1, phase: P.PHASE.priority, allocated: 8_181n }, // 10,000 × 18,000 / 22,000
    { k: d3, phase: P.PHASE.general, allocated: 36_000n }, // 40,000 × 72,000 / 80,000
    { k: d4, phase: P.PHASE.general, allocated: 36_000n },
  ];
  for (const [i, w] of work.entries()) {
    const close = i === 0 ? [await P.ixAdvance(mint)] : [];
    await sendIxs([...close, ensureAtaIx(mint, w.k.publicKey), await P.ixSettle(mint, w.k.publicKey, w.phase)]);
    if (i === 0) expect((await P.fetchIto(mint))?.phase).toBe(P.PHASE.settling);
  }
  for (const w of work) expect((await balances(w.k.publicKey, [mint]))[0], w.k.publicKey.toBase58()).toBe(w.allocated);
  const requested = [12_000n, 10_000n, 40_000n, 40_000n];
  expect(await krwOf(work.map((w) => w.k.publicKey))).toEqual(
    work.map((w, i) => 10_000_000_000n - requested[i] * price + (requested[i] - w.allocated) * price),
  );
  const subs = await P.fetchSubs(mint, [d0.publicKey, d3.publicKey]);
  expect(subs[0][0]).toEqual({ phase: P.PHASE.priority, requested: 12_000, allocated: 9_818, settled: true });
  expect(subs[1][1]).toEqual({ phase: P.PHASE.general, requested: 40_000, allocated: 36_000, settled: true });
  const allocatedTotal = work.reduce((a, w) => a + w.allocated, 0n); // 89,999
  expect(await P.fetchIto(mint)).toMatchObject({ settledCount: 4, subCount: 4, allocatedTotal: Number(allocatedTotal) });
  expect(await mintSupply(mint)).toBe(allocatedTotal);
  expect(vaultAmount(P.escrowPda(mint))).toBe(allocatedTotal * price);

  // ── 상장(대금 나누기) + DB증권이 풀을 만든다: step3의 list+pool 단위처럼 한 거래 ──
  const liquidity = BigInt(JAEMO.liquidityQty);
  await sendIxs(
    [
      ensureAtaIx(mint, dbsec.publicKey),
      ensureAtaIx(h.krwMint, dbsec.publicKey),
      ensureAtaIx(h.krwMint, shop.publicKey),
      await P.ixList(mint, dbsec.publicKey, shop.publicKey),
      await P.ixCreatePool(mint, dbsec.publicKey, JAEMO.liquidityQty, JAEMO.liquidityQty * JAEMO.price),
    ],
    [dbsec],
  );
  expect((await P.fetchIto(mint))?.phase).toBe(P.PHASE.listed);
  expect(await P.fetchReserves([mint])).toEqual([{ share: JAEMO.liquidityQty, krw: JAEMO.liquidityQty * JAEMO.price }]);
  const shopKrw = allocatedTotal * price - liquidity * price; // 가게 몫 = 에스크로 - 유동성 몫
  expect(await krwOf([shop.publicKey, dbsec.publicKey])).toEqual([shopKrw, 0n]);
  expect(await mintSupply(mint)).toBe(allocatedTotal + liquidity);
  expect(vaultAmount(P.escrowPda(mint))).toBe(0n);

  // ── 매수 100개(exact out). 계약의 amount_in_exact_out과 같은 식으로 기대값을 셈 ──
  const [r0] = await P.fetchReserves([mint]);
  const buyQty = 100;
  const krwIn = BigInt(Math.floor((r0!.krw * buyQty * 1000) / ((r0!.share - buyQty) * 997)) + 1); // 1,013,141
  const swapSig = await sendIxs(
    [ensureAtaIx(mint, d5.publicKey), await P.ixSwap({ shareMint: mint, user: d5.publicKey, krwToShare: true, exactOut: true, amount: buyQty, limit: Number(krwIn) })],
    [d5],
  );
  expect(await P.fetchReserves([mint])).toEqual([{ share: r0!.share - buyQty, krw: r0!.krw + Number(krwIn) }]);
  expect(await balances(d5.publicKey, [mint, h.krwMint])).toEqual([BigInt(buyQty), 10_000_000_000n - krwIn]);
  // onchain.ts krwDeltaInTx가 읽는 그대로: getTransaction의 pre/postTokenBalances에서 owner·mint로 고른 KRW 변화량
  const tx = await h.rpc.getTransaction(swapSig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  type Balances = { owner?: string; mint: string; uiTokenAmount: { amount: string } }[];
  const pick = (list: Balances) =>
    Number(list.find((b) => b.owner === d5.publicKey.toBase58() && b.mint === h.krwMint.toBase58())?.uiTokenAmount.amount ?? 0);
  expect(tx?.meta.err).toBeNull();
  expect(pick(tx!.meta.postTokenBalances) - pick(tx!.meta.preTokenBalances)).toBe(-Number(krwIn));

  // ── 배당: 가게가 발행량 × 100원을 넣고(선언), 보유 계정마다 지급(풀 몫은 유동성 공급자 DB증권에게) ──
  const per = BigInt(JAEMO.dividendPerToken);
  const supply = await mintSupply(mint);
  await sendIxs([await P.ixDeclareDividend(mint, shop.publicKey, 1, JAEMO.dividendPerToken)], [shop]);
  expect(vaultAmount(P.dividendVault(mint, 1))).toBe(supply * per);
  expect((await krwOf([shop.publicKey]))[0]).toBe(shopKrw - supply * per);

  const holders = [d0, d1, d3, d4, d5].map((k) => k.publicKey);
  const shares = await Promise.all(holders.map(async (o) => (await balances(o, [mint]))[0]));
  const krwBefore = await krwOf([...holders, dbsec.publicKey]);
  const payouts = [
    ...holders.map((o) => ({ owner: o, holderShare: ata(mint, o), viaPool: false })),
    { owner: dbsec.publicKey, holderShare: P.poolShareVault(mint), viaPool: true },
  ];
  for (const p of payouts) {
    await sendIxs([
      ensureAtaIx(h.krwMint, p.owner),
      await P.ixPayDividend({ shareMint: mint, round: 1, holderShare: p.holderShare, recipientKrw: ata(h.krwMint, p.owner), viaPool: p.viaPool }),
    ]);
  }
  const poolShare = BigInt((await P.fetchReserves([mint]))[0]!.share);
  expect(await krwOf([...holders, dbsec.publicKey])).toEqual([...shares.map((s, i) => krwBefore[i] + s * per), krwBefore[5] + poolShare * per]);
  expect(vaultAmount(P.dividendVault(mint, 1))).toBe(0n); // 발행량 전부에 나눠 줬다

  const ms = Math.round(performance.now() - t0);
  const sends = h.rpc.calls.sendRawTransaction ?? 0;
  test.info().annotations.push({ type: "smoke", description: `${ms}ms, 거래 ${sends}번 보냄` });
  console.log(`[smoke] ITO 한 바퀴 ${ms}ms, sendRawTransaction ${sends}번, 부팅 ${JSON.stringify(h.timings)}`);
});

// ─── 오류 주입과 관찰: 지금의 sendIxs(connection.ts) ─────────────────────────
// withRpc가 함수 전체(블록해시 받기 → 서명 → 보내기 → 확인)를 다시 돈다. 같은 RPC에서는 블록해시 캐시(20초) 때문에
// 같은 바이트가 되어 "already been processed"로 실패하고, 예비 RPC로 넘어가면 그 RPC의 새 블록해시로 다시 서명해 한 번 더 실행된다.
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

test("오류 주입: 거래가 들어간 뒤 상태 조회 429 — 지금 sendIxs가 하는 일을 기록", async () => {
  for (const [rpcs, amount] of [[2, 1_000n], [1, 2_000n]] as const) {
    const o = await observeSend(rpcs, amount, status429);
    expect(h.rpc.faults.statusErrorsLeft).toBe(0); // 429가 실제로 났다
    record("status429", o);
  }
});

test("회귀: 상태 조회 429가 나도 한 번만 실행되고 sendIxs는 성공한다", async () => {
  // 지금은 실패가 맞다(위 기록). sendIxs가 고쳐지면 "expected to fail"로 빨개진다. 그때 아래 test.fail 줄을 지운다.
  test.fail(true, "알려진 문제: 지금의 sendIxs는 429 뒤에 다시 서명해 보낸다");
  for (const [rpcs, amount] of [[2, 3_000n], [1, 4_000n]] as const) {
    const o = await observeSend(rpcs, amount, status429);
    expect({ rpcs, resolved: o.resolved, executions: o.executions }).toEqual({ rpcs, resolved: true, executions: 1 });
  }
});

test("관찰: 같은 명령을 20초 안에 두 번 보내면 — 블록해시 캐시 때문에 두 번째가 같은 바이트", async () => {
  // 예: 같은 가게에 같은 금액을 두 번 결제, 시연용 충전 두 번. 주 RPC는 두 번째를 "already been processed"로 거절하고,
  // RPC가 둘이면 예비 RPC가 새 블록해시로 다시 서명해 실행한다(그래서 결과가 RPC 수에 따라 다르다).
  for (const [rpcs, amount] of [[2, 500n], [1, 600n]] as const) {
    const target = h.wallets.demo[8].publicKey;
    await sendIxs(mintToIxs(h.krwMint, target, amount)); // 첫 번째: 주 RPC의 블록해시 캐시를 쓴다
    h.chain.advanceBlocks(1); // 두 번 누르는 사이에 슬롯 하나는 지난다(캐시된 블록해시는 그대로 유효)
    record("same-ixs", await observeSend(rpcs, amount, () => {}, target)); // 두 번째만 잰다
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
