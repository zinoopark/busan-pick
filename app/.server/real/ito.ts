// ITO 진행 모듈(PRD 7장): 공고 → 우선 청약 대상 → 청약 → 기간 마감 → 배정 → 상장(풀) → 배당.
// 동사마다 보낼 명령 단위(IxUnit)를 돌려준다. 체인을 읽는 동사는 이미 된 일을 빼고 돌려주므로 다시 불러도 같은 일을 두 번 보내지 않는다.
// 보내기는 ./chain/units.ts의 sendUnits로 한다(시연 단계는 ./demo.ts의 단계 실행기가 기록과 함께).
// 이재모피자 시연(./demo.ts), 공유 가게 시드(scripts/onchain-seed.ts), PRD 1.4 경우(scripts/prd-cases.ts)와 테스트가 같이 쓴다.
import type { AccountInfo, Keypair, PublicKey } from "@solana/web3.js";

import { withRpc } from "./chain/connection";
import { ata, createMintIxs, ensureAtaIx } from "./chain/tokens";
import type { IxUnit } from "./chain/units";
import { SHARE_DECIMALS } from "./config";
import * as P from "./program";

export type ItoTerms = { price: number; offerQty: number; priorityQty: number; liquidityQty: number; minRaiseBps: number };

const PHASE_NAME: Record<P.PhaseNum, string> = { 0: "priority", 1: "general", 2: "settling", 3: "cancelled", 4: "listed" };

export const subscribeKey = (owner: PublicKey, phase: P.PhaseNum) => `sub:${PHASE_NAME[phase]}:${owner.toBase58()}`;
export const settleKey = (owner: PublicKey, phase: P.PhaseNum) => `settle:${PHASE_NAME[phase]}:${owner.toBase58()}`;
export const closeKey = (from: P.PhaseNum) => `close:${PHASE_NAME[from]}`;

/** 공고 열기: 가게 토큰 민트(메타데이터 포함, 민트 권한은 ITO로 넘김)와 ITO 계정을 한 단위로. 새 민트가 서명한다 */
export async function openUnit(p: {
  mint: Keypair;
  name: string;
  symbol: string;
  shop: PublicKey;
  lpProvider: PublicKey;
  terms: ItoTerms;
  key?: string;
}): Promise<IxUnit> {
  const { ixs } = await createMintIxs({
    name: p.name,
    symbol: p.symbol,
    decimals: SHARE_DECIMALS,
    mint: p.mint,
    handOverTo: P.itoPda(p.mint.publicKey),
  });
  const create = await P.ixCreateIto({ shareMint: p.mint.publicKey, shop: p.shop, lpProvider: p.lpProvider, ...p.terms });
  return { key: p.key ?? "open", ixs: [...ixs, create], signers: [p.mint] };
}

/** 우선 청약 대상 지정 */
export async function grantUnit(mint: PublicKey, wallet: PublicKey): Promise<IxUnit> {
  return { key: `grant:${wallet.toBase58()}`, ixs: [await P.ixGrantPriority(mint, wallet)] };
}

/** 청약 한 건(청약하는 지갑이 서명). grant면 그 지갑의 우선 청약 대상 지정을 같은 단위 앞에 넣는다 */
export async function subscribeUnit(
  mint: PublicKey,
  owner: Keypair,
  qty: number,
  phase: P.PhaseNum,
  opts: { grant?: boolean } = {},
): Promise<IxUnit> {
  const ixs = opts.grant ? [await P.ixGrantPriority(mint, owner.publicKey)] : [];
  ixs.push(await P.ixSubscribe(mint, owner.publicKey, qty, phase));
  return { key: subscribeKey(owner.publicKey, phase), ixs, signers: [owner] };
}

/** 지금 기간을 마감하는 단위(우선 → 일반 → 배정 또는 80% 미달이면 취소). 지금 기간이 from이 아니면 null */
export async function closeUnit(mint: PublicKey, ito: P.ItoAccount, from: P.PhaseNum): Promise<IxUnit | null> {
  if (ito.phase !== from) return null;
  return { key: closeKey(from), ixs: [await P.ixAdvance(mint)] };
}

/** 우선 기간을 마감하면 정해질 일반 청약 한도. 계약(anchor/programs/busan_pick/src/instructions/advance.rs)과 같은 식 */
export function generalCapAfterPriority(ito: P.ItoAccount): number {
  return ito.offerQty - Math.min(ito.priorityRequested, ito.priorityQty);
}

/** 수량을 지갑들에 똑같이 나누고 끝 지갑이 나머지를 맡는다 */
export function splitEvenly(total: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - base * (n - 1) : base));
}

/**
 * 일반 청약을 아직 일반 청약하지 않은 지갑들에 나눠 넣는다. 기본은 남은 물량에 딱 맞게, total을 주면 그만큼.
 * 우선 기간이 아직 열려 있으면 그것을 마감하는 단위(close)를 같이 돌려준다 — close가 먼저 들어가야 한다(sendUnits의 first).
 */
export async function generalFill(
  mint: PublicKey,
  wallets: Keypair[],
  opts: { total?: number } = {},
): Promise<{ close: IxUnit | null; units: IxUnit[]; ito: P.ItoAccount }> {
  const [ito, subs] = await Promise.all([P.fetchIto(mint), P.fetchSubs(mint, wallets.map((k) => k.publicKey))]);
  if (!ito) throw new Error("ITO를 읽지 못했어요");
  if (ito.phase !== P.PHASE.priority && ito.phase !== P.PHASE.general) return { close: null, units: [], ito };
  const close = await closeUnit(mint, ito, P.PHASE.priority);
  const cap = close ? generalCapAfterPriority(ito) : ito.generalCap;
  const pending = wallets.filter((_, i) => !subs[i][P.PHASE.general]);
  const qtys = splitEvenly(opts.total ?? cap - ito.generalRequested, pending.length);
  const units: IxUnit[] = [];
  for (const [i, k] of pending.entries()) {
    if (qtys[i] > 0) units.push(await subscribeUnit(mint, k, qtys[i], P.PHASE.general));
  }
  return { close, units, ito };
}

/**
 * 모두 배정(미달로 취소됐으면 전액 반환): 배정 안 된 청약마다 단위 하나(받을 토큰 계정이 없으면 만들기 포함).
 * 일반 기간이 아직 열려 있으면 그것을 마감하는 단위(close)를 같이 돌려준다 — close가 먼저 들어가야 한다.
 */
export async function settleAll(
  mint: PublicKey,
  owners: PublicKey[],
): Promise<{ close: IxUnit | null; units: IxUnit[]; ito: P.ItoAccount; subs: (P.SubAccount | null)[][] }> {
  const [ito, subs, atas] = await Promise.all([
    P.fetchIto(mint),
    P.fetchSubs(mint, owners),
    accountInfos(owners.map((o) => ata(mint, o))),
  ]);
  if (!ito) throw new Error("ITO를 읽지 못했어요");
  const close = await closeUnit(mint, ito, P.PHASE.general);
  const units: IxUnit[] = [];
  for (const [i, owner] of owners.entries()) {
    for (const [ph, sub] of subs[i].entries()) {
      if (!sub || sub.settled) continue;
      const phase = ph as P.PhaseNum;
      units.push({
        key: settleKey(owner, phase),
        ixs: [...(atas[i] ? [] : [ensureAtaIx(mint, owner)]), await P.ixSettle(mint, owner, phase)],
      });
    }
  }
  return { close, units, ito, subs };
}

/** 상장: 대금 나누기(가게 몫, 유동성 몫은 공급자에게) + 공급자가 공모가로 풀 만들기. 공급자(lp)가 서명. 이미 상장했으면 null */
export async function listUnit(
  mint: PublicKey,
  ito: P.ItoAccount,
  p: { lp: Keypair; shop: PublicKey; krwMint: PublicKey },
): Promise<IxUnit | null> {
  if (ito.phase === P.PHASE.listed) return null;
  return {
    key: "list",
    ixs: [
      ensureAtaIx(mint, p.lp.publicKey),
      ensureAtaIx(p.krwMint, p.lp.publicKey),
      ensureAtaIx(p.krwMint, p.shop),
      await P.ixList(mint, p.lp.publicKey, p.shop),
      await P.ixCreatePool(mint, p.lp.publicKey, ito.liquidityQty, ito.liquidityQty * ito.priceKrw),
    ],
    signers: [p.lp],
  };
}

/** 배당 선언: 가게가 (발행량 × 1개당 금액)을 계약에 넣는다. 이미 선언했으면 null */
export async function declareUnit(
  mint: PublicKey,
  p: { shop: Keypair; round: number; perToken: number },
): Promise<IxUnit | null> {
  const [exists] = await accountInfos([P.dividendPda(mint, p.round)]);
  if (exists) return null;
  return {
    key: `declare:${p.round}`,
    ixs: [await P.ixDeclareDividend(mint, p.shop.publicKey, p.round, p.perToken)],
    signers: [p.shop],
  };
}

/**
 * 배당 지급: 잔액이 있는 보유자마다 단위 하나(받을 KRW 계정 만들기 포함). 풀에 든 몫은 유동성 공급자(lp)에게.
 * 이미 받은(영수증 계정이 있는) 보유자는 뺀다. held는 보유자 주소 → 보유 수량(받았든 아니든).
 */
export async function payAll(
  mint: PublicKey,
  p: { round: number; holders: PublicKey[]; lp: PublicKey; krwMint: PublicKey },
): Promise<{ units: IxUnit[]; held: Map<string, number>; payKeys: Map<string, string> }> {
  const vault = P.poolShareVault(mint);
  const shareAccounts = [...p.holders.map((o) => ata(mint, o)), vault];
  const owners = [...p.holders, p.lp];
  const infos = await accountInfos([...shareAccounts, ...shareAccounts.map((sh) => P.receiptPda(mint, p.round, sh))]);
  const units: IxUnit[] = [];
  const held = new Map<string, number>();
  const payKeys = new Map<string, string>();
  for (const [i, holderShare] of shareAccounts.entries()) {
    const qty = tokenAmount(infos[i]);
    if (qty <= 0) continue;
    const owner = owners[i];
    const viaPool = i === shareAccounts.length - 1;
    const key = `pay:${p.round}:${holderShare.toBase58()}`;
    if (!viaPool) {
      held.set(owner.toBase58(), qty);
      payKeys.set(owner.toBase58(), key);
    }
    if (infos[shareAccounts.length + i]) continue; // 이미 받음
    units.push({
      key,
      ixs: [
        ensureAtaIx(p.krwMint, owner),
        await P.ixPayDividend({ shareMint: mint, round: p.round, holderShare, recipientKrw: ata(p.krwMint, owner), viaPool }),
      ],
    });
  }
  return { units, held, payKeys };
}

// ─── 읽기 ────────────────────────────────────────────────────

/** 계정 여러 개를 한 번의 RPC로(없는 계정은 null) */
export function accountInfos(accounts: PublicKey[]): Promise<(AccountInfo<Buffer> | null)[]> {
  return withRpc((c) => c.getMultipleAccountsInfo(accounts, "confirmed"));
}

/** SPL 토큰 계정의 잔액(없으면 0) */
export function tokenAmount(info: AccountInfo<Buffer> | null | undefined): number {
  return info && info.data.length >= 72 ? Number(info.data.readBigUInt64LE(64)) : 0;
}
