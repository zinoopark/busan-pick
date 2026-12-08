// ITO 진행 모듈(PRD 7장): 공고 → 우선 청약 대상 → 청약 → 기간 마감 → 배정 → 상장(풀) → 배당.
// 동사마다 보낼 명령 단위(IxUnit)를 돌려준다. 체인을 읽는 동사는 이미 된 일을 빼고 돌려주므로 다시 불러도 같은 일을 두 번 보내지 않는다.
// 보내기는 ./chain/units.ts의 sendUnits로 한다(시연 단계는 ./demo.ts의 단계 실행기가 기록과 함께).
// 이재모피자 시연(./demo.ts), 공유 가게 시드(scripts/onchain-seed.ts), PRD 1.4 경우(scripts/prd-cases.ts)와 테스트가 같이 쓴다.
//
// 계약 셋(./program.ts): 발행(busan_ito), 명부(busan_registry: KYC·보유 계좌·양도 제한·배당), 시장(busan_market).
//  - 관리 명령(공고, 우선 청약 대상, 기간 마감, 상장)은 ops와 준법감시(compliance)가 함께 서명한다.
//  - 가게 토큰을 받는 계좌는 먼저 명부에 보유 계좌로 열려 있어야 한다(KYC된 투자자만): holdingUnits
import type { AccountInfo, Keypair, PublicKey } from "@solana/web3.js";

import { withRpc } from "./chain/connection";
import { ensureAtaIx, ensureShareAtaIx, shareAta, createShareMintIxs } from "./chain/tokens";
import type { IxUnit } from "./chain/units";
import * as P from "./program";

export type ItoTerms = { price: number; offerQty: number; priorityQty: number; liquidityQty: number; minRaiseBps: number };

/** 청약 마감 예정(공고부터 30일). 이 시각 + 7일이 지나도 열려 있으면 누구나 취소(전액 환불)할 수 있다 */
export const SUBSCRIPTION_DAYS = 30;

const PHASE_NAME: Record<P.PhaseNum, string> = { 0: "priority", 1: "general", 2: "settling", 3: "cancelled", 4: "listed" };

export const subscribeKey = (owner: PublicKey, phase: P.PhaseNum) => `sub:${PHASE_NAME[phase]}:${owner.toBase58()}`;
export const settleKey = (owner: PublicKey, phase: P.PhaseNum) => `settle:${PHASE_NAME[phase]}:${owner.toBase58()}`;
export const closeKey = (from: P.PhaseNum) => `close:${PHASE_NAME[from]}`;
export const holdingKey = (owner: PublicKey) => `holding:${owner.toBase58()}`;

/**
 * 공고: [가게 토큰 민트(Token-2022, hook = 명부, 민트 권한은 ITO PDA로)] → [ITO 공고 + 명부에 증권 등록] → [시장 풀 + 거래 장소 등록].
 * 순서대로 보내야 한다: sendUnits([open], { first: mint }) 다음 sendUnits([pool, ...holdingUnits])
 */
export async function openUnits(p: {
  mint: Keypair;
  name: string;
  symbol: string;
  shop: PublicKey;
  lpProvider: PublicKey;
  terms: ItoTerms;
  compliance: Keypair;
  key?: string;
}): Promise<{ mint: IxUnit; open: IxUnit; pool: IxUnit }> {
  const key = p.key ?? "open";
  const { ixs } = await createShareMintIxs({
    name: p.name,
    symbol: p.symbol,
    hookProgram: P.registryProgramId(),
    mint: p.mint,
    handOverTo: P.itoPda(p.mint.publicKey),
  });
  const closeAt = Math.floor(Date.now() / 1000) + SUBSCRIPTION_DAYS * 86_400;
  const create = await P.ixCreateIto({
    shareMint: p.mint.publicKey,
    shop: p.shop,
    lpProvider: p.lpProvider,
    ...p.terms,
    closeAt,
    compliance: p.compliance.publicKey,
  });
  return {
    mint: { key: `${key}:mint`, ixs, signers: [p.mint] },
    open: { key, ixs: [create], signers: [p.compliance] },
    pool: await poolUnit(p.mint.publicKey, p.lpProvider, p.compliance, `${key}:pool`),
  };
}

/**
 * 시장 풀 열기(운영자 ops) + 풀을 명부의 거래 장소로 등록(준법감시) + 풀 금고의 보유 계좌(배당은 유동성 공급자에게).
 * 증권이 명부에 등록된 뒤(공고 뒤)에 보낸다.
 */
export async function poolUnit(mint: PublicKey, lpProvider: PublicKey, compliance: Keypair, key = "pool"): Promise<IxUnit> {
  const pool = P.poolPda(mint);
  const vault = P.poolShareVault(mint);
  return {
    key,
    ixs: [
      await P.ixCreatePool(mint, lpProvider),
      await P.ixApproveInvestor(pool, compliance.publicKey, true),
      await P.ixOpenHolding(mint, pool, vault),
      await P.ixSetBeneficiary(vault, lpProvider, compliance.publicKey),
    ],
    signers: [compliance],
  };
}

/** KYC: 지갑을 명부의 투자자로 등록(준법감시 서명). 이미 등록됐으면 빈 목록 */
export async function kycUnits(wallets: PublicKey[], compliance: Keypair): Promise<IxUnit[]> {
  if (!wallets.length) return [];
  const done = await P.fetchInvestors(wallets);
  const out: IxUnit[] = [];
  for (const [i, w] of wallets.entries()) {
    if (done[i]) continue;
    out.push({ key: `kyc:${w.toBase58()}`, ixs: [await P.ixApproveInvestor(w, compliance.publicKey)], signers: [compliance] });
  }
  return out;
}

/** 가게 토큰 계좌(ATA) + 명부의 보유 계좌를 연다(투자자여야 한다). 이미 열린 것은 뺀다 */
export async function holdingUnits(mint: PublicKey, owners: PublicKey[]): Promise<IxUnit[]> {
  if (!owners.length) return [];
  const holdings = await P.fetchHoldings(mint, owners.map((o) => shareAta(mint, o)));
  const out: IxUnit[] = [];
  for (const [i, o] of owners.entries()) {
    if (holdings[i]) continue;
    out.push({ key: holdingKey(o), ixs: [ensureShareAtaIx(mint, o), await P.ixOpenHolding(mint, o)] });
  }
  return out;
}

/** 우선 청약 대상 지정 */
export async function grantUnit(mint: PublicKey, wallet: PublicKey, compliance: Keypair): Promise<IxUnit> {
  return { key: `grant:${wallet.toBase58()}`, ixs: [await P.ixGrantPriority(mint, wallet, compliance.publicKey)], signers: [compliance] };
}

/**
 * 청약 한 건(청약하는 지갑이 서명). grant면 그 지갑의 우선 청약 대상 지정(준법감시 서명 포함)을 같은 단위 앞에 넣는다.
 * holding이면 가게 토큰 계좌와 보유 계좌를 여는 명령도 앞에 넣는다(아직 없을 때).
 */
export async function subscribeUnit(
  mint: PublicKey,
  owner: Keypair,
  qty: number,
  phase: P.PhaseNum,
  opts: { grant?: Keypair; holding?: boolean } = {},
): Promise<IxUnit> {
  const ixs = opts.grant ? [await P.ixGrantPriority(mint, owner.publicKey, opts.grant.publicKey)] : [];
  if (opts.holding) ixs.push(ensureShareAtaIx(mint, owner.publicKey), await P.ixOpenHolding(mint, owner.publicKey));
  ixs.push(await P.ixSubscribe(mint, owner.publicKey, qty, phase));
  return { key: subscribeKey(owner.publicKey, phase), ixs, signers: [owner, ...(opts.grant ? [opts.grant] : [])] };
}

/** 지금 기간을 마감하는 단위(우선 → 일반 → 배정 또는 80% 미달이면 취소). 지금 기간이 from이 아니면 null */
export async function closeUnit(mint: PublicKey, ito: P.ItoAccount, from: P.PhaseNum, compliance: Keypair): Promise<IxUnit | null> {
  if (ito.phase !== from) return null;
  return { key: closeKey(from), ixs: [await P.ixAdvance(mint, compliance.publicKey)], signers: [compliance] };
}

/** 우선 기간을 마감하면 정해질 일반 청약 한도. 계약(anchor/programs/busan_ito/src/instructions/advance.rs)과 같은 식 */
export function generalCapAfterPriority(ito: P.ItoAccount): number {
  return ito.offerQty - Math.min(ito.priorityRequested, ito.priorityQty);
}

/** 수량을 지갑들에 똑같이 나누고 끝 지갑이 나머지를 맡는다 */
export function splitEvenly(total: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - base * (n - 1) : base));
}

/** 보유 계좌가 열려 있는지(지갑마다) */
export async function hasHolding(mint: PublicKey, owners: PublicKey[]): Promise<boolean[]> {
  const h = await P.fetchHoldings(mint, owners.map((o) => shareAta(mint, o)));
  return h.map((x) => !!x);
}

/**
 * 일반 청약을 아직 일반 청약하지 않은 지갑들에 나눠 넣는다. 기본은 남은 물량에 딱 맞게, total을 주면 그만큼.
 * 우선 기간이 아직 열려 있으면 그것을 마감하는 단위(close)를 같이 돌려준다 — close가 먼저 들어가야 한다(sendUnits의 first).
 */
export async function generalFill(
  mint: PublicKey,
  wallets: Keypair[],
  compliance: Keypair,
  opts: { total?: number } = {},
): Promise<{ close: IxUnit | null; units: IxUnit[]; ito: P.ItoAccount }> {
  const owners = wallets.map((k) => k.publicKey);
  const [ito, subs, holds] = await Promise.all([P.fetchIto(mint), P.fetchSubs(mint, owners), hasHolding(mint, owners)]);
  if (!ito) throw new Error("ITO를 읽지 못했어요");
  if (ito.phase !== P.PHASE.priority && ito.phase !== P.PHASE.general) return { close: null, units: [], ito };
  const close = await closeUnit(mint, ito, P.PHASE.priority, compliance);
  const cap = close ? generalCapAfterPriority(ito) : ito.generalCap;
  const pending = wallets.map((k, i) => ({ k, i })).filter(({ i }) => !subs[i][P.PHASE.general]);
  const qtys = splitEvenly(opts.total ?? cap - ito.generalRequested, pending.length);
  const units: IxUnit[] = [];
  for (const [j, { k, i }] of pending.entries()) {
    if (qtys[j] > 0) units.push(await subscribeUnit(mint, k, qtys[j], P.PHASE.general, { holding: !holds[i] }));
  }
  return { close, units, ito };
}

/**
 * 모두 배정(미달로 취소됐으면 전액 반환): 배정 안 된 청약마다 단위 하나.
 * 일반 기간이 아직 열려 있으면 그것을 마감하는 단위(close)를 같이 돌려준다 — close가 먼저 들어가야 한다.
 */
export async function settleAll(
  mint: PublicKey,
  owners: PublicKey[],
  compliance: Keypair,
): Promise<{ close: IxUnit | null; units: IxUnit[]; ito: P.ItoAccount; subs: (P.SubAccount | null)[][] }> {
  const [ito, subs, holds] = await Promise.all([P.fetchIto(mint), P.fetchSubs(mint, owners), hasHolding(mint, owners)]);
  if (!ito) throw new Error("ITO를 읽지 못했어요");
  const close = await closeUnit(mint, ito, P.PHASE.general, compliance);
  const units: IxUnit[] = [];
  for (const [i, owner] of owners.entries()) {
    let opened = holds[i];
    for (const [ph, sub] of subs[i].entries()) {
      if (!sub || sub.settled) continue;
      const phase = ph as P.PhaseNum;
      const pre = opened ? [] : [ensureShareAtaIx(mint, owner), await P.ixOpenHolding(mint, owner)];
      opened = true;
      units.push({ key: settleKey(owner, phase), ixs: [...pre, await P.ixSettle(mint, owner, phase)] });
    }
  }
  return { close, units, ito, subs };
}

/**
 * 상장: 대금 나누기(가게 몫, 유동성 몫은 공급자에게)와 공급자가 공모가로 풀에 첫 유동성. 공급자(lp)와 준법감시가 서명.
 * 풀(poolUnit)과 공급자의 보유 계좌(holdingUnits)는 먼저 열려 있어야 한다. 이미 상장했으면 null
 */
export async function listUnit(
  mint: PublicKey,
  ito: P.ItoAccount,
  p: { lp: Keypair; shop: PublicKey; krwMint: PublicKey; compliance: Keypair },
): Promise<IxUnit | null> {
  if (ito.phase === P.PHASE.listed) return null;
  return {
    key: "list",
    ixs: [
      await P.ixList(mint, p.lp.publicKey, p.shop, p.compliance.publicKey),
      await P.ixSeedLiquidity(mint, p.lp.publicKey, ito.liquidityQty, ito.liquidityQty * ito.priceKrw),
    ],
    signers: [p.lp, p.compliance],
  };
}

/** 상장 준비: 유동성 공급자와 가게의 KRW 계좌, 공급자의 가게 토큰 보유 계좌 */
export async function listPrepUnits(mint: PublicKey, p: { lp: PublicKey; shop: PublicKey; krwMint: PublicKey }): Promise<IxUnit[]> {
  return [
    { key: "list:krw", ixs: [ensureAtaIx(p.krwMint, p.lp), ensureAtaIx(p.krwMint, p.shop)] },
    ...(await holdingUnits(mint, [p.lp])),
  ];
}

/** 배당 선언: 가게가 (발행량 × 1개당 금액)을 명부의 배당 금고에 넣는다. 이미 round 회차까지 선언했으면 null */
export async function declareUnit(mint: PublicKey, p: { shop: Keypair; round: number; perToken: number }): Promise<IxUnit | null> {
  const rounds = await P.fetchSecurityRounds(mint);
  if (rounds >= p.round) return null;
  return {
    key: `declare:${p.round}`,
    ixs: [await P.ixDeclareDividend(mint, p.shop.publicKey, p.perToken)],
    signers: [p.shop],
  };
}

/**
 * 배당 지급: 받을 몫이 있는 보유 계좌마다 단위 하나(받을 KRW 계좌 만들기 포함). 풀에 든 몫은 유동성 공급자(lp)에게.
 * 이미 받은 보유 계좌는 뺀다. held는 보유자 주소 → 보유 수량(받았든 아니든), payKeys는 보유자 주소 → 단위 이름.
 */
export async function payAll(
  mint: PublicKey,
  p: { round: number; holders: PublicKey[]; lp: PublicKey; krwMint: PublicKey },
): Promise<{ units: IxUnit[]; held: Map<string, number>; payKeys: Map<string, string> }> {
  const accounts = [...p.holders.map((o) => shareAta(mint, o)), P.poolShareVault(mint)];
  const holdings = await P.fetchHoldings(mint, accounts);
  const units: IxUnit[] = [];
  const held = new Map<string, number>();
  const payKeys = new Map<string, string>();
  for (const [i, h] of holdings.entries()) {
    if (!h) continue;
    const viaPool = i === accounts.length - 1;
    const key = `pay:${p.round}:${accounts[i].toBase58()}`;
    if (!viaPool && (h.balance > 0 || h.claimed > 0)) {
      held.set(p.holders[i].toBase58(), h.balance);
      payKeys.set(p.holders[i].toBase58(), key);
    }
    if (h.claimable <= 0) continue; // 이미 받음
    units.push({
      key,
      ixs: [ensureAtaIx(p.krwMint, h.beneficiary), await P.ixClaim(mint, accounts[i], h.beneficiary)],
    });
  }
  return { units, held, payKeys };
}

// ─── 읽기 ────────────────────────────────────────────────────

/** 계정 여러 개를 한 번의 RPC로(없는 계정은 null) */
export function accountInfos(accounts: PublicKey[]): Promise<(AccountInfo<Buffer> | null)[]> {
  return withRpc((c) => c.getMultipleAccountsInfo(accounts, "confirmed"));
}

/** 토큰 계정의 잔액(SPL Token·Token-2022 같은 자리, 없으면 0) */
export function tokenAmount(info: AccountInfo<Buffer> | null | undefined): number {
  return info && info.data.length >= 72 ? Number(info.data.readBigUInt64LE(64)) : 0;
}
