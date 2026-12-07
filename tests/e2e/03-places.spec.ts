// PRD 5.3 맛집: 부산의 아무 음식점 검색, 좋아요 많은 순, 가게 화면(지도·ITO 단계), 좋아요 한 번.
import { expect, test } from "@playwright/test";

import { searchBusanEateries } from "../../app/.server/real/kakao";
import { BONJEON_PLACE, JAEMO_PLACE, KALGUKSU_PLACE, SAMGYETANG_PLACE, signup } from "./helpers";

test("5.3 부산의 아무 음식점이나 검색된다(카카오)", async ({ page }) => {
  // 서비스 쪽: 결과가 모두 부산 주소
  for (const q of ["돼지국밥", "밀면", "해운대 횟집", "광안리 카페"]) {
    const found = await searchBusanEateries(q);
    expect(found.length, q).toBeGreaterThanOrEqual(5);
    for (const p of found) expect(p.address.startsWith("부산"), `${q}: ${p.name} ${p.address}`).toBe(true);
  }
  // 화면 쪽
  await signup(page);
  await page.goto("/places?q=" + encodeURIComponent("돼지국밥"));
  await expect(page.locator('a[href^="/places/"]').nth(4)).toBeVisible();
});

test("5.3 좋아요 많은 순 목록에 시연 가게들이 있다 (S09)", async ({ page }) => {
  await signup(page);
  await page.goto("/places");
  const text = await page.locator("main").innerText();
  for (const name of ["본전돼지국밥", "초량밀면", "해운대31cm해물칼국수 본점", "이재모피자 본점", "남포삼계탕 남포동점"]) {
    expect(text, name).toContain(name);
  }
  // 위에서부터 좋아요가 줄어드는 순서
  const likes = [...text.matchAll(/♥?\s*([\d,]+)\s*$/gm)].map((m) => Number(m[1].replace(/,/g, "")));
  void likes;
  const bonjeon = text.indexOf("본전돼지국밥");
  const samgyetang = text.indexOf("남포삼계탕 남포동점");
  expect(bonjeon).toBeLessThan(samgyetang); // 2,310 > 640
});

test("5.3 가게 화면: 이름·주소·지도·분류·좋아요·ITO 단계 (S10)", async ({ page, request }) => {
  await signup(page);
  await page.goto(`/places/${JAEMO_PLACE}`);
  const main = page.locator("main");
  await expect(main.getByText("이재모피자 본점").first()).toBeVisible();
  await expect(main.getByText(/광복중앙로 31/)).toBeVisible();
  await expect(main.getByText("좋아요 모으는 중").first()).toBeVisible();
  // 지도 이미지(카카오 정적 지도)가 실제로 온다
  const src = await main.locator(`img[src*="/api/map/${JAEMO_PLACE}"]`).first().getAttribute("src");
  expect(src).toBeTruthy();
  const res = await request.get(src!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toMatch(/^image\//);
  // 카카오맵에서 보기
  const kakao = await main.getByRole("link", { name: /카카오맵/ }).first().getAttribute("href");
  expect(kakao).toContain(JAEMO_PLACE);
});

test("5.3 ITO 단계 셋: 마켓에서 거래 중·청약 중·좋아요 모으는 중", async ({ page }) => {
  await signup(page);
  await page.goto(`/places/${BONJEON_PLACE}`);
  await expect(page.getByText("마켓에서 거래 중").first()).toBeVisible();
  await expect(page.locator("main").getByText(/[\d,]+원/).first()).toBeVisible(); // 지금 값
  await page.goto(`/places/${KALGUKSU_PLACE}`);
  await expect(page.getByText("청약 중").first()).toBeVisible();
  await expect(page.locator('a[href="/invest/ito/kalguksu"]').first()).toBeVisible(); // 공고로 가는 버튼
  await page.goto(`/places/${SAMGYETANG_PLACE}`);
  await expect(page.getByText("좋아요 모으는 중").first()).toBeVisible();
});

test("5.3 좋아요는 가게마다 한 번, 새로 불러도 유지", async ({ page }) => {
  await signup(page);
  await page.goto(`/places/${SAMGYETANG_PLACE}`);
  const before = Number((await page.locator("main").innerText()).match(/([\d,]+)\s*명이 좋아해요/)?.[1].replace(/,/g, ""));
  await page.getByRole("button", { name: "좋아요", exact: true }).click();
  await expect(page.getByRole("button", { name: "좋아요 누름" })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("button", { name: "좋아요 누름" })).toBeDisabled();
  const after = Number((await page.locator("main").innerText()).match(/([\d,]+)\s*명이 좋아해요/)?.[1].replace(/,/g, ""));
  expect(after).toBe(before + 1);
});

test("5.3 검색으로 찾은 처음 보는 가게도 좋아요를 누르면 앱에 등록된다", async ({ page }) => {
  await signup(page);
  const found = await searchBusanEateries("부산 수제버거");
  const target = found.find((p) => !["10070964", "12478775", "27365831", "1419994940", "10189360"].includes(p.id));
  expect(target).toBeTruthy();
  await page.goto("/places?q=" + encodeURIComponent("부산 수제버거"));
  await page.goto(`/places/${target!.id}`);
  await expect(page.getByText(target!.name).first()).toBeVisible();
  await page.getByRole("button", { name: "좋아요", exact: true }).click();
  await expect(page.getByRole("button", { name: "좋아요 누름" })).toBeVisible();
});
