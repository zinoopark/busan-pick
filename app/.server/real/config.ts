// 시연 숫자와 가게 — docs/DECISIONS.md "시연 숫자", "시연 가게"의 단일 원본.
// 시드 스크립트(scripts/seed.ts)와 진짜 서비스가 같이 읽는다.

export const RATE_KRW_PER_USDC = 1330;
export const DEMO_TOPUP_USDC = 500;
export const USDC_DECIMALS = 6;
export const KRW_DECIMALS = 0;
export const SHARE_DECIMALS = 0;
export const FEE_PCT = 0.3;

export const TOKEN_META = {
  usdc: { name: "USDC", symbol: "USDC" },
  krw: { name: "KRW", symbol: "KRW" },
} as const;

/** 이재모피자 ITO의 틀(PRD 10.2). 시연 회차마다 이 틀대로 만든다. */
export const JAEMO = {
  placeId: "10070964", // 카카오: 이재모피자 본점
  name: "이재모피자 본점",
  tokenName: "이재모피자",
  symbol: "JAEMO",
  category: "피자",
  securityType: "지분증권",
  price: 10_000,
  offerQty: 90_000,
  priorityQty: 18_000,
  liquidityQty: 10_000,
  minRaiseBps: 8_000,
  liquidityMethod: "lending" as const, // 대여: DB증권이 풀에 넣는다
  dividendPerToken: 100, // 1,000만 원 = 100,000개 × 100
  likesBefore: 820,
  likesAfter: 1_500,
  // 시연용 지갑 0~2의 우선 청약 (합 17,980 + 관광객 20 = 18,000). 일반 청약은 3~6, 한 달 뒤 매수는 5~9
  priorityPlan: [6_000, 6_000, 5_980],
  // 10단계: 시연용 지갑 5~9가 풀에서 사는 수량 (합 1,229 → 약 13,000 KRW)
  boostBuys: [320, 280, 250, 210, 169],
};

export type SharedShop = {
  key: string;
  placeId: string;
  name: string; // 카카오맵 표기
  tokenName: string;
  symbol: string;
  category: string;
  baseLikes: number;
  state: "trading" | "subscribing" | "collecting";
  liquidity?: "lending" | "direct";
  targetPrice?: number; // trading: 미리 넣어 둔 거래로 만들 지금 값
  subscribedPct?: number; // subscribing: 진행률
};

export const SHARED_SHOPS: SharedShop[] = [
  { key: "bonjeon", placeId: "12478775", name: "본전돼지국밥", tokenName: "본전돼지국밥", symbol: "BONJEON", category: "국밥", baseLikes: 2_310, state: "trading", liquidity: "direct", targetPrice: 12_400 },
  { key: "choryang", placeId: "27365831", name: "초량밀면", tokenName: "초량밀면", symbol: "CHORYANG", category: "밀면", baseLikes: 1_870, state: "trading", liquidity: "lending", targetPrice: 10_800 },
  { key: "kalguksu", placeId: "1419994940", name: "해운대31cm해물칼국수 본점", tokenName: "해운대31cm해물칼국수", symbol: "KALGUK", category: "칼국수", baseLikes: 1_420, state: "subscribing", liquidity: "direct", subscribedPct: 64 },
  { key: "samgyetang", placeId: "10189360", name: "남포삼계탕 남포동점", tokenName: "남포삼계탕", symbol: "SAMGYE", category: "삼계탕", baseLikes: 640, state: "collecting" },
];

export const BUNDLE = {
  key: "hotteok",
  name: "씨앗호떡 바스켓",
  tokenName: "씨앗호떡 바스켓",
  symbol: "HOTTEOK",
  basePrice: 10_000,
  targetPrice: 10_600,
  members: [
    { name: "승기씨앗호떡", placeId: "407910557" },
    { name: "아저씨 씨앗호떡", placeId: "700795364" },
    { name: "남포동 원조 찹쌀호떡 본점", placeId: "1609932845" },
  ],
};

/** 공유 가게 ITO의 숫자(공모가는 모두 10,000) */
export const SHARED_ITO = { price: 10_000, offerQty: 90_000, priorityQty: 18_000, liquidityQty: 10_000, minRaiseBps: 8_000 };

export const DEMO_WALLET_COUNT = 10;
