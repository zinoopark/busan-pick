// 시연 계획(app/.server/real/plan.ts)과 AMM 식(amm.ts): 체인·DB 없이 밀리초로 확인한다.
import { expect, test } from "@playwright/test";

import { afterTrade, amountInForOut, amountOutForIn, quoteFor, tradeToReach } from "../../app/.server/real/amm";
import { DEMO_WALLET_COUNT, JAEMO } from "../../app/.server/real/config";
import {
  EXPECTED,
  jaemoNotices,
  jaemoStage,
  roleIndexes,
  STEP_TEXT,
  TOURIST_PRIORITY_QTY,
  WALLET_ROLES,
  type WalletRole,
} from "../../app/.server/real/plan";

test("우선 몫 18,000 = 시연용 지갑 우선 청약 17,980 + 관광객 20", () => {
  expect(TOURIST_PRIORITY_QTY).toBe(20);
  expect(EXPECTED.demoPriorityQty).toBe(17_980);
  expect(EXPECTED.priorityTotal).toBe(JAEMO.priorityQty);
  expect(EXPECTED.priorityPct).toBe(20);
});

test("지갑 역할은 시연용 지갑 10개 안에서, 계획한 수만큼, 우선·일반은 겹치지 않게", () => {
  expect(roleIndexes("priority")).toHaveLength(JAEMO.priorityPlan.length);
  expect(roleIndexes("boost")).toHaveLength(JAEMO.boostBuys.length);
  for (const role of Object.keys(WALLET_ROLES) as WalletRole[]) {
    for (const i of roleIndexes(role)) {
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(DEMO_WALLET_COUNT);
    }
  }
  expect(roleIndexes("priority").filter((i) => roleIndexes("general").includes(i))).toEqual([]);
});

test("한 달 뒤 값 약 13,000원·수익률 약 +30%, 관광객 배당 2,000원, 배당 총액 1,000만 원", () => {
  expect(EXPECTED.priceAfterBoost).toBeGreaterThan(12_950);
  expect(EXPECTED.priceAfterBoost).toBeLessThan(13_050);
  expect(EXPECTED.returnPct.toFixed(1)).toBe("30.0");
  expect(EXPECTED.touristAllocated).toBe(20);
  expect(EXPECTED.touristDividend).toBe(2_000);
  expect(EXPECTED.dividendTotal).toBe(10_000_000);
});

test("TS AMM 식 = 계약의 기준값(anchor/programs/busan_market/src/math.rs 1,229개 매수)", () => {
  expect(amountInForOut(1_229, 100_000_000, 10_000)).toBe(14_054_249);
  // 넣은 만큼 받는 쪽은 수수료 0.3%만큼 덜 받는다
  const out = amountOutForIn(1_000_000, 100_000_000, 10_000);
  expect(out).toBeLessThan(100);
  expect(out).toBeGreaterThanOrEqual(98);
});

test("견적의 수수료는 0.3% 안팎, 산 뒤 값은 오르고 판 뒤 값은 내린다", () => {
  const pool = { share: 10_000, krw: 100_000_000 };
  const buy = quoteFor("buy", 100, pool);
  expect(buy.fee / buy.krw).toBeGreaterThan(0.002);
  expect(buy.fee / buy.krw).toBeLessThan(0.004);
  expect(buy.priceAfter).toBeGreaterThan(buy.price);
  const sell = quoteFor("sell", 100, pool);
  expect(sell.priceAfter).toBeLessThan(sell.price);
  expect(afterTrade("buy", 100, pool)).toEqual({ share: 9_900, krw: 100_000_000 + buy.krw });
});

test("값 맞추기(tradeToReach): 목표 값에 가장 가까운 수량, 올릴 땐 사고 내릴 땐 판다", () => {
  const pool = { share: 10_000, krw: 100_000_000 };
  for (const target of [10_600, 10_800, 12_400]) {
    const t = tradeToReach(target, pool);
    expect(t.side).toBe("buy");
    expect(Math.abs(t.priceAfter - target)).toBeLessThan(5);
    // 한 개 더 사거나 덜 사면 더 멀어진다
    const at = (q: number) => {
      const r = afterTrade("buy", q, pool);
      return Math.abs(r.krw / r.share - target);
    };
    expect(at(t.qty)).toBeLessThanOrEqual(at(t.qty + 1));
    expect(at(t.qty)).toBeLessThanOrEqual(at(t.qty - 1));
  }
  const down = tradeToReach(9_000, pool);
  expect(down.side).toBe("sell");
  expect(Math.abs(down.priceAfter - 9_000)).toBeLessThan(5);
});

test("단계마다 이재모피자 보기: 단계 번호가 이야기를, 체인(알면)이 지금 할 수 있는 일을 정한다", () => {
  expect(jaemoStage(0)).toBe("collecting");
  expect(jaemoStage(0, "priority")).toBe("collecting"); // 미리 만든 공고는 제안 전에는 숨긴다
  expect(jaemoStage(1)).toBe("priority");
  expect(jaemoStage(1, "general")).toBe("general");
  expect(jaemoStage(2)).toBe("general");
  expect(jaemoStage(2, "settling")).toBe("settling"); // 셋째 누름이 첫 거래 뒤에 멈춤
  expect(jaemoStage(2, "listed")).toBe("settling"); // 상장은 됐지만 단계가 아직 안 넘어감
  expect(jaemoStage(3)).toBe("listed");
  expect(jaemoStage(4, "listed")).toBe("listed");
});

test("알림 띠: 첫 누름 뒤 우선 청약 대상이면 우선, 아니면 열림 → 일반 청약 → 상장 → 배당", () => {
  expect(jaemoNotices(0, true)).toEqual([]);
  expect(jaemoNotices(1, true)).toEqual(["priority"]);
  expect(jaemoNotices(1, false)).toEqual(["ito"]);
  expect(jaemoNotices(2, true)).toEqual(["general"]);
  expect(jaemoNotices(3, false)).toEqual(["listed"]);
  expect(jaemoNotices(4, false)).toEqual(["dividend"]);
});

test("화면 문구의 숫자는 설정에서 온다", () => {
  expect(STEP_TEXT[1].hint).toContain(`예: ${TOURIST_PRIORITY_QTY}개`);
  expect(STEP_TEXT[2].next).toContain("10,000원");
  expect(STEP_TEXT[4].next).toBeNull();
});
