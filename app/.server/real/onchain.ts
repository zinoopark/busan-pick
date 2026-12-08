// 계약 셋(발행 busan_ito·명부 busan_registry·시장 busan_market)을 읽고 쓰는 화면 쪽: ITO 공고와 청약, 마켓(AMM) 거래, 내 자산.
// 계약 명령 만들기와 계정 읽기는 ./program.ts, ITO 진행(공고~배당)은 ./ito.ts, [다음 단계로]는 ./demo.ts.
import type { Keypair, PublicKey } from "@solana/web3.js";
import { and, asc, eq, lte, sql } from "drizzle-orm";

import type {
  DividendRecord,
  Holding,
  ItoListItem,
  ItoNotice,
  ItoStage,
  ItoStatus,
  MarketItem,
  MySubscription,
  Portfolio,
  PricePoint,
  TradeQuote,
  TradeSide,
  Tx,
} from "~/lib/types";
import { quoteFor } from "./amm";
import { poolHistory } from "./chart";
import { explorerTxUrl, sendIxs, withRpc } from "./chain/connection";
import { decryptSecret } from "./chain/keys";
import { balances, ensureAtaIx } from "./chain/tokens";
import { BUNDLE, FEE_PCT, JAEMO, SHARED_ITO, SHARED_SHOPS } from "./config";
import { getDb, schema } from "./db";
import { jaemoStage } from "./plan";
import * as P from "./program";
import { complianceKeypair, loadRegistry, pk, type ChainRegistry } from "./registry";
import * as ito from "./ito";
import { sendUnits } from "./chain/units";

type SessionRow = typeof schema.sessions.$inferSelect;
const { likes, txs } = schema;

export function sessionKeypair(s: SessionRow): Keypair {
  return decryptSecret(s.walletSecretEnc);
}

// ─── 우선 청약 대상 ─────────────────────────────────────────────

/** DB증권이 제안한 때(첫 누름) 전에 이재모피자에 좋아요를 누른 회차 */
export async function isEligible(s: SessionRow): Promise<boolean> {
  if (!s.proposedAt) return false;
  const rows = await getDb()
    .select()
    .from(likes)
    .where(and(eq(likes.sessionId, s.id), eq(likes.placeId, JAEMO.placeId), lte(likes.createdAt, s.proposedAt)));
  return rows.length > 0;
}

// ─── 마켓 목록의 원본 ───────────────────────────────────────────

type MarketRef = {
  id: string;
  kind: "shop" | "bundle";
  name: string;
  symbol: string;
  mint: string;
  basePrice: number;
  liquidityLabel: string;
  placeId?: string;
  members?: { name: string; placeId?: string }[];
};

const LENDING_LABEL = "DB증권(가게가 물량 대여)";

function marketRefs(s: SessionRow, reg: ChainRegistry): MarketRef[] {
  const refs: MarketRef[] = [];
  if (jaemoStage(s.step) === "listed" && s.jaemoMint) {
    refs.push({ id: "jaemo", kind: "shop", name: JAEMO.tokenName, symbol: JAEMO.symbol, mint: s.jaemoMint, basePrice: JAEMO.price, liquidityLabel: LENDING_LABEL, placeId: JAEMO.placeId });
  }
  for (const shop of SHARED_SHOPS) {
    const m = reg.shared[shop.key as "bonjeon" | "choryang"];
    if (shop.state !== "trading" || !m || !("pool" in m)) continue;
    refs.push({
      id: shop.key,
      kind: "shop",
      name: shop.tokenName,
      symbol: shop.symbol,
      mint: m.mint,
      basePrice: SHARED_ITO.price,
      liquidityLabel: shop.liquidity === "lending" ? LENDING_LABEL : "가게 직접",
      placeId: shop.placeId,
    });
  }
  if (reg.shared.hotteok) {
    refs.push({ id: "hotteok", kind: "bundle", name: BUNDLE.name, symbol: BUNDLE.symbol, mint: reg.shared.hotteok.mint, basePrice: BUNDLE.basePrice, liquidityLabel: "DB증권", members: BUNDLE.members });
  }
  return refs;
}

async function marketItems(s: SessionRow): Promise<MarketItem[]> {
  const reg = await loadRegistry();
  const refs = marketRefs(s, reg);
  if (refs.length === 0) return [];
  const mints = refs.map((r) => pk(r.mint));
  const [reserves, held] = await Promise.all([
    P.fetchReserves(mints),
    balances(pk(s.walletAddress), mints),
  ]);
  return refs.map((r, i) => {
    const res = reserves[i];
    const price = res ? res.krw / res.share : r.basePrice;
    return {
      id: r.id,
      kind: r.kind,
      name: r.name,
      symbol: r.symbol,
      price,
      basePrice: r.basePrice,
      changePct: (price / r.basePrice - 1) * 100,
      liquidityLabel: r.liquidityLabel,
      feePct: FEE_PCT,
      holding: Number(held[i]),
      placeId: r.placeId,
      members: r.members,
    };
  });
}

// ─── 맛집 화면의 ITO 단계 ───────────────────────────────────────

export type StageInfo = { stage: ItoStage | null; itoId?: string; marketId?: string; price?: number; changePct?: number };

export async function placeStages(s: SessionRow, placeIds: string[]): Promise<Map<string, StageInfo>> {
  const out = new Map<string, StageInfo>();
  const ids = new Set(placeIds);
  const needMarket = [JAEMO.placeId, ...SHARED_SHOPS.filter((x) => x.state === "trading").map((x) => x.placeId)].some((id) => ids.has(id));
  const items = needMarket ? await marketItems(s).catch(() => [] as MarketItem[]) : [];
  const byPlace = new Map(items.filter((m) => m.placeId).map((m) => [m.placeId!, m]));
  for (const id of placeIds) {
    const m = byPlace.get(id);
    if (m) {
      out.set(id, { stage: "trading", marketId: m.id, price: m.price, changePct: m.changePct });
      continue;
    }
    if (id === JAEMO.placeId) {
      out.set(id, jaemoStage(s.step) === "collecting" ? { stage: "collecting" } : { stage: "subscribing", itoId: "jaemo" });
      continue;
    }
    const shop = SHARED_SHOPS.find((x) => x.placeId === id);
    if (!shop) continue;
    if (shop.state === "subscribing") out.set(id, { stage: "subscribing", itoId: shop.key });
    else if (shop.state === "collecting") out.set(id, { stage: "collecting" });
  }
  return out;
}

// ─── ITO ─────────────────────────────────────────────────────

const STATUS: Record<P.PhaseNum, ItoStatus> = { 0: "priority", 1: "general", 2: "settling", 3: "cancelled", 4: "listed" };

function itoMint(s: SessionRow, reg: ChainRegistry, itoId: string): string | null {
  if (itoId === "jaemo") return jaemoStage(s.step) === "collecting" ? null : s.jaemoMint;
  if (itoId === "kalguksu") return reg.shared.kalguksu?.mint ?? null;
  return null;
}

function itoProgressPct(ito: P.ItoAccount): number {
  // 우선 청약 기간에는 우선 몫 대비, 그 뒤로는 청약 물량 대비(화면 S13과 같은 기준)
  return ito.phase === P.PHASE.priority
    ? (ito.priorityRequested / ito.priorityQty) * 100
    : ((ito.priorityRequested + ito.generalRequested) / ito.offerQty) * 100;
}

export async function listItos(s: SessionRow): Promise<ItoListItem[]> {
  const reg = await loadRegistry();
  const out: ItoListItem[] = [];
  for (const id of ["jaemo", "kalguksu"]) {
    const mint = itoMint(s, reg, id);
    if (!mint) continue;
    const ito = await P.fetchIto(pk(mint));
    if (!ito) continue;
    // 이재모피자는 셋째 누름이 중간에 멈춰 체인이 배정 중이어도 목록에 "배정 중"으로 남긴다(단계 번호와 맞게)
    const open = ito.phase === P.PHASE.priority || ito.phase === P.PHASE.general;
    if (id === "jaemo" ? jaemoStage(s.step, STATUS[ito.phase]) === "listed" : !open) continue;
    const isJaemo = id === "jaemo";
    const shop = SHARED_SHOPS.find((x) => x.key === id);
    out.push({
      id,
      shopName: isJaemo ? JAEMO.tokenName : shop!.tokenName,
      category: isJaemo ? JAEMO.category : shop!.category,
      price: ito.priceKrw,
      status: STATUS[ito.phase],
      progressPct: itoProgressPct(ito),
      eligible: isJaemo ? await isEligible(s) : false,
    });
  }
  return out;
}

export async function getIto(s: SessionRow, itoId: string): Promise<ItoNotice | null> {
  const reg = await loadRegistry();
  const mint = itoMint(s, reg, itoId);
  if (!mint) return null;
  const ito = await P.fetchIto(pk(mint));
  if (!ito) return null;
  const isJaemo = itoId === "jaemo";
  const shop = SHARED_SHOPS.find((x) => x.key === itoId);
  const eligible = isJaemo ? await isEligible(s) : false;
  const [subs] = await P.fetchSubs(pk(mint), [pk(s.walletAddress)]);
  const myTxs = await getDb()
    .select()
    .from(txs)
    .where(and(eq(txs.sessionId, s.id), sql`${txs.meta}->>'itoId' = ${itoId}`))
    .orderBy(asc(txs.id));
  const my: MySubscription[] = [];
  (["priority", "general"] as const).forEach((period, idx) => {
    const sub = subs[idx];
    if (!sub) return;
    const settled = sub.settled;
    my.push({
      period,
      qty: sub.requested,
      deposit: sub.requested * ito.priceKrw,
      allocated: settled ? sub.allocated : undefined,
      refunded: settled ? (sub.requested - sub.allocated) * ito.priceKrw : undefined,
      txs: myTxs
        .filter((t) => t.meta.period === period)
        .map((t) => ({ signature: t.signature, label: t.label, explorerUrl: explorerTxUrl(t.signature) })),
    });
  });
  const open = ito.phase === P.PHASE.priority || ito.phase === P.PHASE.general;
  const already = ito.phase === P.PHASE.priority ? !!subs[0] : ito.phase === P.PHASE.general ? !!subs[1] : true;
  let canSubscribe = isJaemo && open && !already && (ito.phase === P.PHASE.general || eligible);
  let disabledReason: string | undefined;
  if (!isJaemo) {
    canSubscribe = false;
    disabledReason = "시연용으로 공고와 진행률만 보여 드려요.";
  } else if (open && already) {
    disabledReason = "이 기간에는 이미 청약했어요. 한 지갑은 기간마다 한 번 청약해요.";
  } else if (ito.phase === P.PHASE.priority && !eligible) {
    disabledReason = "우선 청약은 ITO 제안 전에 좋아요를 누른 분만 할 수 있어요. 일반 청약을 기다려 주세요.";
  }
  return {
    id: itoId,
    placeId: isJaemo ? JAEMO.placeId : shop!.placeId,
    shopName: isJaemo ? JAEMO.tokenName : shop!.tokenName,
    securityType: isJaemo ? JAEMO.securityType : "지분증권",
    price: ito.priceKrw,
    totalSupply: ito.offerQty + ito.liquidityQty,
    offerQty: ito.offerQty,
    priorityQty: ito.priorityQty,
    liquidityQty: ito.liquidityQty,
    liquidityMethod: isJaemo ? JAEMO.liquidityMethod : shop!.liquidity ?? "direct",
    minRaisePct: 80,
    status: STATUS[ito.phase],
    progressPct: itoProgressPct(ito),
    subscribedQty: ito.priorityRequested + ito.generalRequested,
    eligible,
    canSubscribe,
    disabledReason,
    my,
    marketId: ito.phase === P.PHASE.listed && isJaemo ? "jaemo" : undefined,
  };
}

/**
 * 가게 토큰을 받으려면: 명부의 투자자(KYC, 준법감시 서명)이고 그 토큰의 보유 계좌가 열려 있어야 한다(양도 제한).
 * 가입 때 본인확인을 마치면 뒤에서 등록해 두지만, 없으면 여기서 먼저 한 거래로 만든다.
 */
async function ensureInvestor(reg: ChainRegistry, mint: PublicKey, owner: PublicKey) {
  const kyc = await ito.kycUnits([owner], complianceKeypair(reg));
  if (kyc.length) await sendUnits(kyc);
  const hold = await ito.holdingUnits(mint, [owner]);
  if (hold.length) await sendUnits(hold);
}

export async function subscribe(s: SessionRow, itoId: string, qty: number): Promise<Tx[]> {
  if (itoId !== "jaemo") throw new Error("시연용으로 막아 둔 공고예요.");
  if (!Number.isInteger(qty) || qty <= 0) throw new Error("수량을 1개 이상 넣어 주세요.");
  const notice = await getIto(s, itoId);
  if (!notice) throw new Error("아직 열리지 않은 ITO예요.");
  if (!notice.canSubscribe) throw new Error(notice.disabledReason ?? "지금은 청약할 수 없어요.");
  const reg = await loadRegistry();
  const tourist = sessionKeypair(s);
  const deposit = qty * notice.price;
  const [krw] = await balances(tourist.publicKey, [pk(reg.krwMint)]);
  if (BigInt(deposit) > krw) throw new Error(`KRW가 모자라요. 청약에 ${deposit.toLocaleString()}원이 필요해요.`);
  const period = notice.status === "priority" ? "priority" : "general";
  const phase = period === "priority" ? P.PHASE.priority : P.PHASE.general;
  await ensureInvestor(reg, pk(s.jaemoMint!), tourist.publicKey);
  const sig = await sendIxs([await P.ixSubscribe(pk(s.jaemoMint!), tourist.publicKey, qty, phase)], [tourist]);
  await getDb().insert(txs).values({ sessionId: s.id, kind: "subscribe", label: "청약", signature: sig, meta: { itoId, period, qty, deposit } });
  return [{ signature: sig, label: "청약", explorerUrl: explorerTxUrl(sig) }];
}

// ─── 마켓 ────────────────────────────────────────────────────

export const listMarket = (s: SessionRow) => marketItems(s);

export async function getMarketItem(s: SessionRow, id: string) {
  return (await marketItems(s)).find((m) => m.id === id) ?? null;
}

async function marketMint(s: SessionRow, id: string): Promise<PublicKey> {
  const reg = await loadRegistry();
  const ref = marketRefs(s, reg).find((r) => r.id === id);
  if (!ref) throw new Error("마켓에 없는 종목이에요.");
  return pk(ref.mint);
}

/** 마켓 종목의 값 흐름(차트): 풀을 건드린 거래마다 거래 직후 값. 회차에서 보이지 않는 종목이면 빈 목록 */
export async function priceHistory(s: SessionRow, id: string): Promise<PricePoint[]> {
  const reg = await loadRegistry();
  const ref = marketRefs(s, reg).find((r) => r.id === id);
  return ref ? poolHistory(pk(ref.mint), pk(reg.krwMint)) : [];
}

export async function quote(s: SessionRow, id: string, side: TradeSide, qty: number): Promise<TradeQuote> {
  const mint = await marketMint(s, id);
  const [r] = await P.fetchReserves([mint]);
  if (!r) throw new Error("풀이 아직 없어요.");
  return quoteFor(side, qty, r);
}

export async function trade(s: SessionRow, id: string, side: TradeSide, qty: number) {
  if (!Number.isInteger(qty) || qty <= 0) throw new Error("수량을 1개 이상 넣어 주세요.");
  const reg = await loadRegistry();
  const mint = await marketMint(s, id);
  const tourist = sessionKeypair(s);
  const [r] = await P.fetchReserves([mint]);
  if (!r) throw new Error("풀이 아직 없어요.");
  const q = quoteFor(side, qty, r);
  const [krwBal, shareBal] = await balances(tourist.publicKey, [pk(reg.krwMint), mint]);
  if (side === "buy" && BigInt(q.krw) > krwBal) throw new Error(`KRW가 모자라요. ${q.krw.toLocaleString()}원이 필요해요.`);
  if (side === "sell" && BigInt(qty) > shareBal) throw new Error("가진 수량보다 많이 팔 수 없어요.");
  const ix = await P.ixSwap({
    shareMint: mint,
    user: tourist.publicKey,
    krwToShare: side === "buy",
    exactOut: side === "buy",
    amount: qty,
    limit: side === "buy" ? Math.ceil(q.krw * 1.02) : Math.floor(q.krw * 0.98),
  });
  await ensureInvestor(reg, mint, tourist.publicKey);
  const sig = await sendIxs([ensureAtaIx(pk(reg.krwMint), tourist.publicKey), ix], [tourist]);
  // 같은 풀을 여러 사람이 같이 쓰므로, 낸(받은) 금액은 견적이 아니라 체인에 기록된 실제 금액으로
  const actual = await krwDeltaInTx(sig, tourist.publicKey.toBase58(), reg.krwMint);
  const paid = actual === null ? q.krw : Math.abs(actual);
  const [after] = await P.fetchReserves([mint]);
  const result: TradeQuote = {
    ...q,
    krw: paid,
    fee: Math.round((q.fee * paid) / Math.max(1, q.krw)),
    priceAfter: after ? after.krw / after.share : q.priceAfter,
  };
  await getDb().insert(txs).values({ sessionId: s.id, kind: "trade", label: "마켓 거래", signature: sig, meta: { marketId: id, side, qty, krw: paid, quotedKrw: q.krw } });
  return { txs: [{ signature: sig, label: "마켓 거래", explorerUrl: explorerTxUrl(sig) }], quote: result };
}

/** 거래 기록(pre/postTokenBalances)에서 owner의 KRW 변화량. 아직 못 읽으면 null */
async function krwDeltaInTx(signature: string, owner: string, krwMint: string): Promise<number | null> {
  for (let i = 0; i < 6; i++) {
    const tx = await withRpc((c) => c.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 })).catch(() => null);
    if (tx?.meta) {
      const pick = (list: typeof tx.meta.postTokenBalances) =>
        Number(list?.find((b) => b.owner === owner && b.mint === krwMint)?.uiTokenAmount.amount ?? 0);
      return pick(tx.meta.postTokenBalances) - pick(tx.meta.preTokenBalances);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

// ─── 내 자산 ──────────────────────────────────────────────────

export async function getPortfolio(s: SessionRow): Promise<Portfolio> {
  const items = await marketItems(s);
  const rows = await getDb().select().from(txs).where(eq(txs.sessionId, s.id)).orderBy(asc(txs.id));
  const cost = new Map<string, { qty: number; cost: number }>();
  for (const t of rows) {
    const m = t.meta as Record<string, any>;
    if (t.kind === "allocate" && m.allocated > 0) {
      const c = cost.get(m.itoId) ?? { qty: 0, cost: 0 };
      cost.set(m.itoId, { qty: c.qty + m.allocated, cost: c.cost + m.allocated * m.price });
    }
    if (t.kind === "trade") {
      const c = cost.get(m.marketId) ?? { qty: 0, cost: 0 };
      if (m.side === "buy") cost.set(m.marketId, { qty: c.qty + m.qty, cost: c.cost + m.krw });
      else if (c.qty > 0) {
        const avg = c.cost / c.qty;
        cost.set(m.marketId, { qty: c.qty - m.qty, cost: c.cost - avg * m.qty });
      }
    }
  }
  const holdings: Holding[] = items
    .filter((m) => m.holding > 0)
    .map((m) => {
      const c = cost.get(m.id);
      const avgCost = c && c.qty > 0 ? c.cost / c.qty : m.basePrice;
      return {
        marketId: m.id,
        name: m.name,
        kind: m.kind,
        qty: m.holding,
        avgCost,
        price: m.price,
        value: m.holding * m.price,
        returnPct: (m.price / avgCost - 1) * 100,
      };
    });
  const dividends: DividendRecord[] = rows
    .filter((t) => t.kind === "dividend")
    .map((t) => ({
      shopName: JAEMO.tokenName,
      label: "첫 달 배당",
      amount: Number((t.meta as Record<string, unknown>).amount ?? 0),
      txs: [{ signature: t.signature, label: "배당", explorerUrl: explorerTxUrl(t.signature) }],
    }));
  return { holdings, dividends, totalValue: holdings.reduce((a, h) => a + h.value, 0) };
}
