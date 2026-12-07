// PRD 5.2 QR 결제: 카메라로 가게 QR(솔라나 페이)을 찍으면 가게를 알아보고 금액 화면으로.
// Pixel 7(크롬)에서만 돈다. 가짜 카메라 영상에 이재모피자 본점 결제 QR을 띄운다(tests/global-setup.ts).
import { expect, test } from "@playwright/test";

import { signup } from "./helpers";

test("5.2 카메라로 이재모피자 결제 QR을 찍으면 결제 금액 화면으로 (S06 → S07)", async ({ page }) => {
  await signup(page);
  await page.goto("/pay");
  await page.waitForURL(/\/pay\/amount/, { timeout: 20_000 });
  await expect(page.locator("main").getByText("이재모피자 본점", { exact: true })).toBeVisible();
  await expect(page.getByLabel("결제 금액")).toBeVisible();
});
