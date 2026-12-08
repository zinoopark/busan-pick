// PRD 1.4: 시나리오에 나오지 않는 온체인 기능(+ 80% 경계)을 돌리는 경우들.
// devnet 기록 스크립트(scripts/prd-cases.ts → docs/DEVNET_PRD_1_4.md)와 프로세스 안 테스트(tests/unit/prd-1-4.spec.ts, LiteSVM)가
// 같은 함수를 돌린다. ITO 진행은 app/.server/real/ito.ts.
import { Keypair, type PublicKey } from "@solana/web3.js";

import { sendIxs } from "../../app/.server/real/chain/connection";
import { balances, ensureAtaIx, mintSupply, mintToIxs, transferIx } from "../../app/.server/real/chain/tokens";
import { sendUnits } from "../../app/.server/real/chain/units";
import { SHARED_ITO, USDC_DECIMALS } from "../../app/.server/real/config";
import * as ito from "../../app/.server/real/ito";
import * as P from "../../app/.server/real/program";

/** 경우를 돌릴 때 쓰는 것: KRW·USDC 민트, 공고를 낼 가게 지갑, 거래 기록을 남길 곳 */
export type CaseCtx = {
  krwMint: PublicKey;
  usdcMint: PublicKey;
  shop: Keypair;
  /** 준법감시 키(KYC 등록, 관리 명령의 두 번째 서명) */
  compliance: Keypair;
  log?: (label: string, signature: string) => void;
};

const record = (ctx: CaseCtx, label: string, sigs: Iterable<string>) => {
  for (const sig of new Set(sigs)) ctx.log?.(label, sig);
};

/** 이 경우만 쓰는 새 투자자 지갑들(KYC 등록). KRW만 찍어 주고 수수료와 임대료는 ops 지갑이 낸다 */
export async function freshInvestors(ctx: CaseCtx, n: number, krwEach: bigint): Promise<Keypair[]> {
  const kps = Array.from({ length: n }, () => Keypair.generate());
  await sendUnits(kps.map((k) => ({ key: `krw:${k.publicKey.toBase58()}`, ixs: mintToIxs(ctx.krwMint, k.publicKey, krwEach) })));
  await sendUnits(await ito.kycUnits(kps.map((k) => k.publicKey), ctx.compliance));
  return kps;
}

export async function krwOf(ctx: CaseCtx, owners: PublicKey[]): Promise<number[]> {
  return Promise.all(owners.map(async (o) => Number((await balances(o, [ctx.krwMint]))[0])));
}

/** 가게 토큰과 ITO 공고(공유 가게와 같은 조건: 공모가 10,000, 청약 90,000, 우선 몫 18,000, 최소 80%) */
export async function newIto(ctx: CaseCtx, symbol: string): Promise<PublicKey> {
  const mint = Keypair.generate();
  const u = await ito.openUnits({
    mint,
    name: `시험 ${symbol}`,
    symbol,
    shop: ctx.shop.publicKey,
    lpProvider: ctx.shop.publicKey,
    terms: SHARED_ITO,
    compliance: ctx.compliance,
  });
  record(ctx, "토큰 만들기(Token-2022, 양도 제한)·ITO 공고(명부에 증권 등록)", (await sendUnits([u.open], { first: u.mint })).values());
  return mint.publicKey;
}

/** 우선 기간을 대상 없이 마감하고 투자자마다 qtyEach씩 일반 청약 */
async function generalOnly(ctx: CaseCtx, mint: PublicKey, investors: Keypair[], qtyEach: number) {
  const state = (await P.fetchIto(mint))!;
  const close = await ito.closeUnit(mint, state, P.PHASE.priority, ctx.compliance);
  const subs = await Promise.all(investors.map((k) => ito.subscribeUnit(mint, k, qtyEach, P.PHASE.general, { holding: true })));
  const sigs = await sendUnits(subs, { first: close });
  record(ctx, `우선 청약 마감(대상 없음)·일반 청약 ${investors.length}건 × ${qtyEach.toLocaleString()}`, sigs.values());
}

/** 1) 다른 지갑에서 목업 USDC를 관광객 지갑 주소로 보내는 입금 */
export async function externalDeposit(ctx: CaseCtx) {
  const outsider = Keypair.generate(); // 앱 밖의 지갑(예: 관광객 본인의 다른 지갑)
  const tourist = Keypair.generate().publicKey; // 앱이 만든 관광객 지갑 주소라고 본다
  const amount = 100n * 10n ** BigInt(USDC_DECIMALS);
  // 보내기를 log?.() 인자 안에 두면 log가 없을 때 보내지도 않는다(선택적 호출은 인자를 계산하지 않는다)
  const got = await sendIxs(mintToIxs(ctx.usdcMint, outsider.publicKey, amount));
  ctx.log?.("외부 지갑이 목업 USDC 100을 얻음", got);
  const sent = await sendIxs(
    [ensureAtaIx(ctx.usdcMint, tourist), transferIx(ctx.usdcMint, USDC_DECIMALS, outsider.publicKey, tourist, amount)],
    [outsider],
  );
  ctx.log?.("외부 지갑 → 관광객 지갑 주소로 USDC 100 전송", sent);
  const [balance] = await balances(tourist, [ctx.usdcMint]);
  return { amount, balance };
}

/**
 * 2) 일반 청약만 받아 마감: 모집이 80%에 못 미치면 취소되고 청약금을 전액 돌려준다(investors × qtyEach가 청약 물량의 몇 %인지로 정한다).
 * 4) 정확히 80%면 발행된다(경계).
 */
export async function generalOnlyRaise(ctx: CaseCtx, opts: { investors: number; qtyEach: number; symbol: string }) {
  const investors = await freshInvestors(ctx, opts.investors, BigInt(opts.qtyEach * SHARED_ITO.price * 2));
  const owners = investors.map((k) => k.publicKey);
  const mint = await newIto(ctx, opts.symbol);
  const before = await krwOf(ctx, owners);
  await generalOnly(ctx, mint, investors, opts.qtyEach);
  const during = await krwOf(ctx, owners);
  const round = await ito.settleAll(mint, owners, ctx.compliance);
  const sigs = await sendUnits(round.units, { first: round.close });
  const phase = (await P.fetchIto(mint))!.phase;
  record(ctx, phase === P.PHASE.cancelled ? "청약 마감 → 미달이라 취소, 청약금 전액 반환" : "청약 마감 → 배정", sigs.values());
  return { mint, owners, before, during, phase, after: await krwOf(ctx, owners), supply: await mintSupply(mint) };
}

/** 3) 초과 청약 → 우선 몫·남은 물량 모두 비례 배정, 깎인 만큼 환불 */
export async function prorata(ctx: CaseCtx) {
  const investors = await freshInvestors(ctx, 6, 500_000_000n);
  const owners = investors.map((k) => k.publicKey);
  const mint = await newIto(ctx, "비례");
  const pri = investors.slice(0, 3);
  const gen = investors.slice(3, 6);
  const before = await krwOf(ctx, owners);
  const priSubs = await Promise.all(
    pri.map((k) => ito.subscribeUnit(mint, k, 12_000, P.PHASE.priority, { grant: ctx.compliance, holding: true })),
  );
  record(ctx, "우선 청약 대상 3명·우선 청약 3건 × 12,000 (36,000 > 우선 몫 18,000)", (await sendUnits(priSubs)).values());
  const state = (await P.fetchIto(mint))!;
  const close = await ito.closeUnit(mint, state, P.PHASE.priority, ctx.compliance);
  const genSubs = await Promise.all(gen.map((k) => ito.subscribeUnit(mint, k, 40_000, P.PHASE.general, { holding: true })));
  const sigs = await sendUnits(genSubs, { first: close });
  record(ctx, "우선 청약 마감·일반 청약 3건 × 40,000 (120,000 > 남은 72,000)", sigs.values());
  const generalCap = (await P.fetchIto(mint))!.generalCap;
  const round = await ito.settleAll(mint, owners, ctx.compliance);
  record(ctx, "청약 마감·배정(발행 + 남은 청약금 반환)", (await sendUnits(round.units, { first: round.close })).values());
  const subs = await P.fetchSubs(mint, owners);
  return {
    generalCap,
    priority: subs.slice(0, 3).map((s) => ({ requested: s[0]!.requested, allocated: s[0]!.allocated })),
    general: subs.slice(3).map((s) => ({ requested: s[1]!.requested, allocated: s[1]!.allocated })),
    before,
    after: await krwOf(ctx, owners),
    supply: await mintSupply(mint),
  };
}
