// 가짜 구현: 화면을 먼저 만들 때 쓴다. 상태는 서버 메모리에만 있다(재시작하면 처음으로).
// 시연 흐름은 PRD 5.8, 숫자는 PRD 10장과 docs/DECISIONS.md "시연 숫자"를 따른다.
//  - 참가자마다 시연 회차(지갑 + 이재모피자 ITO 회차)를 따로 둔다.
//  - 본전돼지국밥, 초량밀면, 씨앗호떡 바스켓, 해운대31cm해물칼국수, 남포삼계탕은 모두가 같이 본다.
import type {
  ActionResult,
  DemoProgress,
  DemoState,
  DemoStep,
  DividendRecord,
  Holding,
  ItoListItem,
  ItoNotice,
  ItoStatus,
  MarketItem,
  MySubscription,
  Notice,
  PayTarget,
  PlaceDetail,
  PlaceSummary,
  Portfolio,
  TradeQuote,
  TradeSide,
  Tx,
  Viewer,
  WalletSummary,
} from "~/lib/types";

import type { BusanPickService } from "../service";
import {
  KRW_MINT,
  buyCost,
  fakeTx,
  prorata,
  randomAddress,
  randomId,
  seededAddress,
  sellProceeds,
  spotPrice,
  type Pool,
} from "./chain";
import {
  ADVANCE_MS,
  FEE_PCT,
  JAEMO,
  KALGUKSU_ITO,
  RATE,
  SHARED_MARKETS,
  TOP_UP_USDC,
} from "./config";
import { PLACES, findPlace, searchCatalog, type CatalogPlace } from "./places";

// ─── 상태 ───────────────────────────────────────────────────

type Sub = MySubscription;

/** 참가자 한 명의 이재모피자 ITO 회차 */
type Round = {
  itoId: string;
  marketId: string;
  likesBase: number; // 관광객 좋아요를 뺀 좋아요 수
  status: ItoStatus | null; // null: 좋아요 모으는 중
  eligible: boolean; // ITO 제안 전에 좋아요를 눌렀는지
  demoPriority: number[]; // 시연용 지갑의 우선 청약
  demoGeneral: number[]; // 시연용 지갑의 일반 청약
  subs: Sub[]; // 관광객의 청약(기간마다 한 번)
  pool: Pool | null; // 상장 뒤 풀
};

type Position = { qty: number; cost: number };

type Session = {
  id: string;
  address: string;
  usdcMicro: number; // USDC는 소수 6자리를 정수로
  krw: number;
  likes: Map<string, number>; // placeId → 누른 때
  positions: Map<string, Position>; // marketId → 보유
  dividends: DividendRecord[];
  step: DemoStep;
  running: DemoProgress | null;
  lastTxs: Tx[];
  round: Round;
};

type ViewerRecord = { id: string; verified: boolean; session: Session };

type MarketRef = {
  id: string;
  kind: "shop" | "bundle";
  name: string;
  symbol: string;
  basePrice: number;
  liquidityLabel: string;
  placeId?: string;
  members?: { name: string; placeId?: string }[];
  pool: Pool;
};

type World = {
  viewers: Map<string, ViewerRecord>;
  likes: Map<string, number>; // 같이 보는 가게의 좋아요 수
  markets: Map<string, MarketRef>; // 같이 보는 마켓
};

function createWorld(): World {
  return {
    viewers: new Map(),
    likes: new Map(PLACES.filter((p) => p.id !== JAEMO.placeId).map((p) => [p.id, p.likes])),
    markets: new Map(
      SHARED_MARKETS.map((m): [string, MarketRef] => [m.id, { ...m, pool: { ...m.pool } }]),
    ),
  };
}

// 개발 서버가 모듈을 다시 읽어도 상태를 잃지 않게 globalThis에 둔다.
const store = globalThis as typeof globalThis & { __busanpickMockWorld?: World };
const world = () => (store.__busanpickMockWorld ??= createWorld());

/** 좋아요만 모으는 중인 가게(남포삼계탕) */
const COLLECTING_PLACE_IDS = new Set(["8098424"]);

/** 가게 지갑 주소(시드로 늘 같은 값) */
const shopWalletOf = (placeId: string) => seededAddress(`busanpick:shop:${placeId}`);
const SHOP_BY_WALLET = new Map(PLACES.map((p) => [shopWalletOf(p.id), p]));

function newSession(): Session {
  const id = randomId();
  const short = id.replace(/-/g, "").slice(0, 8);
  return {
    id,
    address: randomAddress(),
    usdcMicro: 0,
    krw: 0,
    likes: new Map(),
    positions: new Map(),
    dividends: [],
    step: 0,
    running: null,
    lastTxs: [],
    round: {
      itoId: `jaemo-${short}`,
      marketId: `jaemo-${short}`,
      likesBase: JAEMO.likesStart,
      status: null,
      eligible: false,
      demoPriority: [],
      demoGeneral: [],
      subs: [],
      pool: null,
    },
  };
}

// ─── 도우미 ─────────────────────────────────────────────────

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round1 = (n: number) => Math.round(n * 10) / 10;
const pctChange = (price: number, base: number) => round1(((price - base) / base) * 100);
const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fail = (error: string) => ({ ok: false as const, error });

function viewerRecord(viewerId: string): ViewerRecord {
  const v = world().viewers.get(viewerId);
  if (!v) throw new Error("참가자를 찾을 수 없어요");
  return v;
}
const sessionOf = (viewerId: string) => viewerRecord(viewerId).session;

const toViewer = (v: ViewerRecord): Viewer => ({
  id: v.id,
  verified: v.verified,
  sessionId: v.session.id,
  walletAddress: v.session.address,
});

const mySubQty = (r: Round, period: Sub["period"]) =>
  sum(r.subs.filter((x) => x.period === period).map((x) => x.qty));

function likesOf(s: Session, placeId: string): number {
  if (placeId === JAEMO.placeId) return s.round.likesBase + (s.likes.has(placeId) ? 1 : 0);
  return world().likes.get(placeId) ?? 0;
}

function resolveMarket(s: Session, marketId: string): MarketRef | null {
  const r = s.round;
  if (marketId === r.marketId) {
    if (r.status !== "listed" || !r.pool) return null;
    return {
      id: r.marketId,
      kind: "shop",
      name: JAEMO.tokenName,
      symbol: JAEMO.symbol,
      basePrice: JAEMO.price,
      liquidityLabel: "DB증권(가게가 물량 대여)",
      placeId: JAEMO.placeId,
      pool: r.pool,
    };
  }
  return world().markets.get(marketId) ?? null;
}

const priceOf = (m: MarketRef) => Math.round(spotPrice(m.pool));

function stageOf(
  s: Session,
  placeId: string,
): Pick<PlaceSummary, "stage" | "itoId" | "marketId" | "price" | "changePct"> {
  if (placeId === JAEMO.placeId) {
    const r = s.round;
    if (r.status === null || r.status === "cancelled") return { stage: "collecting" };
    if (r.status === "listed" && r.pool) {
      const price = Math.round(spotPrice(r.pool));
      return { stage: "trading", marketId: r.marketId, price, changePct: pctChange(price, JAEMO.price) };
    }
    return { stage: "subscribing", itoId: r.itoId };
  }
  if (placeId === KALGUKSU_ITO.placeId) return { stage: "subscribing", itoId: KALGUKSU_ITO.id };
  for (const m of world().markets.values()) {
    if (m.placeId === placeId) {
      const price = priceOf(m);
      return { stage: "trading", marketId: m.id, price, changePct: pctChange(price, m.basePrice) };
    }
  }
  if (COLLECTING_PLACE_IDS.has(placeId)) return { stage: "collecting" };
  return { stage: null };
}

function toSummary(s: Session, p: CatalogPlace): PlaceSummary {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    address: p.address,
    likes: likesOf(s, p.id),
    liked: s.likes.has(p.id),
    ...stageOf(s, p.id),
  };
}

function toMarketItem(s: Session, m: MarketRef): MarketItem {
  const price = priceOf(m);
  return {
    id: m.id,
    kind: m.kind,
    name: m.name,
    symbol: m.symbol,
    price,
    basePrice: m.basePrice,
    changePct: pctChange(price, m.basePrice),
    liquidityLabel: m.liquidityLabel,
    feePct: FEE_PCT,
    holding: s.positions.get(m.id)?.qty ?? 0,
    placeId: m.placeId,
    members: m.members?.map((x) => ({ ...x })),
  };
}

function makeQuote(m: MarketRef, side: TradeSide, qty: number): TradeQuote {
  const price = priceOf(m);
  const { token, krw: reserve } = m.pool;
  if (side === "buy") {
    const { krw, fee } = buyCost(m.pool, qty);
    const after = qty > 0 && qty < token ? (reserve + krw) / (token - qty) : spotPrice(m.pool);
    return { side, qty, krw, fee, price, priceAfter: Math.round(after) };
  }
  const { krw, fee } = sellProceeds(m.pool, qty);
  const after = qty > 0 ? (reserve - krw) / (token + qty) : spotPrice(m.pool);
  return { side, qty, krw, fee, price, priceAfter: Math.round(after) };
}

// ─── ITO ───────────────────────────────────────────────────

function jaemoGate(r: Round): { canSubscribe: boolean; disabledReason?: string } {
  const has = (p: Sub["period"]) => r.subs.some((x) => x.period === p);
  switch (r.status) {
    case "priority":
      if (!r.eligible)
        return {
          canSubscribe: false,
          disabledReason: "우선 청약 대상이 아니에요. 일반 청약 기간에 청약할 수 있어요.",
        };
      if (has("priority"))
        return {
          canSubscribe: false,
          disabledReason: "우선 청약은 한 번만 할 수 있어요. 일반 청약 기간에 한 번 더 할 수 있어요.",
        };
      return { canSubscribe: true };
    case "general":
      if (has("general"))
        return { canSubscribe: false, disabledReason: "일반 청약은 한 번만 할 수 있어요." };
      return { canSubscribe: true };
    case "settling":
      return { canSubscribe: false, disabledReason: "청약을 마감하고 배정하고 있어요." };
    case "listed":
      return { canSubscribe: false, disabledReason: "공모가 끝나고 마켓에 상장했어요." };
    case "cancelled":
      return { canSubscribe: false, disabledReason: "모집이 80%에 못 미쳐 발행을 취소했어요." };
    default:
      return { canSubscribe: false, disabledReason: "아직 ITO가 열리지 않았어요." };
  }
}

function jaemoNotice(s: Session): ItoNotice | null {
  const r = s.round;
  if (r.status === null) return null;
  const priorityQty = sum(r.demoPriority) + mySubQty(r, "priority");
  const subscribedQty = priorityQty + sum(r.demoGeneral) + mySubQty(r, "general");
  // 우선 청약 기간에는 우선 몫 대비, 그 뒤로는 청약 물량 대비
  const progressPct =
    r.status === "priority"
      ? round1((priorityQty / JAEMO.priorityQty) * 100)
      : round1((subscribedQty / JAEMO.offerQty) * 100);
  return {
    id: r.itoId,
    placeId: JAEMO.placeId,
    shopName: JAEMO.tokenName,
    securityType: JAEMO.securityType,
    price: JAEMO.price,
    totalSupply: JAEMO.totalSupply,
    offerQty: JAEMO.offerQty,
    priorityQty: JAEMO.priorityQty,
    liquidityQty: JAEMO.liquidityQty,
    liquidityMethod: JAEMO.liquidityMethod,
    minRaisePct: JAEMO.minRaisePct,
    status: r.status,
    progressPct,
    subscribedQty,
    eligible: r.eligible,
    ...jaemoGate(r),
    my: r.subs.map((x) => ({ ...x, txs: [...x.txs] })),
    marketId: r.status === "listed" ? r.marketId : undefined,
  };
}

function kalguksuNotice(): ItoNotice {
  const k = KALGUKSU_ITO;
  return {
    id: k.id,
    placeId: k.placeId,
    shopName: k.shopName,
    securityType: k.securityType,
    price: k.price,
    totalSupply: k.totalSupply,
    offerQty: k.offerQty,
    priorityQty: k.priorityQty,
    liquidityQty: k.liquidityQty,
    liquidityMethod: k.liquidityMethod,
    minRaisePct: k.minRaisePct,
    status: "general",
    progressPct: k.progressPct,
    subscribedQty: Math.round((k.offerQty * k.progressPct) / 100),
    eligible: false,
    canSubscribe: false,
    disabledReason: k.disabledReason,
    my: [],
  };
}

const toListItem = (n: ItoNotice, category: string): ItoListItem => ({
  id: n.id,
  shopName: n.shopName,
  category,
  price: n.price,
  status: n.status,
  progressPct: n.progressPct,
  eligible: n.eligible,
});

// ─── 알림과 시연 안내 ─────────────────────────────────────────

function noticesOf(s: Session): Notice[] {
  const r = s.round;
  const out: Notice[] = [];
  const ito = `/invest/ito/${r.itoId}`;
  const div = s.dividends.at(-1);
  if (div) {
    out.push({
      id: "dividend",
      kind: "dividend",
      title: `이재모피자 ${div.label} ${won(div.amount)}이 들어왔어요`,
      body: "가게가 낸 배당을 스마트 계약이 보유 수량에 비례해 보냈어요.",
      href: "/me",
    });
  }
  if (r.status === "listed") {
    const allocated = sum(r.subs.map((x) => x.allocated ?? 0));
    out.push({
      id: "listed",
      kind: "listed",
      title:
        allocated > 0
          ? `이재모피자 토큰 ${allocated.toLocaleString("ko-KR")}개를 배정받았어요`
          : "이재모피자가 마켓에 상장했어요",
      body: "공모가 10,000원으로 마켓에 상장했어요. 이제 누구나 사고팔 수 있어요.",
      href: allocated > 0 ? `${ito}/done` : `/invest/market/${r.marketId}`,
    });
  }
  if (r.status === "priority") {
    out.push(
      r.eligible
        ? {
            id: "priority",
            kind: "priority",
            title: "이재모피자 우선 청약 대상이에요",
            body: "ITO 제안 전에 좋아요를 누르셔서 일반 청약보다 먼저 청약할 수 있어요.",
            href: ito,
          }
        : {
            id: "ito",
            kind: "ito",
            title: "이재모피자 ITO가 열렸어요",
            body: "지금은 우선 청약 기간이에요. 일반 청약 기간에 누구나 청약할 수 있어요.",
            href: ito,
          },
    );
  }
  if (r.status === "general") {
    out.push({
      id: "general",
      kind: "ito",
      title: "이재모피자 일반 청약이 열렸어요",
      body: "누구나 한 번 청약할 수 있어요. 우선 청약을 했어도 한 번 더 할 수 있어요.",
      href: ito,
    });
  }
  return out;
}

function demoStateOf(s: Session): DemoState {
  const r = s.round;
  const liked = s.likes.has(JAEMO.placeId);
  const subscribed = (p: Sub["period"]) => r.subs.some((x) => x.period === p);
  const allocated = sum(r.subs.map((x) => x.allocated ?? 0));
  let title: string;
  let hint: string;
  let next: string | null;
  switch (s.step) {
    case 0:
      title = "이재모피자 좋아요 모으는 중";
      hint = liked
        ? "이재모피자에 좋아요를 눌렀어요. 이제 다음 단계로 넘어가 보세요."
        : "시연용 충전과 환전을 한 뒤, 이재모피자 QR로 결제하고 좋아요를 눌러 보세요. 좋아요를 먼저 누르면 우선 청약 대상이 돼요.";
      next =
        "좋아요가 모여 DB증권이 이재모피자에 ITO를 제안해요. 우선 청약 기간이 열리고 시연용 지갑들이 먼저 우선 청약해요.";
      break;
    case 1:
      title = "이재모피자 우선 청약 기간";
      hint = !r.eligible
        ? "ITO 제안 전에 좋아요를 누르지 않아서 우선 청약 대상이 아니에요. 다음 단계의 일반 청약에서 청약할 수 있어요."
        : subscribed("priority")
          ? "우선 청약을 마쳤어요. 다음 단계로 넘어가 보세요."
          : "ITO 공고에서 우선 청약을 해 보세요. 시연에서는 20개(200,000원)를 청약해요.";
      next =
        "우선 청약 기간이 끝나고 일반 청약 기간이 열려요. 시연용 지갑들이 남은 물량에 딱 맞게 청약해요.";
      break;
    case 2:
      title = "이재모피자 일반 청약 기간";
      hint = subscribed("general")
        ? "일반 청약까지 마쳤어요. 다음 단계로 넘어가 배정 결과를 보세요."
        : "ITO 공고에서 진행률과 내 청약을 확인해 보세요. 일반 청약도 한 번 할 수 있어요.";
      next =
        "배정하고 STO로 토큰을 발행해요. 가게가 빌려준 토큰과 대금을 DB증권이 풀에 넣어 공모가 10,000원으로 상장해요.";
      break;
    case 3:
      title = "상장, 마켓에서 거래 중";
      hint =
        allocated > 0
          ? `토큰 ${allocated.toLocaleString("ko-KR")}개가 지갑에 들어왔어요. 떠나기 전에 남은 KRW로 씨앗호떡 바스켓을 사고, 나머지는 USDC로 바꿔 보세요.`
          : "이재모피자가 마켓에 상장했어요. 떠나기 전에 남은 KRW로 씨앗호떡 바스켓을 사고, 나머지는 USDC로 바꿔 보세요.";
      next =
        "귀국 뒤 한 달이 지나요. 시연용 지갑들이 이재모피자 토큰을 사서 값이 13,000원쯤으로 오르고, 배당 1,000만 원이 지급돼요.";
      break;
    default:
      title = "한 달 뒤, 값이 오르고 배당을 받았어요";
      hint = "내 자산에서 오른 값과 받은 배당을 확인해 보세요.";
      next = null;
  }
  return {
    step: s.step,
    title,
    hint,
    next,
    running: s.running ? { ...s.running } : null,
    finished: s.step >= 4,
    lastTxs: [...s.lastTxs],
  };
}

// ─── [다음 단계로] ───────────────────────────────────────────

type Phase = {
  label: string;
  txs: string[];
  start?: () => void;
  onTx?: (index: number, tx: Tx) => void;
  apply?: (txs: Tx[]) => void;
};

function splitByWeights(total: number, weights: number[]): number[] {
  const w = sum(weights);
  const parts = weights.map((x) => Math.floor((total * x) / w));
  parts[parts.length - 1] += total - sum(parts);
  return parts.filter((x) => x > 0);
}

function phasesFor(s: Session): Phase[] {
  const r = s.round;
  switch (s.step) {
    // 첫째 누름(시나리오 5단계): 좋아요가 모이고 ITO가 열리고 시연용 지갑들이 우선 청약
    case 0:
      return [
        {
          label: "시연용 지갑들의 좋아요를 모으는 중",
          txs: [],
          apply: () => {
            const liked = s.likes.has(JAEMO.placeId);
            r.likesBase = JAEMO.likesAtProposal - (liked ? 1 : 0);
            r.eligible = liked; // 제안 전에 좋아요를 누른 사람이 우선 청약 대상
          },
        },
        {
          label: "DB증권 제안으로 이재모피자 ITO를 여는 중",
          txs: ["이재모피자 토큰·ITO 만들기"],
          apply: () => {
            r.status = "priority";
          },
        },
        {
          label: "시연용 지갑 9개가 우선 청약하는 중",
          txs: ["우선 청약 · 시연용 지갑 1~3", "우선 청약 · 시연용 지갑 4~6", "우선 청약 · 시연용 지갑 7~9"],
          onTx: (i) => {
            r.demoPriority = JAEMO.demoPriority.slice(0, (i + 1) * 3);
          },
        },
      ];
    // 둘째 누름(7단계): 일반 청약 기간, 남은 물량에 딱 맞게
    case 1:
      return [
        {
          label: "우선 청약을 마감하는 중",
          txs: ["일반 청약 열기"],
          apply: () => {
            r.status = "general";
          },
        },
        {
          label: "시연용 지갑 10개가 남은 물량을 청약하는 중",
          txs: ["일반 청약 · 시연용 지갑 1~5", "일반 청약 · 시연용 지갑 6~10"],
          apply: () => {
            const priorityTotal = sum(r.demoPriority) + mySubQty(r, "priority");
            const remainder =
              JAEMO.offerQty - Math.min(JAEMO.priorityQty, priorityTotal) - mySubQty(r, "general");
            r.demoGeneral = remainder > 0 ? splitByWeights(remainder, JAEMO.demoGeneralWeights) : [];
          },
        },
      ];
    // 셋째 누름(8단계): 배정, 환불, STO 발행, 대금, 상장
    case 2:
      return allocationPhases(s);
    // 넷째 누름(10단계): 한 달 뒤, 값이 오르고 배당
    case 3:
      return monthLaterPhases(s);
    default:
      return [];
  }
}

function allocationPhases(s: Session): Phase[] {
  const r = s.round;
  const myP = r.subs.find((x) => x.period === "priority");
  const myG = r.subs.find((x) => x.period === "general");
  // 우선: 넘치면 비례, 모자라면 남은 몫은 일반으로
  const pReq = [...r.demoPriority, myP?.qty ?? 0];
  const pAlloc = prorata(pReq, JAEMO.priorityQty);
  const gAvail = JAEMO.offerQty - sum(pAlloc);
  const gReq = [...r.demoGeneral, myG?.qty ?? 0];
  const gAlloc = prorata(gReq, gAvail);
  const allocatedTotal = sum(pAlloc) + sum(gAlloc);
  const myPAlloc = pAlloc[pAlloc.length - 1];
  const myGAlloc = gAlloc[gAlloc.length - 1];
  const success = allocatedTotal >= (JAEMO.offerQty * JAEMO.minRaisePct) / 100;
  const settle = () => {
    r.status = "settling";
  };

  if (!success) {
    return [
      {
        label: "모집이 80%에 못 미쳐 발행을 취소하는 중",
        txs: ["발행 취소", "청약금 전액 환불"],
        start: settle,
        apply: (txs) => {
          for (const sub of r.subs) {
            sub.allocated = 0;
            sub.refunded = sub.deposit;
            sub.txs.push({ ...txs[1], label: "환불" });
            s.krw += sub.deposit;
          }
          r.status = "cancelled";
        },
      },
    ];
  }

  const refundsExist = sum(pReq) > sum(pAlloc) || sum(gReq) > sum(gAlloc);
  const phases: Phase[] = [
    {
      label: "청약을 마감하고 배정하는 중",
      txs: ["배정·발행(STO)"],
      start: settle,
      apply: (txs) => {
        if (myP) {
          myP.allocated = myPAlloc;
          myP.refunded = (myP.qty - myPAlloc) * JAEMO.price;
          myP.txs.push({ ...txs[0], label: "배정" });
        }
        if (myG) {
          myG.allocated = myGAlloc;
          myG.refunded = (myG.qty - myGAlloc) * JAEMO.price;
          myG.txs.push({ ...txs[0], label: "배정" });
        }
        const mine = (myP ? myPAlloc : 0) + (myG ? myGAlloc : 0);
        if (mine > 0) {
          const pos = s.positions.get(r.marketId) ?? { qty: 0, cost: 0 };
          pos.qty += mine;
          pos.cost += mine * JAEMO.price; // 청약분은 공모가로 친다
          s.positions.set(r.marketId, pos);
        }
      },
    },
  ];
  if (refundsExist) {
    phases.push({
      label: "배정받지 못한 청약금을 돌려주는 중",
      txs: ["환불"],
      apply: (txs) => {
        for (const sub of [myP, myG]) {
          if (sub && (sub.refunded ?? 0) > 0) {
            s.krw += sub.refunded ?? 0;
            sub.txs.push({ ...txs[0], label: "환불" });
          }
        }
      },
    });
  }
  phases.push(
    {
      label: "대금을 나누는 중(가게 8억 원, 유동성 1억 원)",
      txs: ["대금 나누기"],
    },
    {
      label: "DB증권이 풀에 넣어 상장하는 중",
      txs: ["유동성 몫 발행·풀 만들기"],
      apply: () => {
        r.pool = { token: JAEMO.liquidityQty, krw: JAEMO.liquidityQty * JAEMO.price };
        r.status = "listed";
      },
    },
  );
  return phases;
}

function monthLaterPhases(s: Session): Phase[] {
  const r = s.round;
  const pool = r.pool;
  const phases: Phase[] = [];
  if (pool) {
    phases.push({
      label: "시연용 지갑 5개가 이재모피자 토큰을 사는 중",
      txs: JAEMO.demoBuys.map((_, i) => `마켓 거래 · 시연용 지갑 ${i + 1}`),
      onTx: (i) => {
        const qty = JAEMO.demoBuys[i];
        const { krw } = buyCost(pool, qty);
        pool.token -= qty;
        pool.krw += krw;
      },
    });
    phases.push({
      label: "가게 지갑에서 배당 1,000만 원을 보내는 중",
      txs: ["배당"],
      apply: (txs) => {
        const qty = s.positions.get(r.marketId)?.qty ?? 0;
        if (qty > 0) {
          const amount = qty * JAEMO.dividendPerToken;
          s.krw += amount;
          s.dividends.push({
            shopName: JAEMO.tokenName,
            label: "첫 달 배당",
            amount,
            txs: [{ ...txs[0] }],
          });
        }
      },
    });
  } else {
    phases.push({ label: "한 달이 지나는 중", txs: [] });
  }
  return phases;
}

// ─── 서비스 ─────────────────────────────────────────────────

export function createMockService(): BusanPickService {
  return {
    async getViewer(viewerId) {
      const v = world().viewers.get(viewerId);
      return v ? toViewer(v) : null;
    },

    async createViewer() {
      const v: ViewerRecord = { id: randomId(), verified: false, session: newSession() };
      world().viewers.set(v.id, v);
      return toViewer(v);
    },

    async verify(viewerId) {
      const v = viewerRecord(viewerId);
      v.verified = true;
      return toViewer(v);
    },

    async resetDemo(viewerId) {
      const v = viewerRecord(viewerId);
      v.session = newSession();
      return toViewer(v);
    },

    // 지갑

    async getWallet(viewerId): Promise<WalletSummary> {
      const s = sessionOf(viewerId);
      return {
        address: s.address,
        usdc: s.usdcMicro / 1e6,
        krw: s.krw,
        rate: RATE,
        notices: noticesOf(s),
      };
    },

    async demoTopUp(viewerId): Promise<ActionResult> {
      const s = sessionOf(viewerId);
      s.usdcMicro += TOP_UP_USDC * 1e6;
      return { ok: true, txs: [fakeTx("시연용 충전")] };
    },

    async exchange(viewerId, from, amount): Promise<ActionResult<{ received: number }>> {
      const s = sessionOf(viewerId);
      if (!Number.isFinite(amount) || amount <= 0) return fail("바꿀 금액을 넣어 주세요.");
      if (from === "USDC") {
        const micro = Math.round(amount * 1e6);
        if (micro > s.usdcMicro) return fail("USDC가 모자라요.");
        const received = Math.floor((micro * RATE) / 1e6);
        if (received < 1) return fail("1원 넘게 받을 만큼 넣어 주세요.");
        s.usdcMicro -= micro;
        s.krw += received;
        return { ok: true, txs: [fakeTx("환전")], received };
      }
      const krw = Math.floor(amount);
      if (krw > s.krw) return fail("KRW가 모자라요.");
      const micro = Math.floor((krw * 1e6) / RATE);
      if (micro < 1) return fail("바꿀 금액이 너무 적어요.");
      s.krw -= krw;
      s.usdcMicro += micro;
      return { ok: true, txs: [fakeTx("환전")], received: micro / 1e6 };
    },

    // 결제

    async resolvePayQr(payload): Promise<PayTarget | null> {
      const m = /^solana:([1-9A-HJ-NP-Za-km-z]{32,44})(?:\?(.*))?$/.exec(payload.trim());
      if (!m) return null;
      const params = new URLSearchParams(m[2] ?? "");
      const token = params.get("spl-token");
      if (token && token !== KRW_MINT) return null;
      const place = SHOP_BY_WALLET.get(m[1]);
      return place ? { shopWallet: m[1], shopName: place.name, placeId: place.id } : null;
    },

    async demoPayTarget() {
      const shopWallet = shopWalletOf(JAEMO.placeId);
      const qrPayload = `solana:${shopWallet}?spl-token=${KRW_MINT}&label=${encodeURIComponent(JAEMO.tokenName)}`;
      return { shopWallet, shopName: JAEMO.placeName, placeId: JAEMO.placeId, qrPayload };
    },

    async pay(viewerId, shopWallet, krw): Promise<ActionResult> {
      const s = sessionOf(viewerId);
      if (!SHOP_BY_WALLET.has(shopWallet)) return fail("모르는 가게예요.");
      const amount = Math.floor(krw);
      if (!(amount >= 1)) return fail("결제 금액을 넣어 주세요.");
      if (amount > s.krw) return fail(`KRW가 ${won(amount - s.krw)} 모자라요.`);
      s.krw -= amount;
      return { ok: true, txs: [fakeTx("결제")] };
    },

    // 맛집

    async searchPlaces(viewerId, query) {
      const s = sessionOf(viewerId);
      return searchCatalog(query).map((p) => toSummary(s, p));
    },

    async rankPlaces(viewerId) {
      const s = sessionOf(viewerId);
      return PLACES.map((p) => toSummary(s, p))
        .filter((p) => p.likes > 0)
        .sort((a, b) => b.likes - a.likes);
    },

    async getPlace(viewerId, placeId): Promise<PlaceDetail | null> {
      const s = sessionOf(viewerId);
      const p = findPlace(placeId);
      if (!p) return null;
      return {
        ...toSummary(s, p),
        roadAddress: p.address,
        lat: p.lat,
        lng: p.lng,
        mapImageUrl: "/map-placeholder.svg",
        kakaoUrl: `https://place.map.kakao.com/${p.id}`,
      };
    },

    async like(viewerId, placeId) {
      const s = sessionOf(viewerId);
      if (!findPlace(placeId)) return fail("모르는 가게예요.");
      if (s.likes.has(placeId)) return fail("이미 좋아요를 누른 가게예요.");
      s.likes.set(placeId, Date.now());
      if (placeId !== JAEMO.placeId) {
        const w = world();
        w.likes.set(placeId, (w.likes.get(placeId) ?? 0) + 1);
      }
      return { ok: true, txs: [], likes: likesOf(s, placeId) };
    },

    // ITO

    async listItos(viewerId) {
      const s = sessionOf(viewerId);
      const out: ItoListItem[] = [];
      const jaemo = jaemoNotice(s);
      if (jaemo) out.push(toListItem(jaemo, JAEMO.category));
      out.push(toListItem(kalguksuNotice(), "칼국수"));
      return out;
    },

    async getIto(viewerId, itoId) {
      const s = sessionOf(viewerId);
      if (itoId === KALGUKSU_ITO.id) return kalguksuNotice();
      if (itoId === s.round.itoId) return jaemoNotice(s);
      return null;
    },

    async subscribe(viewerId, itoId, qty): Promise<ActionResult> {
      const s = sessionOf(viewerId);
      if (itoId === KALGUKSU_ITO.id) return fail(KALGUKSU_ITO.disabledReason);
      const r = s.round;
      if (itoId !== r.itoId || r.status === null) return fail("청약할 수 없는 공고예요.");
      const gate = jaemoGate(r);
      if (!gate.canSubscribe) return fail(gate.disabledReason ?? "지금은 청약할 수 없어요.");
      if (!Number.isInteger(qty) || qty < 1) return fail("수량을 1개 넘게 넣어 주세요.");
      const deposit = qty * JAEMO.price;
      if (deposit > s.krw) return fail(`KRW가 ${won(deposit - s.krw)} 모자라요.`);
      s.krw -= deposit;
      const tx = fakeTx("청약");
      r.subs.push({
        period: r.status === "priority" ? "priority" : "general",
        qty,
        deposit,
        txs: [tx],
      });
      return { ok: true, txs: [tx] };
    },

    // 마켓

    async listMarket(viewerId) {
      const s = sessionOf(viewerId);
      const out: MarketItem[] = [];
      const jaemo = resolveMarket(s, s.round.marketId);
      if (jaemo) out.push(toMarketItem(s, jaemo));
      for (const m of world().markets.values()) out.push(toMarketItem(s, m));
      return out;
    },

    async getMarketItem(viewerId, marketId) {
      const s = sessionOf(viewerId);
      const m = resolveMarket(s, marketId);
      return m ? toMarketItem(s, m) : null;
    },

    async quote(viewerId, marketId, side, qty) {
      const s = sessionOf(viewerId);
      const m = resolveMarket(s, marketId);
      if (!m) throw new Error("마켓에 없는 상품이에요.");
      return makeQuote(m, side, Math.max(0, Math.floor(qty)));
    },

    async trade(viewerId, marketId, side, qty) {
      const s = sessionOf(viewerId);
      const m = resolveMarket(s, marketId);
      if (!m) return fail("마켓에 없는 상품이에요.");
      if (!Number.isInteger(qty) || qty < 1) return fail("수량을 1개 넘게 넣어 주세요.");
      const quote = makeQuote(m, side, qty);
      if (side === "buy") {
        if (qty >= m.pool.token) return fail("풀에 있는 수량보다 많이 살 수 없어요.");
        if (quote.krw > s.krw) return fail(`KRW가 ${won(quote.krw - s.krw)} 모자라요.`);
        s.krw -= quote.krw;
        m.pool.token -= qty;
        m.pool.krw += quote.krw;
        const pos = s.positions.get(m.id) ?? { qty: 0, cost: 0 };
        pos.qty += qty;
        pos.cost += quote.krw; // 마켓 매수분은 실제로 낸 KRW
        s.positions.set(m.id, pos);
      } else {
        const pos = s.positions.get(m.id);
        if (!pos || pos.qty < qty) return fail("가진 수량보다 많이 팔 수 없어요.");
        s.krw += quote.krw;
        m.pool.token += qty;
        m.pool.krw -= quote.krw;
        const avg = pos.cost / pos.qty;
        pos.qty -= qty;
        pos.cost = pos.qty === 0 ? 0 : pos.cost - avg * qty;
      }
      return { ok: true, txs: [fakeTx("마켓 거래")], quote };
    },

    // 내 자산

    async getPortfolio(viewerId): Promise<Portfolio> {
      const s = sessionOf(viewerId);
      const holdings: Holding[] = [];
      for (const [marketId, pos] of s.positions) {
        if (pos.qty <= 0) continue;
        const m = resolveMarket(s, marketId);
        if (!m) continue;
        const price = priceOf(m);
        const avg = pos.cost / pos.qty;
        holdings.push({
          marketId,
          name: m.name,
          kind: m.kind,
          qty: pos.qty,
          avgCost: avg, // 반올림하지 않는다(화면이 평균 × 수량으로 산 값 합계를 보인다)
          price,
          value: price * pos.qty,
          returnPct: round1(((price - avg) / avg) * 100),
        });
      }
      return {
        holdings,
        dividends: s.dividends.map((d) => ({ ...d, txs: [...d.txs] })),
        totalValue: sum(holdings.map((h) => h.value)),
      };
    },

    // 시연 조작

    async getDemoState(viewerId) {
      return demoStateOf(sessionOf(viewerId));
    },

    async advanceDemo(viewerId) {
      const s = sessionOf(viewerId);
      if (s.running || s.step >= 4) return demoStateOf(s);
      const phases = phasesFor(s);
      const total = sum(phases.map((p) => Math.max(1, p.txs.length)));
      const tick = Math.max(120, Math.round(ADVANCE_MS / total));
      let progress: DemoProgress = { label: phases[0]?.label ?? "", done: 0, total };
      s.running = progress;
      const txs: Tx[] = [];
      try {
        for (const phase of phases) {
          progress = { ...progress, label: phase.label };
          s.running = progress;
          phase.start?.();
          const mine: Tx[] = [];
          if (phase.txs.length === 0) {
            await sleep(tick);
            progress = { ...progress, done: progress.done + 1 };
            s.running = progress;
          }
          for (let i = 0; i < phase.txs.length; i++) {
            await sleep(tick);
            const tx = fakeTx(phase.txs[i]);
            mine.push(tx);
            txs.push(tx);
            phase.onTx?.(i, tx);
            progress = { ...progress, done: progress.done + 1 };
            s.running = progress;
          }
          phase.apply?.(mine);
        }
        s.step = Math.min(4, s.step + 1) as DemoStep;
        s.lastTxs = txs;
      } finally {
        s.running = null;
      }
      return demoStateOf(s);
    },
  };
}
