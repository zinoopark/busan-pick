// 계약(Anchor busan_pick)을 쓰는 부분: ITO, 마켓(AMM), 배당, 시연 단계(PRD 5.8).
// 계약 명령 만들기와 계정 읽기는 ./program.ts에 모여 있다.
import { Keypair, PublicKey } from "@solana/web3.js";
import { and, asc, eq, lte, or, isNull, lt, sql } from "drizzle-orm";

import type {
  DemoState,
  DemoStep,
  DividendRecord,
  Holding,
  ItoListItem,
  ItoNotice,
  ItoStage,
  ItoStatus,
  MarketItem,
  MySubscription,
  Portfolio,
  TradeQuote,
  TradeSide,
  Tx,
} from "~/lib/types";
import { explorerTxUrl, type IxUnit, packUnits, pool, sendIxs, sleep } from "./chain/connection";
import { decryptSecret } from "./chain/keys";
import { ata, balances, createMintIxs, ensureAtaIx, mintToIxs } from "./chain/tokens";
import { BUNDLE, FEE_PCT, JAEMO, SHARED_ITO, SHARED_SHOPS, SHARE_DECIMALS } from "./config";
import { getDb, schema } from "./db";
import * as P from "./program";
import { loadRegistry, pk, walletKeypair, type ChainRegistry } from "./registry";

type SessionRow = typeof schema.sessions.$inferSelect;
const { sessions, likes, txs, stepJobs } = schema;

export function sessionKeypair(s: SessionRow): Keypair {
  return decryptSecret(s.walletSecretEnc);
}

// ─── AMM 식 (Uniswap V2, 0.3%) ─────────────────────────────────

/** 정해진 수량을 살 때 낼 KRW (exact out) */
export function amountInForOut(out: number, rIn: number, rOut: number): number {
  if (out >= rOut) return Number.POSITIVE_INFINITY;
  return Math.floor((rIn * out * 1000) / ((rOut - out) * 997)) + 1;
}

/** 정해진 수량을 넣을 때 받을 양 (exact in) */
export function amountOutForIn(inp: number, rIn: number, rOut: number): number {
  return Math.floor((inp * 997 * rOut) / (rIn * 1000 + inp * 997));
}

export function quoteFor(side: TradeSide, qty: number, r: { share: number; krw: number }): TradeQuote {
  const price = r.krw / r.share;
  if (side === "buy") {
    const krw = amountInForOut(qty, r.krw, r.share);
    const noFee = Math.ceil((r.krw * qty) / (r.share - qty));
    return { side, qty, krw, fee: Math.max(0, krw - noFee), price, priceAfter: (r.krw + krw) / (r.share - qty) };
  }
  const krw = amountOutForIn(qty, r.share, r.krw);
  const noFee = Math.floor((qty * r.krw) / (r.share + qty));
  return { side, qty, krw, fee: Math.max(0, noFee - krw), price, priceAfter: (r.krw - krw) / (r.share + qty) };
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
  if (s.step >= 3 && s.jaemoMint) {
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
      out.set(id, s.step === 0 ? { stage: "collecting" } : { stage: "subscribing", itoId: "jaemo" });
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
  if (itoId === "jaemo") return s.step >= 1 ? s.jaemoMint : null;
  if (itoId === "kalguksu") return reg.shared.kalguksu?.mint ?? null;
  return null;
}

function alloc(req: number, totalReq: number, cap: number) {
  return totalReq <= cap ? req : Math.floor((req * cap) / totalReq);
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
    if (!ito || (ito.phase !== P.PHASE.priority && ito.phase !== P.PHASE.general)) continue;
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
  const sig = await sendIxs([ensureAtaIx(mint, tourist.publicKey), ensureAtaIx(pk(reg.krwMint), tourist.publicKey), ix], [tourist]);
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
  const { withRpc } = await import("./chain/connection");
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

// ─── 시연 단계 ────────────────────────────────────────────────

const STEP_TEXT: Record<DemoStep, { title: string; hint: string; next: string | null }> = {
  0: {
    title: "좋아요 모으는 중",
    hint: "시연용 충전과 환전을 한 뒤, 이재모피자에서 QR로 결제하고 좋아요를 눌러 보세요.",
    next: "좋아요가 모이고 DB증권이 이재모피자에 ITO를 제안해요. 우선 청약이 열리고 시연용 지갑들이 먼저 청약해요.",
  },
  1: {
    title: "우선 청약 중",
    hint: "알림이나 투자 탭의 ITO 공고에서 우선 청약을 해 보세요(예: 20개).",
    next: "우선 청약이 끝나고 일반 청약이 열려요. 시연용 지갑들이 남은 물량을 딱 맞게 채워요.",
  },
  2: {
    title: "일반 청약 중",
    hint: "누구나 청약할 수 있어요. 공고에서 진행률을 확인해 보세요.",
    next: "배정하고 남은 청약금을 돌려준 뒤, 토큰을 발행해 마켓에 공모가 10,000원으로 상장해요.",
  },
  3: {
    title: "마켓에서 거래 중",
    hint: "떠나기 전이에요. 남은 KRW로 씨앗호떡 바스켓을 사 보고, 나머지는 USDC로 바꿔 보세요.",
    next: "귀국 뒤 한 달이 지나요. 이재모피자 값이 오르고 첫 달 배당이 들어와요.",
  },
  4: {
    title: "한 달 뒤",
    hint: "내 자산에서 지금 값과 받은 배당을 확인해 보세요. [처음으로]로 다시 할 수 있어요.",
    next: null,
  },
};

export async function getDemoState(s: SessionRow): Promise<DemoState> {
  const step = Math.min(4, Math.max(0, s.step)) as DemoStep;
  const text = STEP_TEXT[step];
  const stale = s.runningSince && Date.now() - s.runningSince.getTime() > 4 * 60_000;
  return {
    step,
    title: text.title,
    hint: text.hint,
    next: text.next,
    running: s.running && !stale ? s.running : null,
    finished: step === 4,
    lastTxs: (s.lastTxs ?? []).map((t) => ({ ...t, explorerUrl: explorerTxUrl(t.signature) })),
  };
}

/** 단계의 진행 상황. DB 쓰기는 거래를 기다리게 하지 않도록 뒤에서 차례로 보내고, 단계 끝에 모두 기다린다. */
class Progress {
  private chain: Promise<unknown> = Promise.resolve();
  private t0 = Date.now();
  private last = Date.now();
  marks: string[] = [];
  constructor(private sessionId: string, public total: number, private done = 0) {}
  tick(label: string, by = 1) {
    const now = Date.now();
    this.marks.push(`${label.slice(0, 18)}:${now - this.last}ms`);
    this.last = now;
    this.done = Math.min(this.total, this.done + by);
    const running = { label, done: this.done, total: this.total };
    this.chain = this.chain.then(() =>
      getDb().update(sessions).set({ running }).where(eq(sessions.id, this.sessionId)).catch(() => {}),
    );
    return Promise.resolve();
  }
  async finish(step: number) {
    await this.chain;
    console.log(`[demo] step${step} ${Date.now() - this.t0}ms ${this.marks.join(" | ")}`);
  }
}

/** 단계 안의 거래 하나. 이미 확인된 것은 건너뛰어, 다시 누르면 이어서 돈다. */
async function job(s: SessionRow, key: string, run: () => Promise<string>): Promise<string> {
  const db = getDb();
  const step = s.step + 1;
  const [done] = await db
    .select()
    .from(stepJobs)
    .where(and(eq(stepJobs.sessionId, s.id), eq(stepJobs.step, step), eq(stepJobs.key, key), eq(stepJobs.status, "confirmed")));
  if (done) return done.signature ?? "";
  let signature = "";
  let status = "confirmed";
  let error: string | null = null;
  try {
    signature = await run();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/already in use/i.test(msg)) {
      status = "confirmed"; // 앞선 시도에서 이미 만들어졌다
    } else {
      status = "failed";
      error = msg.slice(0, 500);
    }
  }
  await db
    .insert(stepJobs)
    .values({ sessionId: s.id, step, key, status, signature, error })
    .onConflictDoUpdate({
      target: [stepJobs.sessionId, stepJobs.step, stepJobs.key],
      set: { status, signature, error, updatedAt: new Date() },
    });
  if (status === "failed") throw new Error(error ?? "거래 실패");
  return signature;
}

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

export async function advanceDemo(s0: SessionRow): Promise<DemoState> {
  const db = getDb();
  if (s0.step >= 4) return getDemoState(s0);
  // 회차 잠금: 도는 중이 아니거나 4분 넘게 멈춘 경우만 잡는다
  const [s] = await db
    .update(sessions)
    .set({ running: { label: "시작하는 중", done: 0, total: 1 }, runningSince: new Date() })
    .where(
      and(
        eq(sessions.id, s0.id),
        or(isNull(sessions.runningSince), isNull(sessions.running), lt(sessions.runningSince, new Date(Date.now() - 4 * 60_000))),
      ),
    )
    .returning();
  if (!s) return getDemoState(s0);

  try {
    const reg = await loadRegistry();
    const runners = [step1, step2, step3, step4];
    const lastTxs = await runners[s.step](s, reg);
    const [after] = await db
      .update(sessions)
      .set({ step: s.step + 1, running: null, runningSince: null, lastTxs })
      .where(eq(sessions.id, s.id))
      .returning();
    return getDemoState(after);
  } catch (e) {
    console.error("[demo]", e);
    const [after] = await db.update(sessions).set({ running: null, runningSince: null }).where(eq(sessions.id, s.id)).returning();
    const state = await getDemoState(after);
    return { ...state, hint: `중간에 멈췄어요. [다음 단계로]를 다시 누르면 이어서 해요. (${(e as Error).message.slice(0, 80)})` };
  }
}

const rec = (signature: string, label: string) => ({ signature, label });

/** 여러 지갑의 KRW 잔액을 한 번의 RPC로 */
async function krwBalances(reg: ChainRegistry, owners: PublicKey[]): Promise<bigint[]> {
  const { withRpc } = await import("./chain/connection");
  const krw = pk(reg.krwMint);
  const infos = await withRpc((c) => c.getMultipleAccountsInfo(owners.map((o) => ata(krw, o)), "confirmed"));
  return infos.map((i) => (i && i.data.length >= 72 ? i.data.readBigUInt64LE(64) : 0n));
}

/** 시연용 지갑 KRW가 모자라면 넉넉히 채운다(KRW는 ops가 찍는다). 대개는 넉넉해서 읽기 한 번으로 끝난다. */
async function topUpKrw(reg: ChainRegistry, owners: PublicKey[], need: bigint) {
  const krw = pk(reg.krwMint);
  const cur = await krwBalances(reg, owners);
  const short = owners.filter((_, i) => cur[i] < need);
  await pool(chunk(short, 5), 4, (group) => sendIxs(group.flatMap((o) => mintToIxs(krw, o, need * 4n))));
}

/** 계정 여러 개가 있는지(또는 토큰 잔액)를 한 번의 RPC로 */
async function accountInfos(accounts: PublicKey[]) {
  const { withRpc } = await import("./chain/connection");
  return withRpc((c) => c.getMultipleAccountsInfo(accounts, "confirmed"));
}

async function tokenAccountBalances(accounts: PublicKey[]): Promise<number[]> {
  const infos = await accountInfos(accounts);
  return infos.map((i) => (i && i.data.length >= 72 ? Number(i.data.readBigUInt64LE(64)) : 0));
}

// 시연용 지갑 10개의 쓰임(PRD 10.3: 10개 안팎)
const PRIORITY_WALLETS = [0, 3] as const; // 0~2: 우선 청약
const GENERAL_WALLETS = [3, 7] as const; // 3~6: 일반 청약
const BOOST_WALLETS = [5, 10] as const; // 5~9: 한 달 뒤 매수

function walletsIn(reg: ChainRegistry, [from, to]: readonly [number, number]) {
  return reg.wallets.demo.slice(from, to).map(walletKeypair);
}

/**
 * 이재모피자 토큰과 ITO 공고를 만든다. 계약은 공고를 우선 청약 기간으로 만들지만,
 * 우선 청약 대상(grant)은 DB증권이 제안하는 첫 누름 때 정하므로 그 전에는 아무도 청약할 수 없다.
 * withAtas면 배정 때 쓸 토큰 계정(관광객, 우선·일반 청약 시연용 지갑)도 미리 만든다.
 * 이미 만들었거나 만드는 중이면 아무것도 하지 않는다.
 */
async function createJaemo(s: SessionRow, reg: ChainRegistry, withAtas: boolean): Promise<string | null> {
  const db = getDb();
  const mintKp = Keypair.generate();
  const ito = P.itoPda(mintKp.publicKey);
  const mintStr = mintKp.publicKey.toBase58();
  const [claimed] = await db
    .update(sessions)
    .set({ jaemoMint: mintStr, jaemoIto: ito.toBase58() })
    .where(and(eq(sessions.id, s.id), isNull(sessions.jaemoMint)))
    .returning({ id: sessions.id });
  if (!claimed) return null; // 다른 요청이 먼저 맡았다
  try {
    const { ixs } = await createMintIxs({ name: JAEMO.tokenName, symbol: JAEMO.symbol, decimals: SHARE_DECIMALS, mint: mintKp, handOverTo: ito });
    const create = await P.ixCreateIto({
      shareMint: mintKp.publicKey,
      shop: pk(reg.wallets.shops.jaemo.address),
      lpProvider: pk(reg.wallets.dbsec.address),
      price: JAEMO.price,
      offerQty: JAEMO.offerQty,
      priorityQty: JAEMO.priorityQty,
      liquidityQty: JAEMO.liquidityQty,
      minRaiseBps: JAEMO.minRaiseBps,
    });
    const sig = await sendIxs([...ixs, create], [mintKp]);
    await db
      .insert(stepJobs)
      .values({ sessionId: s.id, step: 1, key: "create_ito", status: "confirmed", signature: sig })
      .onConflictDoNothing();
    s.jaemoMint = mintStr;
    if (withAtas) {
      const owners = [pk(s.walletAddress), ...walletsIn(reg, PRIORITY_WALLETS), ...walletsIn(reg, GENERAL_WALLETS)].map((o) =>
        o instanceof PublicKey ? o : o.publicKey,
      );
      const groups = packUnits(owners.map((o, i) => ({ ixs: [ensureAtaIx(mintKp.publicKey, o)], key: `ata${i}` })));
      await Promise.all(groups.map((g) => sendIxs(g.ixs)));
    }
    return sig;
  } catch (e) {
    await db
      .update(sessions)
      .set({ jaemoMint: null, jaemoIto: null })
      .where(and(eq(sessions.id, s.id), eq(sessions.jaemoMint, mintStr)));
    s.jaemoMint = null;
    throw e;
  }
}

/** 첫 누름을 빠르게: 관광객이 시연용 충전을 하거나 좋아요를 누르면 뒤에서 미리 만들어 둔다(요청 응답 뒤에 돈다). */
export async function prepareJaemo(s: SessionRow): Promise<void> {
  if (s.step !== 0 || s.jaemoMint) return;
  const reg = await loadRegistry();
  const t = Date.now();
  const sig = await createJaemo(s, reg, true);
  if (sig) console.log(`[demo] prepare ${Date.now() - t}ms ${sig}`);
}

/** 첫 누름에서 쓸 이재모피자 토큰: 미리 만들어 뒀으면 그것을(만드는 중이면 기다림), 아니면 지금 만든다. */
async function jaemoMintFor(s: SessionRow, reg: ChainRegistry): Promise<PublicKey> {
  const db = getDb();
  for (let i = 0; i < 50; i++) {
    if (!s.jaemoMint) {
      await createJaemo(s, reg, false);
      const [fresh] = await db.select().from(sessions).where(eq(sessions.id, s.id));
      s.jaemoMint = fresh?.jaemoMint ?? null;
      if (!s.jaemoMint) continue;
    }
    if (await P.fetchIto(pk(s.jaemoMint))) return pk(s.jaemoMint);
    await sleep(300); // 뒤에서 만드는 중
    const [fresh] = await db.select().from(sessions).where(eq(sessions.id, s.id));
    s.jaemoMint = fresh?.jaemoMint ?? null; // 뒤의 준비가 실패했으면 null이 되어 지금 만든다
  }
  throw new Error("이재모피자 공고를 준비하는 중이에요. 잠시 뒤 다시 눌러 주세요.");
}

/** 거래 단위들을 병렬로 보낸다(각각 이어서 돌기 가능). 서명은 순서대로 */
async function sendGroups(s: SessionRow, groups: IxUnit[]): Promise<string[]> {
  return pool(groups, 6, (g) => job(s, g.key, () => sendIxs(g.ixs, g.signers)));
}

/** 첫 누름(시나리오 5단계): 제안 → 우선 청약 대상 + 시연용 지갑의 우선 청약. 미리 만들어 뒀으면 왕복 1번 */
async function step1(s: SessionRow, reg: ChainRegistry) {
  const db = getDb();
  const p = new Progress(s.id, 3);
  const out: { signature: string; label: string }[] = [];
  const priority = walletsIn(reg, PRIORITY_WALLETS);
  if (!s.proposedAt) {
    s.proposedAt = new Date();
    await db.update(sessions).set({ proposedAt: s.proposedAt }).where(eq(sessions.id, s.id));
  }
  p.tick("시연용 지갑들의 좋아요가 모이고 DB증권이 ITO를 제안하는 중");
  const [eligible, , mint] = await Promise.all([
    isEligible(s),
    topUpKrw(reg, priority.map((k) => k.publicKey), BigInt(Math.max(...JAEMO.priorityPlan) * JAEMO.price)),
    jaemoMintFor(s, reg),
  ]);
  const [created] = await db.select().from(stepJobs).where(and(eq(stepJobs.sessionId, s.id), eq(stepJobs.key, "create_ito")));
  if (created?.signature) out.push(rec(created.signature, "토큰 만들기·ITO 공고"));
  p.tick("시연용 지갑이 우선 청약하는 중");

  const units: IxUnit[] = [];
  if (eligible) units.push({ ixs: [await P.ixGrantPriority(mint, pk(s.walletAddress))], key: "grant:tourist" });
  for (const [i, k] of priority.entries()) {
    units.push({
      ixs: [await P.ixGrantPriority(mint, k.publicKey), await P.ixSubscribe(mint, k.publicKey, JAEMO.priorityPlan[i], P.PHASE.priority)],
      signers: [k],
      key: `pri:${i}`,
    });
  }
  const sigs = await sendGroups(s, packUnits(units));
  sigs.filter(Boolean).forEach((sig) => out.push(rec(sig, "우선 청약 대상·시연용 지갑 우선 청약")));
  p.tick("우선 청약 알림을 보내는 중");
  await p.finish(1);
  return out;
}

/** 둘째 누름(7단계): 우선 청약 마감과 시연용 지갑의 일반 청약을 한 거래로(남은 물량은 마감 전에 계산할 수 있다). 왕복 1번 */
async function step2(s: SessionRow, reg: ChainRegistry) {
  const p = new Progress(s.id, 2);
  const mint = pk(s.jaemoMint!);
  const out: { signature: string; label: string }[] = [];
  const general = walletsIn(reg, GENERAL_WALLETS);
  const [ito] = await Promise.all([
    P.fetchIto(mint),
    topUpKrw(reg, general.map((k) => k.publicKey), BigInt(Math.ceil(JAEMO.offerQty / general.length) * JAEMO.price)),
  ]);
  if (!ito) throw new Error("ITO를 읽지 못했어요");
  const stillPriority = ito.phase === P.PHASE.priority;
  const generalCap = stillPriority ? ito.offerQty - Math.min(ito.priorityRequested, ito.priorityQty) : ito.generalCap;
  const [subs] = [await P.fetchSubs(mint, general.map((k) => k.publicKey))];
  const pending = general.map((k, i) => ({ k, i })).filter(({ i }) => !subs[i][1]); // 이미 일반 청약한 지갑은 건너뜀
  const remaining = generalCap - ito.generalRequested;
  const base = Math.floor(remaining / Math.max(1, pending.length));
  p.tick("우선 청약을 마감하고 일반 청약을 여는 중");

  const units: IxUnit[] = [];
  for (const [n, { k, i }] of pending.entries()) {
    const qty = n === pending.length - 1 ? remaining - base * (pending.length - 1) : base;
    if (qty > 0) units.push({ ixs: [await P.ixSubscribe(mint, k.publicKey, qty, P.PHASE.general)], signers: [k], key: `gen:${i}` });
  }
  const prefix = stillPriority ? [await P.ixAdvance(mint)] : [];
  const groups = packUnits(units, prefix);
  // 첫 거래에 마감이 들어 있으므로, 남는 거래가 있으면 그 뒤에 보낸다
  const [first, ...rest] = groups;
  const sigs = first ? [await job(s, `adv+${first.key}`, () => sendIxs(first.ixs, first.signers))] : [];
  sigs.push(...(await sendGroups(s, rest)));
  if (sigs[0]) out.push(rec(sigs[0], "우선 청약 마감·시연용 지갑 일반 청약"));
  sigs.slice(1).filter(Boolean).forEach((sig) => out.push(rec(sig, "시연용 지갑 일반 청약")));
  p.tick("일반 청약을 채웠어요");
  await p.finish(2);
  return out;
}

/** 셋째 누름(8단계): [마감 + 배정] → [남은 배정 + 대금 나누기 + 풀(상장)]. 왕복 2번 */
async function step3(s: SessionRow, reg: ChainRegistry) {
  const db = getDb();
  const p = new Progress(s.id, 3);
  const mint = pk(s.jaemoMint!);
  const krw = pk(reg.krwMint);
  const out: { signature: string; label: string }[] = [];
  const tourist = pk(s.walletAddress);
  const owners = [tourist, ...reg.wallets.demo.map((w) => pk(w.address))];
  const [subs, ito] = await Promise.all([P.fetchSubs(mint, owners), P.fetchIto(mint)]);
  if (!ito) throw new Error("ITO를 읽지 못했어요");
  const work: { owner: PublicKey; phase: P.PhaseNum; key: string }[] = [];
  owners.forEach((o, i) =>
    subs[i].forEach((sub, ph) => {
      if (sub && !sub.settled) work.push({ owner: o, phase: ph as P.PhaseNum, key: `${o.toBase58().slice(0, 6)}:${ph}` });
    }),
  );
  const shareAtas = await accountInfos(work.map((w) => ata(mint, w.owner)));
  p.tick("청약을 마감하고 배정하는 중");

  const settleUnits: IxUnit[] = [];
  for (const [i, w] of work.entries()) {
    settleUnits.push({
      ixs: [...(shareAtas[i] ? [] : [ensureAtaIx(mint, w.owner)]), await P.ixSettle(mint, w.owner, w.phase)],
      key: `settle:${w.key}`,
    });
  }
  const shop = pk(reg.wallets.shops.jaemo.address);
  const dbsec = walletKeypair(reg.wallets.dbsec);
  const price = ito.priceKrw;
  const listUnit: IxUnit = {
    ixs: [
      ensureAtaIx(mint, dbsec.publicKey),
      ensureAtaIx(krw, dbsec.publicKey),
      ensureAtaIx(krw, shop),
      await P.ixList(mint, dbsec.publicKey, shop),
      await P.ixCreatePool(mint, dbsec.publicKey, JAEMO.liquidityQty, JAEMO.liquidityQty * price),
    ],
    signers: [dbsec],
    key: "list+pool",
  };
  const needAdvance = ito.phase === P.PHASE.general;
  const needList = ito.phase !== P.PHASE.listed;
  const settleSigs = new Map<string, string>();

  // 1번째 왕복: 마감 + 배정(들어가는 만큼)
  const firstGroups = packUnits(settleUnits, needAdvance ? [await P.ixAdvance(mint)] : []);
  let rest: IxUnit[] = [];
  if (needAdvance || firstGroups.length) {
    const [first, ...others] = firstGroups;
    const sig = await job(s, `close+${first.key}`.slice(0, 120), () => sendIxs(first.ixs, first.signers));
    if (sig) first.key.split("+").forEach((k) => settleSigs.set(k, sig));
    if (sig && needAdvance) out.push(rec(sig, "청약 마감·배정·발행"));
    rest = others.flatMap((g) => settleUnits.filter((u) => g.key.split("+").includes(u.key)));
  }
  p.tick("남은 청약금을 돌려주고 대금을 나누는 중");

  // 2번째 왕복: 남은 배정 + 대금 나누기(가게가 DB증권에 유동성 몫 대여) + DB증권이 풀에 넣어 상장
  const lastUnits = needList ? [...rest, listUnit] : rest;
  const lastGroups = packUnits(lastUnits);
  if (lastGroups.length === 1) {
    const g = lastGroups[0];
    const sig = await job(s, g.key.slice(0, 120), () => sendIxs(g.ixs, g.signers));
    if (sig) g.key.split("+").forEach((k) => settleSigs.set(k, sig));
    if (sig && needList) out.push(rec(sig, "대금 나누기·마켓 상장(DB증권이 가게에게서 빌린 유동성으로)"));
  } else if (lastGroups.length > 1) {
    // 한 거래에 안 들어가면: 남은 배정을 병렬로 먼저, 상장은 그 뒤에
    const settleGroups = packUnits(rest);
    const sigs = await sendGroups(s, settleGroups);
    settleGroups.forEach((g, i) => sigs[i] && g.key.split("+").forEach((k) => settleSigs.set(k, sigs[i])));
    if (needList) {
      const sig = await job(s, "list+pool", () => sendIxs(listUnit.ixs, listUnit.signers));
      if (sig) out.push(rec(sig, "대금 나누기·마켓 상장(DB증권이 가게에게서 빌린 유동성으로)"));
    }
  }

  // 관광객의 배정 기록
  const [mine] = await P.fetchSubs(mint, [tourist]);
  for (const [ph, sub] of mine.entries()) {
    if (!sub) continue;
    const sig = settleSigs.get(`settle:${tourist.toBase58().slice(0, 6)}:${ph}`);
    if (!sig) continue;
    await db.insert(txs).values({
      sessionId: s.id,
      kind: "allocate",
      label: "배정",
      signature: sig,
      meta: { itoId: "jaemo", period: ph === 0 ? "priority" : "general", allocated: sub.allocated, refunded: (sub.requested - sub.allocated) * price, price },
    });
  }
  await db.update(sessions).set({ jaemoPool: P.poolPda(mint).toBase58() }).where(eq(sessions.id, s.id));
  p.tick("상장했어요");
  await p.finish(3);
  return out;
}

/** 넷째 누름(10단계): 한 달 뒤. [시연용 지갑 매수 + 배당 선언](병렬) → [배당 지급](병렬). 왕복 2번 */
async function step4(s: SessionRow, reg: ChainRegistry) {
  const db = getDb();
  const p = new Progress(s.id, 3);
  const mint = pk(s.jaemoMint!);
  const krwMint = pk(reg.krwMint);
  const out: { signature: string; label: string }[] = [];
  const buyers = walletsIn(reg, BOOST_WALLETS);
  const shop = walletKeypair(reg.wallets.shops.jaemo);
  const supplyNeed = BigInt((JAEMO.offerQty + JAEMO.liquidityQty) * JAEMO.dividendPerToken);
  const [shopKrw] = await krwBalances(reg, [shop.publicKey]);
  await Promise.all([
    topUpKrw(reg, buyers.map((k) => k.publicKey), 30_000_000n),
    shopKrw < supplyNeed ? sendIxs(mintToIxs(krwMint, shop.publicKey, supplyNeed)) : Promise.resolve(""),
  ]);
  p.tick("한 달 동안 사람들이 이재모피자 토큰을 사는 중, 가게가 배당금을 내는 중");

  // 매수(값이 오른다)와 배당 선언(발행량 × 100원을 계약에 넣음)은 서로 기다릴 필요가 없다
  const [buySigs, declared] = await Promise.all([
    pool(buyers, 5, async (k, i) =>
      job(s, `boost:${i}`, async () =>
        sendIxs(
          [ensureAtaIx(mint, k.publicKey), await P.ixSwap({ shareMint: mint, user: k.publicKey, krwToShare: true, exactOut: true, amount: JAEMO.boostBuys[i], limit: 50_000_000 })],
          [k],
        ),
      ),
    ),
    job(s, "declare", async () => sendIxs([await P.ixDeclareDividend(mint, shop.publicKey, 1, JAEMO.dividendPerToken)], [shop])),
  ]);
  buySigs.filter(Boolean).forEach((sig) => out.push(rec(sig, "시연용 지갑 매수")));
  if (declared) out.push(rec(declared, "배당 선언(1,000만 원)"));
  p.tick("계약이 보유 수량대로 배당을 나누는 중");

  // 지급은 매수가 끝난 뒤의 보유 수량으로(풀에 든 몫은 유동성 공급자 DB증권에게)
  const dbsec = pk(reg.wallets.dbsec.address);
  const tourist = pk(s.walletAddress);
  const holderOwners = [tourist, ...reg.wallets.demo.map((w) => pk(w.address)), dbsec];
  const shareAccounts = holderOwners.map((o) => ata(mint, o));
  const vault = P.poolShareVault(mint);
  const bals = await tokenAccountBalances([...shareAccounts, vault]);
  const payouts = [
    ...holderOwners.map((o, i) => ({ holderShare: shareAccounts[i], recipientKrw: ata(krwMint, o), viaPool: false, bal: bals[i], owner: o })),
    { holderShare: vault, recipientKrw: ata(krwMint, dbsec), viaPool: true, bal: bals[bals.length - 1], owner: dbsec },
  ].filter((x) => x.bal > 0);
  const units: IxUnit[] = [];
  for (const [i, g] of payouts.entries()) {
    units.push({
      ixs: [ensureAtaIx(krwMint, g.owner), await P.ixPayDividend({ shareMint: mint, round: 1, holderShare: g.holderShare, recipientKrw: g.recipientKrw, viaPool: g.viaPool })],
      key: `pay:${i}`,
    });
  }
  const groups = packUnits(units);
  const sigs = await sendGroups(s, groups);
  const touristGroup = groups.findIndex((g) => g.key.split("+").includes("pay:0"));
  const touristSig = payouts[0]?.owner.equals(tourist) && touristGroup >= 0 ? sigs[touristGroup] : "";
  const touristBal = bals[0];
  if (touristBal > 0 && touristSig) {
    await db.insert(txs).values({ sessionId: s.id, kind: "dividend", label: "배당", signature: touristSig, meta: { amount: touristBal * JAEMO.dividendPerToken, perToken: JAEMO.dividendPerToken, qty: touristBal } });
    out.push(rec(touristSig, "배당 지급"));
  }
  p.tick("배당을 나눴어요");
  await p.finish(4);
  return out;
}
