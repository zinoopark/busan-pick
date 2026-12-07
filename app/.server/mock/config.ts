// 가짜 서비스가 쓰는 시연 숫자. 기준: PRD 10장, docs/DECISIONS.md "시연 숫자".
import type { LiquidityMethod } from "~/lib/types";

/** 1 USDC = 1,330 KRW, 수수료 없음 */
export const RATE = 1330;
/** S04 시연용 충전 */
export const TOP_UP_USDC = 500;
/** AMM 수수료 0.3% (Uniswap V2와 같은 식: 997/1000) */
export const FEE_PCT = 0.3;

/** [다음 단계로] 한 번이 도는 시간(대략). 화면의 진행 표시를 만들려고 일부러 늦춘다. */
export const ADVANCE_MS = 2200;

/** 이재모피자 ITO 틀(PRD 10.2). 참가자마다 이 틀대로 회차를 만든다. */
export const JAEMO = {
  placeId: "17733090",
  placeName: "이재모피자 본점",
  tokenName: "이재모피자",
  symbol: "이재모",
  category: "피자",
  address: "부산 중구 광복중앙로 31",
  lat: 35.10003,
  lng: 129.03134,
  securityType: "지분증권",
  price: 10_000,
  totalSupply: 100_000,
  offerQty: 90_000,
  liquidityQty: 10_000,
  priorityQty: 18_000,
  minRaisePct: 80,
  liquidityMethod: "lending" as LiquidityMethod,
  likesStart: 820,
  likesAtProposal: 1_500,
  /** 시연용 지갑 9개의 우선 청약. 합 17,980 + 관광객 20 = 우선 몫 18,000 */
  demoPriority: [3_200, 2_800, 2_400, 2_200, 2_000, 1_800, 1_500, 1_200, 880],
  /** 시연용 지갑 10개가 남은 물량을 나누는 비율 */
  demoGeneralWeights: [14, 12, 11, 10, 10, 9, 9, 9, 8, 8],
  /** 넷째 누름: 시연용 지갑 5개가 합 1,229개를 사서 약 13,004원으로 */
  demoBuys: [246, 246, 246, 246, 245],
  /** 배당 1,000만 원 = 100,000개 × 100원 */
  dividendPerToken: 100,
};

/** 해운대31cm해물칼국수: 일반 청약 64%에 멈춰 둔 공고(청약 버튼 막음) */
export const KALGUKSU_ITO = {
  id: "kalguksu",
  placeId: "26338954",
  shopName: "해운대31cm해물칼국수",
  securityType: "지분증권",
  price: 10_000,
  totalSupply: 50_000,
  offerQty: 45_000,
  liquidityQty: 5_000,
  priorityQty: 9_000,
  minRaisePct: 80,
  liquidityMethod: "direct" as LiquidityMethod,
  progressPct: 64,
  disabledReason: "시연용으로 막아 둔 공고예요. 공고와 진행률만 볼 수 있어요.",
};

/** 모두가 같이 보는 마켓(가게 토큰 둘, 묶음 상품 하나) */
export const SHARED_MARKETS = [
  {
    id: "bonjeon",
    kind: "shop" as const,
    name: "본전돼지국밥",
    symbol: "본전",
    basePrice: 10_000,
    liquidityLabel: "가게 직접",
    placeId: "10332413",
    pool: { token: 9_000, krw: 111_600_000 }, // 12,400원
  },
  {
    id: "choryang",
    kind: "shop" as const,
    name: "초량밀면",
    symbol: "초량",
    basePrice: 10_000,
    liquidityLabel: "DB증권(가게가 물량 대여)",
    placeId: "11043209",
    pool: { token: 9_600, krw: 103_680_000 }, // 10,800원
  },
  {
    id: "hotteok-basket",
    kind: "bundle" as const,
    name: "씨앗호떡 바스켓",
    symbol: "호떡",
    basePrice: 10_000,
    liquidityLabel: "DB증권",
    members: [
      { name: "승기씨앗호떡", placeId: "1497582398" },
      { name: "아저씨 씨앗호떡", placeId: "1838306257" },
      { name: "남포동 원조 찹쌀호떡 본점", placeId: "27411125" },
    ],
    pool: { token: 5_000, krw: 53_000_000 }, // 10,600원
  },
];
