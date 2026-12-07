// PRD 5.1 가입, 5.2 지갑(받기·환전·QR 결제). 시나리오 밖의 경로를 따로 확인한다.
import { expect, test } from "@playwright/test";

import {
  chainBalances,
  demoTopUp,
  exchange,
  expectConfirmedOnChain,
  openPayWithDemoQr,
  signup,
  txSignatures,
  walletAddress,
} from "./helpers";

test("5.1 본인확인은 건너뛸 수 없다", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Google로 계속하기/ }).click();
  await page.waitForURL(/\/verify/);
  await expect(page.getByText("시연용 로그인: 실제 구글 계정에 연결되지 않습니다")).toHaveCount(0); // 로그인 화면을 지났다
  for (const path of ["/wallet", "/places", "/invest", "/me", "/pay"]) {
    await page.goto(path);
    await expect(page, `${path}는 본인확인 전에 막힌다`).toHaveURL(/\/verify/);
  }
});

test("5.1 로그인하지 않으면 시작 화면으로", async ({ page }) => {
  await page.goto("/wallet");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: /Google로 계속하기/ })).toBeVisible();
});

test("5.2 받기: 지갑 주소와 그 QR, 복사 버튼 (S04)", async ({ page }) => {
  await signup(page);
  const addr = await walletAddress(page);
  await expect(page.locator("main svg").filter({ has: page.locator("title", { hasText: "내 지갑 주소 QR" }) })).toBeVisible();
  await expect(page.getByRole("button", { name: "복사" })).toBeVisible();
  expect(await chainBalances(addr)).toEqual({ usdc: 0, krw: 0 });
});

test("5.2 환전 양방향: 1 USDC = 1,330원, 수수료 없음 (S05)", { tag: "@sol" }, async ({ page }) => {
  await signup(page);
  const addr = await walletAddress(page);
  await demoTopUp(page);

  await exchange(page, "USDC", 100);
  await expect(page.getByText("133,000원을 받았어요")).toBeVisible();
  await expect(page.getByText("없음")).toBeVisible(); // 수수료
  const s1 = await txSignatures(page);
  expect(await chainBalances(addr)).toEqual({ usdc: 400, krw: 133_000 });

  await exchange(page, "KRW", 13_300);
  await expect(page.getByText(/10(\.00)? USDC를 받았어요/)).toBeVisible();
  const s2 = await txSignatures(page);
  expect(await chainBalances(addr)).toEqual({ usdc: 410, krw: 119_700 });
  await expectConfirmedOnChain([...s1, ...s2]);
});

test("5.2 결제: KRW가 모자라면 그 자리에서 모자란 만큼 환전 (S07)", { tag: "@sol" }, async ({ page }) => {
  await signup(page);
  const addr = await walletAddress(page);
  await demoTopUp(page); // KRW 0
  await openPayWithDemoQr(page);
  await page.getByLabel("결제 금액").fill("100000");
  await expect(page.getByText(/KRW가 100,000원 모자라요/)).toBeVisible();
  await page.getByRole("button", { name: /모자란 만큼 환전하기/ }).click();
  await expect(page.getByText(/KRW가 .* 모자라요/)).toHaveCount(0, { timeout: 45_000 });
  await page.getByRole("button", { name: /결제하기/ }).click();
  await page.waitForURL(/\/pay\/done/, { timeout: 60_000 });
  await expect(page.getByText("100,000원").first()).toBeVisible();
  const after = await chainBalances(addr);
  expect(after.usdc).toBeLessThan(500); // 모자란 만큼 USDC가 나갔다
  expect(after.krw).toBeGreaterThanOrEqual(0);
  await expectConfirmedOnChain(await txSignatures(page));
});

test("5.2 결제 뒤 '이 가게에 좋아요를 누르시겠습니까?' → 나중에 (S08)", { tag: "@sol" }, async ({ page }) => {
  await signup(page);
  await demoTopUp(page);
  await exchange(page, "USDC", 50);
  await openPayWithDemoQr(page);
  await page.getByLabel("결제 금액").fill("10000");
  await page.getByRole("button", { name: /결제하기/ }).click();
  await page.waitForURL(/\/pay\/done/, { timeout: 60_000 });
  await expect(page.getByText("이 가게에 좋아요를 누르시겠습니까?")).toBeVisible();
  await page.getByRole("button", { name: "나중에" }).click();
  await expect(page.getByText("이 가게에 좋아요를 누르시겠습니까?")).toHaveCount(0);
});
