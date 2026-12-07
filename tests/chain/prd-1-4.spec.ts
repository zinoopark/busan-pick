// PRD 1.4: 시나리오에 나오지 않는 온체인 기능을 devnet에서 실제로 돌려 확인한다.
//  1) 다른 지갑에서 목업 USDC를 관광객 지갑 주소로 보내는 입금
//  2) 모집 80% 미달 → 발행 취소, 청약금 전액 반환
//  3) 초과 청약 → 우선·일반 모두 비례 배정, 깎인 만큼 환불
//  4) 정확히 80%면 발행된다(경계)
import { Keypair, PublicKey } from "@solana/web3.js";
import { expect, test } from "@playwright/test";

import { sendIxs } from "../../app/.server/real/chain/connection";
import { balances, createMintIxs, ensureAtaIx, mintSupply, mintToIxs, transferIx } from "../../app/.server/real/chain/tokens";
import { SHARED_ITO, USDC_DECIMALS } from "../../app/.server/real/config";
import * as P from "../../app/.server/real/program";
import { loadRegistry, pk, walletKeypair } from "../../app/.server/real/registry";

test.describe.configure({ mode: "serial" }); // 시연용 지갑을 같이 쓰므로 차례로

async function newIto(symbol: string) {
  const reg = await loadRegistry();
  const mintKp = Keypair.generate();
  const { ixs } = await createMintIxs({ name: `시험 ${symbol}`, symbol, decimals: 0, mint: mintKp, handOverTo: P.itoPda(mintKp.publicKey) });
  await sendIxs(ixs, [mintKp]);
  const shop = walletKeypair(reg.wallets.shops.samgyetang);
  await sendIxs([await P.ixCreateIto({ shareMint: mintKp.publicKey, shop: shop.publicKey, lpProvider: shop.publicKey, ...SHARED_ITO, minRaiseBps: SHARED_ITO.minRaiseBps })]);
  return mintKp.publicKey;
}

async function settleAll(mint: PublicKey, owners: PublicKey[]) {
  const subs = await P.fetchSubs(mint, owners);
  const work = owners.flatMap((o, i) => subs[i].flatMap((s, ph) => (s && !s.settled ? [{ o, ph: ph as P.PhaseNum }] : [])));
  for (let i = 0; i < work.length; i += 3) {
    const g = work.slice(i, i + 3);
    await sendIxs([...g.map((w) => ensureAtaIx(mint, w.o)), ...(await Promise.all(g.map((w) => P.ixSettle(mint, w.o, w.ph))))]);
  }
}

/** 이 테스트만 쓰는 새 지갑들. 시연용 지갑은 같은 때 도는 화면 테스트가 같이 쓰므로 잔액 비교에 쓰지 않는다.
 *  KRW만 찍어 주고, 수수료와 임대료는 ops 지갑이 낸다. */
async function freshInvestors(n: number, krwEach: bigint): Promise<Keypair[]> {
  const reg = await loadRegistry();
  const krw = pk(reg.krwMint);
  const kps = Array.from({ length: n }, () => Keypair.generate());
  for (let i = 0; i < kps.length; i += 4) {
    await sendIxs(kps.slice(i, i + 4).flatMap((k) => mintToIxs(krw, k.publicKey, krwEach)));
  }
  return kps;
}

async function krwOf(owners: PublicKey[]) {
  const reg = await loadRegistry();
  return Promise.all(owners.map(async (o) => Number((await balances(o, [pk(reg.krwMint)]))[0])));
}

test("1.4 다른 지갑에서 목업 USDC를 관광객 지갑 주소로 보내면 들어온다", { tag: "@sol" }, async () => {
  const reg = await loadRegistry();
  const usdc = pk(reg.usdcMint);
  const outsider = Keypair.generate();
  const tourist = Keypair.generate().publicKey;
  const amount = 100n * 10n ** BigInt(USDC_DECIMALS);
  await sendIxs(mintToIxs(usdc, outsider.publicKey, amount));
  await sendIxs([ensureAtaIx(usdc, tourist), transferIx(usdc, USDC_DECIMALS, outsider.publicKey, tourist, amount)], [outsider]);
  const [bal] = await balances(tourist, [usdc]);
  expect(bal).toBe(amount);
});

test("1.4·7.4 모집 70%(80% 미달) → 취소, 청약금 전액 반환, 발행 0", { tag: "@sol" }, async () => {
  const demo = await freshInvestors(7, 100_000_000n);
  const owners = demo.map((k) => k.publicKey);
  const mint = await newIto("미달");
  await sendIxs([await P.ixAdvance(mint)]); // 우선(대상 없음) → 일반
  const before = await krwOf(owners);
  for (let i = 0; i < demo.length; i += 3) {
    const g = demo.slice(i, i + 3);
    await sendIxs(await Promise.all(g.map((k) => P.ixSubscribe(mint, k.publicKey, 9_000, P.PHASE.general))), g); // 7 × 9,000 = 63,000 (70%)
  }
  const during = await krwOf(owners);
  during.forEach((k, i) => expect(before[i] - k).toBe(9_000 * SHARED_ITO.price)); // 계약에 맡겨짐
  await sendIxs([await P.ixAdvance(mint)]);
  expect((await P.fetchIto(mint))!.phase).toBe(P.PHASE.cancelled);
  await settleAll(mint, owners);
  expect(await krwOf(owners)).toEqual(before); // 전액 반환
  expect(await mintSupply(mint)).toBe(0n);
  await expect(sendIxs([await P.ixList(mint, owners[0], owners[0])])).rejects.toThrow(); // 상장 불가
});

test("1.4·7.2 초과 청약 → 우선 몫·남은 물량 모두 비례 배정, 깎인 만큼 환불", { tag: "@sol" }, async () => {
  const demo = await freshInvestors(6, 500_000_000n);
  const owners = demo.map((k) => k.publicKey);
  const mint = await newIto("비례");
  const pri = demo.slice(0, 3);
  const gen = demo.slice(3, 6);
  await sendIxs(await Promise.all(pri.map((k) => P.ixGrantPriority(mint, k.publicKey))));
  const before = await krwOf(owners);
  await sendIxs(await Promise.all(pri.map((k) => P.ixSubscribe(mint, k.publicKey, 12_000, P.PHASE.priority))), pri); // 36,000 > 18,000
  await sendIxs([await P.ixAdvance(mint)]);
  expect((await P.fetchIto(mint))!.generalCap).toBe(72_000); // 깎인 우선 몫은 일반으로 넘어가지 않는다
  await sendIxs(await Promise.all(gen.map((k) => P.ixSubscribe(mint, k.publicKey, 40_000, P.PHASE.general))), gen); // 120,000 > 72,000
  await sendIxs([await P.ixAdvance(mint)]);
  await settleAll(mint, owners);
  const subs = await P.fetchSubs(mint, owners);
  expect(subs.slice(0, 3).map((s) => s[0]!.allocated)).toEqual([6_000, 6_000, 6_000]);
  expect(subs.slice(3).map((s) => s[1]!.allocated)).toEqual([24_000, 24_000, 24_000]);
  const after = await krwOf(owners);
  // 낸 돈 = 배정 수량 × 공모가
  after.forEach((k, i) => expect(before[i] - k).toBe((i < 3 ? 6_000 : 24_000) * SHARED_ITO.price));
  expect(await mintSupply(mint)).toBe(90_000n); // 청약 몫 전부 발행(유동성 몫은 상장 때)
});

test("7.4 정확히 80%면 발행된다(경계)", { tag: "@sol" }, async () => {
  const demo = await freshInvestors(8, 100_000_000n);
  const mint = await newIto("경계");
  await sendIxs([await P.ixAdvance(mint)]);
  for (let i = 0; i < demo.length; i += 3) {
    const g = demo.slice(i, i + 3);
    await sendIxs(await Promise.all(g.map((k) => P.ixSubscribe(mint, k.publicKey, 9_000, P.PHASE.general))), g); // 8 × 9,000 = 72,000 = 80%
  }
  await sendIxs([await P.ixAdvance(mint)]);
  expect((await P.fetchIto(mint))!.phase).toBe(P.PHASE.settling);
});
