// 시연 계획(PRD 10·11장): 이재모피자 시나리오의 숫자에서 나오는 것을 한 곳에서 만든다.
//  - 시연용 지갑 10개의 쓰임과 관광객 몫
//  - 시나리오대로 갔을 때의 기대값(우선 몫, 상장 뒤 값, 수익률, 배당) — 테스트도 여기서 읽는다
//  - 화면 문구(단계 설명, 알림 띠)
//  - 단계마다 이재모피자를 어떻게 보일지(jaemoStage)
// 숫자의 원본은 ./config.ts의 JAEMO. 여기서는 그 숫자에서 나오는 것만 만든다(계약·DB를 부르지 않는다).
import type { DemoStep, ItoStatus } from "~/lib/types";
import { afterTrade } from "./amm";
import { DEMO_WALLET_COUNT, JAEMO } from "./config";

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
export const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
/** 1,000만 원 처럼 만 원 단위로 */
export const manwon = (n: number) => `${(n / 10_000).toLocaleString("ko-KR")}만 원`;

/** 시연용 지갑 10개의 쓰임: [시작, 끝) 번호. 우선 청약 0~2, 일반 청약 3~6, 한 달 뒤 매수 5~9 */
export const WALLET_ROLES = {
  priority: [0, JAEMO.priorityPlan.length],
  general: [3, 7],
  boost: [DEMO_WALLET_COUNT - JAEMO.boostBuys.length, DEMO_WALLET_COUNT],
} as const satisfies Record<string, readonly [number, number]>;
export type WalletRole = keyof typeof WALLET_ROLES;

export function roleIndexes(role: WalletRole): number[] {
  const [from, to] = WALLET_ROLES[role];
  return Array.from({ length: to - from }, (_, i) => from + i);
}

/** 관광객이 우선 청약하는 수량(PRD 11장 6단계): 우선 몫에서 시연용 지갑 몫을 뺀 나머지 */
export const TOURIST_PRIORITY_QTY = JAEMO.priorityQty - sum(JAEMO.priorityPlan);

/** 시나리오대로 갔을 때의 기대값 */
export const EXPECTED = (() => {
  // 상장 뒤 풀은 유동성 몫 × 공모가. 한 달 뒤 시연용 지갑들이 boostBuys만큼 산다
  let pool = { share: JAEMO.liquidityQty, krw: JAEMO.liquidityQty * JAEMO.price };
  for (const q of JAEMO.boostBuys) pool = afterTrade("buy", q, pool);
  const priceAfterBoost = pool.krw / pool.share;
  return {
    /** 시연용 지갑 우선 청약 합 */
    demoPriorityQty: sum(JAEMO.priorityPlan),
    /** 우선 청약 합(= 우선 몫) */
    priorityTotal: sum(JAEMO.priorityPlan) + TOURIST_PRIORITY_QTY,
    /** 우선 몫이 청약 물량에서 차지하는 비율(%) */
    priorityPct: (JAEMO.priorityQty / JAEMO.offerQty) * 100,
    /** 관광객이 배정받는 수량(우선 몫이 딱 차고 일반은 남은 물량에 딱 맞으므로 깎이지 않는다) */
    touristAllocated: TOURIST_PRIORITY_QTY,
    /** 한 달 뒤 값(KRW/개, 약 13,000) */
    priceAfterBoost,
    /** 관광객의 수익률(%) */
    returnPct: (priceAfterBoost / JAEMO.price - 1) * 100,
    /** 배당 총액(발행량 × 1개당) */
    dividendTotal: (JAEMO.offerQty + JAEMO.liquidityQty) * JAEMO.dividendPerToken,
    /** 관광객이 받는 첫 달 배당 */
    touristDividend: TOURIST_PRIORITY_QTY * JAEMO.dividendPerToken,
  };
})();

// ─── 화면 문구 ───────────────────────────────────────────────

export const STEP_TEXT: Record<DemoStep, { title: string; hint: string; next: string | null }> = {
  0: {
    title: "좋아요 모으는 중",
    hint: `시연용 충전과 환전을 한 뒤, ${JAEMO.tokenName}에서 QR로 결제하고 좋아요를 눌러 보세요.`,
    next: `좋아요가 모이고 DB증권이 ${JAEMO.tokenName}에 ITO를 제안해요. 우선 청약이 열리고 시연용 지갑들이 먼저 청약해요.`,
  },
  1: {
    title: "우선 청약 중",
    hint: `알림이나 투자 탭의 ITO 공고에서 우선 청약을 해 보세요(예: ${TOURIST_PRIORITY_QTY}개).`,
    next: "우선 청약이 끝나고 일반 청약이 열려요. 시연용 지갑들이 남은 물량을 딱 맞게 채워요.",
  },
  2: {
    title: "일반 청약 중",
    hint: "누구나 청약할 수 있어요. 공고에서 진행률을 확인해 보세요.",
    next: `배정하고 남은 청약금을 돌려준 뒤, 토큰을 발행해 마켓에 공모가 ${won(JAEMO.price)}으로 상장해요.`,
  },
  3: {
    title: "마켓에서 거래 중",
    hint: "떠나기 전이에요. 남은 KRW로 씨앗호떡 바스켓을 사 보고, 나머지는 USDC로 바꿔 보세요.",
    next: `귀국 뒤 한 달이 지나요. ${JAEMO.tokenName} 값이 오르고 첫 달 배당이 들어와요.`,
  },
  4: {
    title: "한 달 뒤",
    hint: "내 자산에서 지금 값과 받은 배당을 확인해 보세요. [처음으로]로 다시 할 수 있어요.",
    next: null,
  },
};

export type NoticeKind = "priority" | "ito" | "general" | "listed" | "dividend";

export const NOTICE_TEXT: Record<NoticeKind, { title: string; body: string }> = {
  priority: {
    title: `${JAEMO.tokenName} 우선 청약 대상이에요`,
    body: `좋아요를 먼저 누른 분께 청약 물량의 ${EXPECTED.priorityPct}%를 먼저 배정해요.`,
  },
  ito: { title: `${JAEMO.tokenName} ITO가 열렸어요`, body: "누구나 청약할 수 있어요." },
  general: { title: `${JAEMO.tokenName} 일반 청약 중이에요`, body: "누구나 청약할 수 있어요." },
  listed: { title: `${JAEMO.tokenName}가 마켓에 상장됐어요`, body: `공모가 ${won(JAEMO.price)}에서 거래를 시작해요.` },
  dividend: { title: `${JAEMO.tokenName} 첫 달 배당이 들어왔어요`, body: `토큰 1개에 ${won(JAEMO.dividendPerToken)}씩 받았어요.` },
};

// ─── 단계마다 이재모피자를 어떻게 보일지 ─────────────────────────

export type JaemoStage = "collecting" | "priority" | "general" | "settling" | "listed";

/**
 * 이 회차에서 이재모피자를 어떻게 보일지. 단계 번호(DB)가 이야기의 순서를 정하고,
 * 체인의 ITO 상태를 알면(공고 화면·목록) 그것이 지금 할 수 있는 일을 정한다.
 * 예: 셋째 누름이 첫 거래(마감) 뒤에 멈추면 단계는 2지만 체인은 배정 중 → "settling".
 */
export function jaemoStage(step: number, chain?: ItoStatus | null): JaemoStage {
  if (step <= 0) return "collecting";
  if (step >= 3) return "listed";
  if (chain === "priority") return "priority";
  if (chain === "general") return "general";
  if (chain) return "settling";
  return step === 1 ? "priority" : "general";
}

/** 알림 띠에 띄울 이재모피자 알림(단계 번호만으로, 체인을 읽지 않는다) */
export function jaemoNotices(step: number, eligible: boolean): NoticeKind[] {
  if (step >= 4) return ["dividend"];
  const stage = jaemoStage(step);
  if (stage === "priority") return [eligible ? "priority" : "ito"];
  if (stage === "general") return ["general"];
  if (stage === "listed") return ["listed"];
  return [];
}
