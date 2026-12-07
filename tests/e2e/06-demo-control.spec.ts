// PRD 5.8 시연 조작: 모든 화면의 시연 버튼, [처음으로], 참여자별 회차.
import { expect, test } from "@playwright/test";

import {
  advance,
  chainBalances,
  demoState,
  demoTopUp,
  JAEMO_PLACE,
  likePlace,
  resetDemo,
  signup,
  walletAddress,
} from "./helpers";

test("5.8 가입한 뒤의 모든 화면에 시연 버튼과 위쪽 띠", async ({ page }) => {
  await signup(page);
  for (const path of ["/wallet", "/wallet/receive", "/wallet/exchange", "/pay", "/places", `/places/${JAEMO_PLACE}`, "/invest", "/invest?tab=market", "/invest/market/bonjeon", "/me"]) {
    await page.goto(path);
    await expect(page.getByText("해커톤 시연용 가상 시나리오입니다"), path).toBeVisible();
    await expect(page.getByRole("button", { name: /시연 조작 열기/ }).first(), path).toBeVisible();
  }
  // 시트: 지금 단계, 해 볼 것, 다음에 일어날 일, 두 버튼
  await page.getByRole("button", { name: /시연 조작 열기/ }).first().click();
  const sheet = page.getByRole("dialog");
  for (const s of ["지금 단계", "좋아요 모으는 중", "다음 단계로 가면"]) await expect(sheet.getByText(s).first()).toBeVisible();
  await expect(sheet.getByRole("button", { name: "다음 단계로" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "처음으로" })).toBeVisible();
});

test("5.8 [처음으로]: 로그인·본인확인은 그대로, 지갑은 새로(잔액 0, 좋아요 없음), 이재모피자는 다시 '좋아요 모으는 중'", { tag: "@sol" }, async ({ page }) => {
  await signup(page);
  const oldAddr = await walletAddress(page);
  await demoTopUp(page);
  await likePlace(page, JAEMO_PLACE);
  await advance(page, 1);
  expect((await demoState(page)).step).toBe(1);

  await resetDemo(page);
  await expect(page).toHaveURL(/\/wallet/); // 본인확인으로 돌아가지 않는다
  const s = await demoState(page);
  expect(s.step).toBe(0);
  const newAddr = await walletAddress(page);
  expect(newAddr).not.toBe(oldAddr);
  expect(await chainBalances(newAddr)).toEqual({ usdc: 0, krw: 0 });
  await page.goto(`/places/${JAEMO_PLACE}`);
  await expect(page.getByText("좋아요 모으는 중").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "좋아요", exact: true })).toBeEnabled();
  // 옛 지갑의 잔액은 그대로 체인에 남아 있다(새 회차와 섞이지 않음)
  expect((await chainBalances(oldAddr)).usdc).toBe(500);
});

test("5.8 참여자마다 회차가 따로: 한 사람이 단계를 넘겨도 다른 사람은 그대로", { tag: "@sol" }, async ({ browser }, info) => {
  const device = info.project.use;
  const a = await browser.newContext({ ...device });
  const b = await browser.newContext({ ...device });
  const pa = await a.newPage();
  const pb = await b.newPage();
  await signup(pa);
  await signup(pb);
  const addrA = await walletAddress(pa);
  const addrB = await walletAddress(pb);
  expect(addrA).not.toBe(addrB);

  await advance(pa, 1);
  expect((await demoState(pa)).step).toBe(1);
  expect((await demoState(pb)).step).toBe(0);
  await pb.goto(`/places/${JAEMO_PLACE}`);
  await expect(pb.getByText("좋아요 모으는 중").first()).toBeVisible();
  await pa.goto(`/places/${JAEMO_PLACE}`);
  await expect(pa.getByText("청약 중").first()).toBeVisible();

  // B가 [처음으로]를 눌러도 A의 회차는 그대로
  await resetDemo(pb);
  expect((await demoState(pa)).step).toBe(1);
  await a.close();
  await b.close();
});
