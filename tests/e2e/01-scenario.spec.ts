// PRD 11장 시연 시나리오 1~11단계를 한 참가자로 처음부터 끝까지.
// 단계마다 화면 글과 체인(devnet) 잔액을 같이 확인하고, 끝에 모든 "검증 기록 보기" 거래가 확정됐는지 본다(PRD 5.7).
import { expect, test } from "@playwright/test";

import { JAEMO } from "../../app/.server/real/config";
import { EXPECTED, TOURIST_PRIORITY_QTY as Q } from "../../app/.server/real/plan";

import {
  advance,
  chainBalances,
  chainTokenBalance,
  demoState,
  demoTopUp,
  exchange,
  expectConfirmedOnChain,
  JAEMO_PLACE,
  ownerTokensAfterTx,
  openPayWithDemoQr,
  payAmount,
  subscribe,
  trade,
  txSignatures,
  walletAddress,
  signup,
} from "./helpers";


const n = (x: number) => x.toLocaleString("ko-KR");
test("PRD 11장: 시연 시나리오 1~11단계", { tag: "@sol" }, async ({ page }, info) => {
  const sigs: string[] = [];
  let addr = "";
  let jaemoMint = "";

  await test.step("1. 구글 로그인, 더미 본인확인, 지갑 생성 (S01·S02·S03)", async () => {
    await signup(page);
    await expect(page.getByText("지갑을 만들었어요", { exact: true })).toBeVisible();
    addr = await walletAddress(page);
    expect(await chainBalances(addr)).toEqual({ usdc: 0, krw: 0 });
  });

  await test.step("2. 시연용 충전 500 USDC, 300 USDC를 KRW로 (S04·S05)", async () => {
    await demoTopUp(page);
    sigs.push(...(await txSignatures(page)));
    expect((await chainBalances(addr)).usdc).toBe(500);
    await exchange(page, "USDC", 300);
    sigs.push(...(await txSignatures(page)));
    expect(await chainBalances(addr)).toEqual({ usdc: 200, krw: 399_000 }); // 1 USDC = 1,330원, 수수료 없음
  });

  await test.step("3. 맛집에서 이재모피자 검색: 좋아요 모으는 중 (S09·S10)", async () => {
    await page.goto("/places?q=" + encodeURIComponent("이재모피자"));
    await expect(page.getByText("이재모피자 본점").first()).toBeVisible();
    await page.goto(`/places/${JAEMO_PLACE}`);
    await expect(page.getByText("좋아요 모으는 중").first()).toBeVisible();
  });

  await test.step("4. 이재모피자 QR 결제 30,000원 → 좋아요 (S06·S07·S08)", async () => {
    if (info.project.name === "pixel") {
      // 크롬의 가짜 카메라가 이재모피자 결제 QR을 비춘다: 진짜 스캔 경로
      await page.goto("/pay");
      await page.waitForURL(/\/pay\/amount/, { timeout: 20_000 });
      await expect(page.locator("main").getByText("이재모피자 본점", { exact: true })).toBeVisible();
    } else {
      await openPayWithDemoQr(page);
    }
    await payAmount(page, 30_000);
    sigs.push(...(await txSignatures(page)));
    expect((await chainBalances(addr)).krw).toBe(369_000);
    await page.getByRole("button", { name: "좋아요", exact: true }).click();
    await expect(page.getByRole("heading", { name: "좋아요를 눌렀어요" })).toBeVisible();
  });

  await test.step("5. [다음 단계로] 첫째: ITO 열림, 우선 배정 알림 (S03·S11·S13)", async () => {
    await advance(page, 1);
    await page.goto("/wallet");
    await expect(page.getByText("이재모피자 우선 청약 대상이에요")).toBeVisible();
    await page.goto("/invest/ito/jaemo");
    await expect(page.getByText("나는 우선 청약 대상이에요")).toBeVisible();
    await expect(page.getByText(new RegExp(`우선 청약 ${n(EXPECTED.demoPriorityQty)} / ${n(JAEMO.priorityQty)}`))).toBeVisible(); // 시연용 지갑이 먼저 우선 청약
  });

  await test.step(`6. 우선 청약 ${Q}개 = ${n(Q * JAEMO.price)}원을 계약에 맡김 (S14·S15)`, async () => {
    await subscribe(page, "jaemo", Q);
    await expect(page.getByText(new RegExp(`우선 청약 ${Q}개 · ${n(Q * JAEMO.price)}원을 맡겼어요`))).toBeVisible();
    sigs.push(...(await txSignatures(page)));
    expect((await chainBalances(addr)).krw).toBe(169_000);
  });

  await test.step("7. [다음 단계로] 둘째: 일반 청약, 남은 물량을 딱 맞게 (S13)", async () => {
    await advance(page, 2);
    await page.goto("/invest/ito/jaemo");
    await expect(page.getByText(/청약 90,000 \/ 90,000/)).toBeVisible();
  });

  await test.step(`8. [다음 단계로] 셋째: 배정, STO, 상장 ${n(JAEMO.price)}원 (S15·S12·S16)`, async () => {
    await advance(page, 3);
    expect((await demoState(page)).step).toBe(3);
    await page.goto("/invest/ito/jaemo/done");
    await expect(page.getByText(`${EXPECTED.touristAllocated}개를 배정받았어요`)).toBeVisible();
    const allocationSigs = await txSignatures(page);
    sigs.push(...allocationSigs);
    // 체인: 배정 거래 뒤 관광객 지갑에 이재모피자 토큰 20개(STO로 계약이 발행)
    const held = (await Promise.all(allocationSigs.map((sig) => ownerTokensAfterTx(sig, addr)))).flat().find((t) => t.amount === EXPECTED.touristAllocated);
    expect(held, `배정 거래에서 관광객 토큰 ${EXPECTED.touristAllocated}개`).toBeTruthy();
    jaemoMint = held!.mint;
    expect(await chainTokenBalance(addr, jaemoMint)).toBe(EXPECTED.touristAllocated);
    await page.goto("/invest/market/jaemo");
    await expect(page.getByText("DB증권(가게가 물량 대여)")).toBeVisible();
    const text = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    expect(text).toMatch(new RegExp(`지금 값 ${n(JAEMO.price)}원`));
    expect(text).toMatch(new RegExp(`내 보유 ${EXPECTED.touristAllocated}개`));
  });

  await test.step("9. 떠날 때: 씨앗호떡 바스켓 2개 사고, 남은 KRW 일부를 USDC로 (S18·S17·S19·S05)", async () => {
    const before = (await chainBalances(addr)).krw;
    const q = await trade(page, "hotteok", "buy", 2);
    await expect(page.getByText("씨앗호떡 바스켓 2개를 샀어요")).toBeVisible();
    sigs.push(...(await txSignatures(page)));
    expect(q.fee).toBeGreaterThan(0);
    expect(before - (await chainBalances(addr)).krw).toBe(q.paid); // 화면의 낸 금액 = 체인에서 나간 KRW
    expect(Math.abs(q.paid - q.est) / q.est).toBeLessThan(0.02); // 견적과 2% 안(슬리피지 한도)
    await exchange(page, "KRW", 50_000);
    sigs.push(...(await txSignatures(page)));
  });

  await test.step(`10. [다음 단계로] 넷째: 한 달 뒤, 값 약 ${n(Math.round(EXPECTED.priceAfterBoost / 100) * 100)}원, 배당 ${n(EXPECTED.touristDividend)}원`, async () => {
    const before = (await chainBalances(addr)).krw;
    await advance(page, 4);
    expect((await chainBalances(addr)).krw - before).toBe(EXPECTED.touristDividend); // 배정 수량 × 1개당 배당
    const s = await demoState(page);
    expect(s.finished).toBe(true);
    // 넷째 뒤에는 [다음 단계로]가 없다(PRD 5.8)
    await page.goto("/wallet");
    await page.getByRole("button", { name: /시연 조작 열기/ }).first().click();
    await expect(page.getByText("시연이 끝났어요")).toBeVisible();
    await expect(page.getByRole("button", { name: "다음 단계로" })).toHaveCount(0);
    await page.keyboard.press("Escape");
  });

  await test.step(`11. 내 자산: 이재모피자 ${EXPECTED.touristAllocated}개, 지금 값, 바스켓, 받은 배당 (S20)`, async () => {
    await page.goto("/me");
    const main = page.locator("main");
    // 숫자가 굴러가는 효과가 끝날 때까지 기다리며 확인한다
    const won = (x: number) => `${n(x)}원`.replace(/[+.]/g, "\\$&");
    for (const re of [new RegExp(`${EXPECTED.touristAllocated}개`), /씨앗호떡 바스켓/, /첫 달 배당/, new RegExp(`\\+${won(EXPECTED.touristDividend)}`)]) {
      await expect(main).toContainText(re);
    }
    // 값과 수익률: 매수가 여러 거래로 나뉘어 순서가 바뀌면 끝자리가 조금 다를 수 있어 숫자로 본다
    await expect(main).toContainText(/지금 값\s*[\d,]+원/);
    const text = (await main.textContent()) ?? "";
    const price = Number(/지금 값\s*([\d,]+)원/.exec(text)![1].replaceAll(",", ""));
    expect(Math.abs(price - EXPECTED.priceAfterBoost)).toBeLessThan(EXPECTED.priceAfterBoost * 0.002);
    const ret = Number(/\+(\d+\.\d)%/.exec(text)![1]);
    expect(Math.abs(ret - EXPECTED.returnPct)).toBeLessThan(0.3);
    sigs.push(...(await txSignatures(page)));
    expect(await chainTokenBalance(addr, jaemoMint)).toBe(EXPECTED.touristAllocated);
  });

  await test.step("값의 흐름: 이재모피자 캔들은 상장 10,000원에서 한 달 뒤 매수로 오른 값까지(체인 기록 그대로)", async () => {
    await page.goto("/invest/market/jaemo");
    const main = page.locator("main");
    await expect(page.getByRole("img", { name: "캔들 차트" }).locator("canvas").first()).toBeVisible();
    await expect(main).toContainText(/풀 거래 [\d,]+건으로 만든 캔들/);
    const text = (await main.innerText()).replace(/\s+/g, " ");
    const now = Number(/지금 값 ([\d,]+)\s*원/.exec(text)![1].replaceAll(",", ""));
    const close = Number(/종가 ([\d,]+)/.exec(text)![1].replaceAll(",", ""));
    expect(close).toBe(now);
    expect(Math.abs(close - EXPECTED.priceAfterBoost)).toBeLessThan(EXPECTED.priceAfterBoost * 0.002);
    // 보고서(playwright-report)에서 차트 모양을 눈으로 볼 수 있게 붙인다
    const chart = page.locator("section", { has: page.getByRole("heading", { name: "값의 흐름" }) });
    await info.attach("이재모피자 값의 흐름", { body: await chart.screenshot({ animations: "disabled" }), contentType: "image/png" });
  });

  await test.step("PRD 5.7: 화면에 나온 모든 검증 기록이 devnet에서 확정", async () => {
    // 충전, 환전, 결제, 청약, 배정, 마켓 거래, 배당이 모두 들어 있다
    expect(new Set(sigs).size).toBeGreaterThanOrEqual(7);
    await expectConfirmedOnChain(sigs);
  });

});
