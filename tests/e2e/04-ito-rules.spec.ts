// PRD 5.4·7.2: 우선 청약 대상, 기간마다 한 번, 일반 청약의 비례 배정, 막아 둔 공고.
import { expect, test } from "@playwright/test";

import {
  advance,
  chainBalances,
  demoTopUp,
  exchange,
  expectConfirmedOnChain,
  likePlace,
  JAEMO_PLACE,
  signup,
  subscribe,
  txSignatures,
  walletAddress,
} from "./helpers";

test("7.2 ITO 제안 전에 좋아요를 누르지 않았으면 우선 청약은 못 하고 일반 청약만 한다 → 넘친 만큼 비례 배정", { tag: "@sol" }, async ({ page }) => {
  await signup(page);
  const addr = await walletAddress(page);
  await demoTopUp(page);
  await exchange(page, "USDC", 300); // 399,000원

  // 좋아요 없이 ITO 제안(첫째 누름)
  await advance(page, 1);
  await page.goto("/wallet");
  await expect(page.getByText("이재모피자 ITO가 열렸어요")).toBeVisible();
  await expect(page.getByText("이재모피자 우선 청약 대상이에요")).toHaveCount(0);
  await page.goto("/invest/ito/jaemo");
  await expect(page.getByText(/우선 청약은 ITO 제안 전에 좋아요를 누른 분만/)).toBeVisible();
  await expect(page.getByRole("link", { name: "우선 청약하기" })).toHaveCount(0);

  // 제안 뒤에 누른 좋아요는 우선 청약 대상을 만들지 않는다
  await likePlace(page, JAEMO_PLACE);
  await page.goto("/invest/ito/jaemo");
  await expect(page.getByText(/우선 청약은 ITO 제안 전에 좋아요를 누른 분만/)).toBeVisible();

  // 일반 청약 기간: 시연용 지갑이 남은 물량을 딱 채운 뒤 관광객이 10개 더 → 넘침
  await advance(page, 2);
  await subscribe(page, "jaemo", 10);
  await expect(page.getByText(/일반 청약 10개 · 100,000원을 맡겼어요/)).toBeVisible();
  expect((await chainBalances(addr)).krw).toBe(299_000);

  // 기간마다 한 번
  await page.goto("/invest/ito/jaemo");
  await expect(page.getByText(/이 기간에는 이미 청약했어요/)).toBeVisible();

  // 배정: 청약 72,030개에 남은 물량 72,020개 → floor(10 × 72,020 / 72,030) = 9개, 1개분 10,000원 환불
  await advance(page, 3);
  await page.goto("/invest/ito/jaemo/done");
  await expect(page.getByText("9개를 배정받았어요")).toBeVisible();
  await expect(page.getByText(/10,000원/).first()).toBeVisible();
  expect((await chainBalances(addr)).krw).toBe(309_000);
  await expectConfirmedOnChain(await txSignatures(page));
});

test("7.2 우선 청약을 한 사람도 일반 청약 기간에 한 번 더 할 수 있다", { tag: "@sol" }, async ({ page }) => {
  await signup(page);
  await demoTopUp(page);
  await exchange(page, "USDC", 300);
  await likePlace(page, JAEMO_PLACE);
  await advance(page, 1);
  await subscribe(page, "jaemo", 20);
  await page.goto("/invest/ito/jaemo");
  await expect(page.getByText(/이 기간에는 이미 청약했어요/)).toBeVisible();
  await advance(page, 2);
  await page.goto("/invest/ito/jaemo");
  await expect(page.getByRole("link", { name: "청약하기" })).toBeVisible();
  await subscribe(page, "jaemo", 5);
  await expect(page.getByText(/일반 청약 5개/)).toBeVisible();
});

test("5.4 미리 놓아 둔 ITO(해운대31cm해물칼국수)는 공고와 진행률만, 청약 버튼은 막힘", async ({ page }) => {
  await signup(page);
  await page.goto("/invest");
  await expect(page.getByText("해운대31cm해물칼국수").first()).toBeVisible();
  await page.goto("/invest/ito/kalguksu");
  await expect(page.getByText(/시연용으로 공고와 진행률만 보여 드려요/)).toBeVisible();
  await expect(page.getByText(/64(\.0)?%/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /청약하기/ })).toHaveCount(0);
  // 공고 항목(PRD 5.4): 날짜 없이 기간 순서, 발행 조건, 유동성 공급 방식
  const text = await page.locator("main").innerText();
  for (const s of ["우선 청약", "일반 청약", "배정·발행", "상장", "모집 예정액의 80% 이상", "가게 직접"]) expect(text, s).toContain(s);
  expect(text).not.toMatch(/\d{4}[.-]\d{1,2}[.-]\d{1,2}|\d{1,2}월 \d{1,2}일/); // 달력 날짜 없음
});
