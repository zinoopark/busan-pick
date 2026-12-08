// PRD 5.5 마켓: 목록, 가게 토큰·묶음 상품 화면, 매수·매도(수수료 0.3%, KRW).
import { expect, test } from "@playwright/test";

import {
  chainBalances,
  chainTokenBalance,
  demoTopUp,
  exchange,
  expectConfirmedOnChain,
  sharedMint,
  signup,
  trade,
  txSignatures,
  walletAddress,
} from "./helpers";

test("5.5 마켓 목록: 가게 토큰은 공모가 대비, 묶음 상품은 기준가 대비 오르내림 (S12)", async ({ page }) => {
  await signup(page);
  await page.goto("/invest?tab=market");
  const text = await page.locator("main").innerText();
  for (const s of ["본전돼지국밥", "초량밀면", "씨앗호떡 바스켓", "공모가 10,000원", "기준가 10,000원"]) expect(text, s).toContain(s);
  expect(text).toMatch(/▲\s*\+?\d/); // 한국 관례: 상승 ▲
});

test("5.5 값의 흐름: 거래 중인 가게는 풀 거래로 만든 캔들 차트, 마지막 종가 = 지금 값 (S16)", async ({ page }) => {
  await signup(page);
  await page.goto("/invest/market/bonjeon");
  const main = page.locator("main");
  await expect(page.getByRole("heading", { name: "값의 흐름" })).toBeVisible();
  await expect(page.getByRole("img", { name: "캔들 차트" }).locator("canvas").first()).toBeVisible();
  await expect(main).toContainText(/풀 거래 [\d,]+건으로 만든 캔들/);
  // 캔들 크기 고르기
  for (const label of ["1분", "15분", "1시간", "1일"]) await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible();
  // 마지막 캔들의 종가는 지금 값(반올림)과 같다
  const text = (await main.innerText()).replace(/\s+/g, " ");
  const now = Number(/지금 값 ([\d,]+)\s*원/.exec(text)![1].replaceAll(",", ""));
  const close = Number(/종가 ([\d,]+)/.exec(text)![1].replaceAll(",", ""));
  expect(close).toBe(now);
});

test("5.5 묶음 상품 화면: 묶인 가게 셋, DB증권 풀, 수수료 0.3% (S18)", async ({ page }) => {
  await signup(page);
  await page.goto("/invest/market/hotteok");
  const text = await page.locator("main").innerText();
  for (const s of ["승기씨앗호떡", "아저씨 씨앗호떡", "남포동 원조 찹쌀호떡 본점", "0.3%", "기준가 10,000원"]) expect(text, s).toContain(s);
});

test("5.5 매수와 매도: 예상 금액에 수수료 0.3% 포함, 체인 잔액이 그만큼 바뀜 (S16·S17·S19)", { tag: "@sol" }, async ({ page }) => {
  await signup(page);
  const addr = await walletAddress(page);
  await demoTopUp(page);
  await exchange(page, "USDC", 100); // 133,000원
  const mint = await sharedMint("bonjeon");

  await page.goto("/invest/market/bonjeon");
  const s16 = await page.locator("main").innerText();
  for (const s of ["지금 값", "가게 직접", "0.3%", "내 보유"]) expect(s16, s).toContain(s);

  const k0 = (await chainBalances(addr)).krw;
  const buy = await trade(page, "bonjeon", "buy", 3);
  await expect(page.getByText(/3개를 샀어요/)).toBeVisible();
  const sigBuy = await txSignatures(page);
  expect(buy.fee).toBeGreaterThanOrEqual(Math.floor(buy.est * 0.0029));
  expect(buy.fee).toBeLessThanOrEqual(Math.ceil(buy.est * 0.0031) + 1);
  expect(k0 - (await chainBalances(addr)).krw).toBe(buy.paid);
  expect(Math.abs(buy.paid - buy.est) / buy.est).toBeLessThan(0.02);
  expect(await chainTokenBalance(addr, mint)).toBe(3);

  const k1 = (await chainBalances(addr)).krw;
  const sell = await trade(page, "bonjeon", "sell", 1);
  await expect(page.getByText(/1개를 팔았어요/)).toBeVisible();
  const sigSell = await txSignatures(page);
  expect(sell.fee).toBeGreaterThan(0);
  expect((await chainBalances(addr)).krw - k1).toBe(sell.paid);
  expect(Math.abs(sell.paid - sell.est) / sell.est).toBeLessThan(0.02);
  expect(await chainTokenBalance(addr, mint)).toBe(2);

  await page.goto("/invest/market/bonjeon");
  await expect(page.getByText(/2개/).first()).toBeVisible();
  await expectConfirmedOnChain([...sigBuy, ...sigSell]);
});

test("5.5 가진 것보다 많이 팔 수 없다", async ({ page }) => {
  await signup(page);
  await page.goto("/invest/market/bonjeon/trade?side=sell");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("매도 수량").fill("1");
  await expect(sheet.getByRole("button", { name: "매도", exact: true })).toBeDisabled();
});
