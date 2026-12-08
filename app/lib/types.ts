// 화면(클라이언트)과 서버가 같이 쓰는 뷰 모델.
// 서버 구현(app/.server/service.ts)은 이 타입만 돌려주고, 화면은 이 타입만 읽는다.
// 금액은 화면 단위: KRW는 원(정수), USDC는 소수(예: 500.25), 토큰 수량은 개(정수).

/** 온체인 거래 하나. "검증 기록 보기" 링크가 explorerUrl을 연다. */
export type Tx = {
  signature: string;
  label: string; // 예: "청약", "배정", "환불", "마켓 거래", "배당"
  explorerUrl: string; // https://explorer.solana.com/tx/<sig>?cluster=devnet
};

export type ActionResult<T extends object = {}> =
  | ({ ok: true; txs: Tx[] } & T)
  | { ok: false; error: string };

// ─── 참가자와 시연 회차 ─────────────────────────────────────────

export type Viewer = {
  id: string; // 쿠키의 참가자 ID
  verified: boolean; // 더미 본인확인(S02)을 마쳤는지
  sessionId: string; // 지금 시연 회차
  walletAddress: string;
};

/**
 * 시연 단계. [다음 단계로]를 누를 때마다 하나씩 오른다(PRD 5.8).
 * 0: 시작 — 이재모피자 "좋아요 모으는 중"
 * 1: 첫째 누름(시나리오 5단계) 뒤 — 우선 청약 기간
 * 2: 둘째 누름(7단계) 뒤 — 일반 청약 기간
 * 3: 셋째 누름(8단계) 뒤 — 배정·발행·상장, 마켓에서 거래 중
 * 4: 넷째 누름(10단계) 뒤 — 한 달 뒤, 값 13,000 KRW쯤, 배당 지급. 끝.
 */
export type DemoStep = 0 | 1 | 2 | 3 | 4;

export type DemoProgress = {
  label: string; // 예: "시연용 지갑이 우선 청약하는 중"
  done: number;
  total: number;
};

export type DemoState = {
  step: DemoStep;
  title: string; // 지금 단계. 예: "좋아요 모으는 중"
  hint: string; // 지금 해 볼 수 있는 것. 예: "이재모피자에서 결제하고 좋아요를 눌러 보세요."
  next: string | null; // [다음 단계로]를 누르면 일어날 일. 끝이면 null
  running: DemoProgress | null; // 단계가 도는 중이면 진행 상황
  finished: boolean; // 넷째 누름 뒤 true. [다음 단계로]를 막는다
  lastTxs: Tx[]; // 직전 단계에서 일어난 온체인 거래(시트에서 "검증 기록 보기")
};

// ─── 지갑 ───────────────────────────────────────────────────

export type Notice = {
  id: string;
  kind: "priority" | "ito" | "listed" | "dividend";
  title: string; // 예: "이재모피자 우선 청약 대상이에요"
  body: string;
  href?: string; // 누르면 갈 곳. 예: "/invest/ito/<id>"
};

export type WalletSummary = {
  address: string;
  usdc: number;
  krw: number;
  rate: number; // 1 USDC = rate KRW (시연용 고정, 1330)
  notices: Notice[];
};

/** 결제 QR(솔라나 페이)에서 알아낸 받는 쪽 */
export type PayTarget = {
  shopWallet: string;
  shopName: string;
  placeId: string;
};

// ─── 맛집 ───────────────────────────────────────────────────

/** ITO 단계(PRD 5.3): 좋아요 모으는 중 / 청약 중 / 마켓에서 거래 중 */
export type ItoStage = "collecting" | "subscribing" | "trading";

export type PlaceSummary = {
  id: string; // 카카오 장소 ID
  name: string; // 카카오맵 표기 그대로
  category: string; // 예: "피자"
  address: string;
  imageUrl?: string; // 가게 사진 썸네일(카카오 이미지 검색)
  likes: number;
  liked: boolean;
  stage: ItoStage | null; // 앱의 ITO 대상이 아니면 null(좋아요만)
  itoId?: string; // stage가 subscribing일 때
  marketId?: string; // stage가 trading일 때
  price?: number; // trading일 때 지금 값(KRW)
  changePct?: number; // trading일 때 공모가 대비 %
};

export type PlaceDetail = PlaceSummary & {
  roadAddress?: string;
  phone?: string;
  lat: number;
  lng: number;
  mapImageUrl: string; // 서버 경유 정적 지도 이미지(/api/map/<id>)
  kakaoUrl: string; // 카카오맵에서 보기
};

// ─── 투자: ITO ───────────────────────────────────────────────

export type LiquidityMethod = "lending" | "direct";

export type ItoStatus = "priority" | "general" | "settling" | "listed" | "cancelled";

export type MySubscription = {
  period: "priority" | "general";
  qty: number; // 청약 수량
  deposit: number; // 맡긴 KRW
  allocated?: number; // 배정 수량(배정 뒤)
  refunded?: number; // 돌려받은 KRW(배정 뒤)
  txs: Tx[]; // 청약, 배정, 환불
};

export type ItoNotice = {
  id: string;
  placeId: string;
  shopName: string;
  securityType: string; // "지분증권"
  price: number; // 공모가(토큰 1개 KRW)
  totalSupply: number; // 발행 수량(청약 + 유동성 몫)
  offerQty: number; // 청약 수량
  priorityQty: number; // 우선 배정 몫
  liquidityQty: number; // 유동성 몫
  liquidityMethod: LiquidityMethod;
  minRaisePct: number; // 발행 조건(80)
  status: ItoStatus;
  progressPct: number; // 청약 진행률(0~100+)
  subscribedQty: number; // 지금까지 청약된 수량
  eligible: boolean; // 관광객이 우선 청약 대상인지
  canSubscribe: boolean; // 지금 청약 버튼을 열지
  disabledReason?: string; // 막힌 까닭. 예: "시연용으로 막아 둔 공고예요"
  my: MySubscription[];
  marketId?: string; // 상장 뒤
};

export type ItoListItem = {
  id: string;
  shopName: string;
  category: string;
  price: number;
  status: ItoStatus;
  progressPct: number;
  eligible: boolean;
};

// ─── 투자: 마켓 ──────────────────────────────────────────────

export type MarketItem = {
  id: string;
  kind: "shop" | "bundle";
  name: string;
  symbol: string;
  price: number; // 지금 값(KRW)
  basePrice: number; // 가게 토큰은 공모가, 묶음 상품은 기준가
  changePct: number; // basePrice 대비 %
  liquidityLabel: string; // 예: "DB증권(가게가 물량 대여)", "가게 직접", "DB증권"
  feePct: number; // 0.3
  holding: number; // 내 보유 수량
  placeId?: string; // 가게 토큰이면 그 가게
  members?: { name: string; placeId?: string }[]; // 묶음 상품이면 묶인 가게들
};

export type TradeSide = "buy" | "sell";

/** 풀 값의 흐름(차트): 풀을 건드린 거래 하나의 거래 직후 값(풀 KRW ÷ 풀 토큰). t는 블록 시각(초) */
export type PricePoint = { t: number; price: number; signature: string };

export type TradeQuote = {
  side: TradeSide;
  qty: number;
  krw: number; // 살 때 낼 KRW / 팔 때 받을 KRW (수수료 포함)
  fee: number; // 수수료 KRW
  price: number; // 거래 전 값
  priceAfter: number; // 거래 뒤 값
};

// ─── 내 자산 ────────────────────────────────────────────────

export type Holding = {
  marketId: string;
  name: string;
  kind: "shop" | "bundle";
  qty: number;
  avgCost: number; // 산 값(1개 평균). 청약분은 공모가, 마켓 매수분은 실제 낸 KRW
  price: number; // 지금 값
  value: number; // 평가액
  returnPct: number; // 산 값 대비 수익률
};

export type DividendRecord = {
  shopName: string;
  label: string; // 예: "첫 달 배당"
  amount: number; // KRW
  txs: Tx[];
};

export type Portfolio = {
  holdings: Holding[];
  dividends: DividendRecord[];
  totalValue: number;
};
