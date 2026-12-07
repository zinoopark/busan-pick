// 화면이 부르는 서버 기능의 약속. 구현은 둘이다.
//  - mock: app/.server/mock/service.ts — 화면을 먼저 만들 때 쓰는 가짜(메모리 상태)
//  - real: app/.server/real/service.ts — DB(Neon) + 솔라나 devnet + 카카오
// 환경 변수 BUSANPICK_SERVICE=real 이면 real, 아니면 mock.
import type {
  ActionResult,
  DemoState,
  ItoListItem,
  ItoNotice,
  MarketItem,
  PayTarget,
  PlaceDetail,
  PlaceSummary,
  Portfolio,
  TradeQuote,
  TradeSide,
  Viewer,
  WalletSummary,
} from "~/lib/types";

export interface BusanPickService {
  // 참가자와 회차 (viewerId는 쿠키의 참가자 ID: app/.server/viewer.ts)
  getViewer(viewerId: string): Promise<Viewer | null>;
  /** S01 흉내 로그인. 새 참가자를 만들고 첫 시연 회차와 지갑을 만든다. */
  createViewer(): Promise<Viewer>;
  /** S02 더미 본인확인 */
  verify(viewerId: string): Promise<Viewer>;
  /** [처음으로]: 새 지갑 + 새 이재모피자 회차. 로그인과 본인확인은 그대로. */
  resetDemo(viewerId: string): Promise<Viewer>;

  // 지갑
  getWallet(viewerId: string): Promise<WalletSummary>;
  /** S04 시연용 충전: USDC 500 */
  demoTopUp(viewerId: string): Promise<ActionResult>;
  /** S05 환전. from 쪽 금액을 넣는다. */
  exchange(
    viewerId: string,
    from: "USDC" | "KRW",
    amount: number,
  ): Promise<ActionResult<{ received: number }>>;

  // 결제 (S06~S08)
  /** QR 내용(솔라나 페이 URL)으로 가게를 알아본다. 모르는 QR이면 null */
  resolvePayQr(payload: string): Promise<PayTarget | null>;
  /** "시연용 QR로 결제"가 쓰는 이재모피자 결제 대상과 그 QR 내용 */
  demoPayTarget(): Promise<PayTarget & { qrPayload: string }>;
  pay(viewerId: string, shopWallet: string, krw: number): Promise<ActionResult>;

  // 맛집 (S09, S10)
  searchPlaces(viewerId: string, query: string): Promise<PlaceSummary[]>;
  /** 좋아요 많은 순(관광객과 DB증권이 같은 목록을 본다) */
  rankPlaces(viewerId: string): Promise<PlaceSummary[]>;
  getPlace(viewerId: string, placeId: string): Promise<PlaceDetail | null>;
  like(viewerId: string, placeId: string): Promise<ActionResult<{ likes: number }>>;

  // ITO (S11, S13~S15)
  listItos(viewerId: string): Promise<ItoListItem[]>;
  getIto(viewerId: string, itoId: string): Promise<ItoNotice | null>;
  subscribe(viewerId: string, itoId: string, qty: number): Promise<ActionResult>;

  // 마켓 (S12, S16~S19)
  listMarket(viewerId: string): Promise<MarketItem[]>;
  getMarketItem(viewerId: string, marketId: string): Promise<MarketItem | null>;
  quote(
    viewerId: string,
    marketId: string,
    side: TradeSide,
    qty: number,
  ): Promise<TradeQuote>;
  trade(
    viewerId: string,
    marketId: string,
    side: TradeSide,
    qty: number,
  ): Promise<ActionResult<{ quote: TradeQuote }>>;

  // 내 자산 (S20)
  getPortfolio(viewerId: string): Promise<Portfolio>;

  // 시연 조작 (S21)
  getDemoState(viewerId: string): Promise<DemoState>;
  /** [다음 단계로]. 단계의 거래를 모두 보내고 끝난 상태를 돌려준다. 도는 동안 getDemoState().running이 진행 상황을 보인다. */
  advanceDemo(viewerId: string): Promise<DemoState>;
}

let instance: Promise<BusanPickService> | null = null;

export function getService(): Promise<BusanPickService> {
  if (!instance) {
    instance =
      process.env.BUSANPICK_SERVICE === "real"
        ? import("./real/service").then((m) => m.createRealService())
        : import("./mock/service").then((m) => m.createMockService());
  }
  return instance;
}
