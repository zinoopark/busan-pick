// 화면 테스트가 같이 쓰는 동작과 체인 확인.
// 화면 동작은 실제 사용자처럼 버튼을 누르고, 결과는 화면 글과 체인(devnet)으로 같이 확인한다.
import { expect, type Page } from "@playwright/test";
import { Connection, PublicKey } from "@solana/web3.js";

import { balances } from "../../app/.server/real/chain/tokens";
import { loadRegistry } from "../../app/.server/real/registry";

export const JAEMO_PLACE = "10070964"; // 카카오: 이재모피자 본점
export const BONJEON_PLACE = "12478775";
export const KALGUKSU_PLACE = "1419994940";
export const SAMGYETANG_PLACE = "10189360";

const TX_HREF = /^https:\/\/explorer\.solana\.com\/tx\/([1-9A-HJ-NP-Za-km-z]{64,90})\?cluster=devnet$/;

// ─── 화면 동작 ───────────────────────────────────────────────

/** S01 흉내 로그인 → S02 더미 본인확인 → S03 지갑 */
export async function signup(page: Page) {
  await page.goto("/");
  await expect(page.getByText("해커톤 시연용 가상 시나리오입니다")).toBeVisible();
  await page.getByRole("button", { name: /Google로 계속하기/ }).click();
  await page.waitForURL(/\/verify/);
  await page.getByRole("button", { name: /사진 올리기/ }).click();
  await page.getByRole("button", { name: "시작하기" }).click();
  await page.waitForURL(/\/wallet/);
}

/** S04에 보이는 내 지갑 주소 */
export async function walletAddress(page: Page): Promise<string> {
  await page.goto("/wallet/receive");
  const text = (await page.locator("p.font-mono").first().innerText()).trim();
  expect(text).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  return text;
}

/** S04 시연용 충전 500 USDC */
export async function demoTopUp(page: Page) {
  await page.goto("/wallet/receive");
  await page.getByRole("button", { name: /시연용 충전/ }).click();
  await expect(page.getByText(/500 USDC가 들어왔어요/)).toBeVisible();
}

/** S05 환전. from 쪽 금액을 입력칸에 넣는다 */
export async function exchange(page: Page, from: "USDC" | "KRW", amount: number) {
  await page.goto(from === "USDC" ? "/wallet/exchange" : "/wallet/exchange?from=KRW");
  await page.getByLabel("바꿀 금액").fill(String(amount));
  await page.getByRole("button", { name: "환전하기" }).click();
  await expect(page.getByText(/받았어요/).first()).toBeVisible();
}

/** S06 → S07: "시연용 QR로 결제"(카메라 대신) */
export async function openPayWithDemoQr(page: Page) {
  await page.goto("/pay");
  await page.getByRole("button", { name: /시연용 QR로 결제/ }).click();
  await page.waitForURL(/\/pay\/amount/);
  await expect(page.locator("main").getByText("이재모피자 본점", { exact: true })).toBeVisible();
}

/** S07 금액 넣고 결제 → S08 */
export async function payAmount(page: Page, krw: number) {
  await page.getByLabel("결제 금액").fill(String(krw));
  await page.getByRole("button", { name: /결제하기/ }).click();
  await page.waitForURL(/\/pay\/done/, { timeout: 60_000 });
  await expect(page.getByText("이 가게에 좋아요를 누르시겠습니까?")).toBeVisible();
}

/** 시연 상태를 서버에서 바로 읽는다 */
export async function demoState(page: Page): Promise<{ step: number; running: unknown; finished: boolean; title: string }> {
  return page.evaluate(async () => {
    const r = await fetch("/api/demo", { headers: { Accept: "application/json" }, cache: "no-store" });
    return r.json();
  });
}

/** S21에서 [다음 단계로]를 누르고 그 단계가 끝날 때까지 기다린다 */
export async function advance(page: Page, expectStep: number) {
  await page.goto("/wallet");
  await page.getByRole("button", { name: /시연 조작 열기/ }).first().click();
  await page.getByRole("button", { name: "다음 단계로" }).click();
  await expect
    .poll(async () => {
      const s = await demoState(page);
      return s.step >= expectStep && !s.running;
    }, { timeout: 180_000, intervals: [1000] })
    .toBe(true);
  await page.keyboard.press("Escape");
}

/** S21 [처음으로] (한 번 더 눌러야 돌아간다) */
export async function resetDemo(page: Page) {
  await page.goto("/wallet");
  await page.getByRole("button", { name: /시연 조작 열기/ }).first().click();
  await page.getByRole("button", { name: "처음으로" }).click();
  await page.getByRole("button", { name: "한 번 더 누르면 처음으로 돌아가요" }).click();
  await expect(page.getByText(/처음으로 돌아왔어요/)).toBeVisible();
}

/** 가게 화면(S10)에서 좋아요 */
export async function likePlace(page: Page, placeId: string) {
  await page.goto(`/places/${placeId}`);
  await clickLike(page);
}

/** 좋아요를 누르고 서버가 저장할 때까지 기다린다(버튼은 응답 전에 먼저 바뀐다) */
export async function clickLike(page: Page) {
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && /\/places\//.test(r.url()) && r.ok());
  await page.getByRole("button", { name: "좋아요", exact: true }).click();
  await saved;
  await expect(page.getByRole("button", { name: "좋아요 누름" })).toBeVisible();
}

/** S14 청약 */
export async function subscribe(page: Page, itoId: string, qty: number) {
  await page.goto(`/invest/ito/${itoId}/subscribe`);
  await page.getByLabel("청약 수량").fill(String(qty));
  await page.getByRole("button", { name: /맡기고 청약하기/ }).click();
  await page.waitForURL(/\/done/, { timeout: 60_000 });
  await expect(page.getByText("청약을 마쳤어요")).toBeVisible();
}

/** S17 매수·매도. 예상 금액과 수수료를 읽어 돌려준다 */
export async function trade(page: Page, marketId: string, side: "buy" | "sell", qty: number) {
  await page.goto(`/invest/market/${marketId}/trade?side=${side}`);
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(side === "buy" ? "매수 수량" : "매도 수량").fill(String(qty));
  // 견적이 계산될 때까지(값이 "—"에서 숫자로)
  await expect.poll(async () => /수수료\(0\.3%\) 포함\s*[\d,]+원/.test(await sheet.innerText()), { timeout: 30_000 }).toBe(true);
  const sheetText = await sheet.innerText();
  const est = Number(/(?:예상 금액|받을 금액)\s*약?\s*([\d,]+)원/.exec(sheetText)?.[1].replace(/,/g, ""));
  const fee = Number(/수수료\(0\.3%\) 포함\s*([\d,]+)원/.exec(sheetText)?.[1].replace(/,/g, ""));
  await sheet.getByRole("button", { name: side === "buy" ? "매수" : "매도", exact: true }).click();
  await page.waitForURL(/\/done/, { timeout: 60_000 });
  // 거래 완료 화면의 금액은 체인에 기록된 실제 금액(같은 풀을 다른 사람이 같이 쓰면 견적과 조금 다를 수 있다)
  await expect(page.locator("main")).toContainText(/(낸 금액|받은 금액)\s*[\d,]+원/);
  const doneText = await page.locator("main").innerText();
  const paid = Number(/(?:낸 금액|받은 금액)\s*([\d,]+)원/.exec(doneText)?.[1].replace(/,/g, ""));
  return { est, fee, paid };
}

/** 지금 화면의 "검증 기록 보기" 링크에서 거래 서명을 모은다 */
export async function txSignatures(page: Page): Promise<string[]> {
  const hrefs = await page.locator('a[href*="explorer.solana.com/tx/"]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  return hrefs.map((h) => {
    const m = TX_HREF.exec(h);
    expect(m, `탐색기 링크 형식: ${h}`).not.toBeNull();
    return m![1];
  });
}

export function parseKrw(text: string): number {
  return Number(text.replace(/[^\d]/g, ""));
}

// ─── 체인 확인 ───────────────────────────────────────────────

let conn: Connection | null = null;
function rpc() {
  conn ??= new Connection(process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com", "confirmed");
  return conn;
}

/** 서명이 모두 devnet에서 성공으로 확정됐는지 */
export async function expectConfirmedOnChain(signatures: string[]) {
  const uniq = [...new Set(signatures)];
  expect(uniq.length).toBeGreaterThan(0);
  for (let i = 0; i < uniq.length; i += 200) {
    const { value } = await rpc().getSignatureStatuses(uniq.slice(i, i + 200), { searchTransactionHistory: true });
    value.forEach((st, k) => {
      const sig = uniq[i + k];
      expect(st, `거래 없음: ${sig}`).not.toBeNull();
      expect(st!.err, `거래 실패: ${sig}`).toBeNull();
      expect(["confirmed", "finalized"]).toContain(st!.confirmationStatus);
    });
  }
}

/** 거래가 끝난 뒤 owner가 가진 토큰들(체인의 거래 기록 postTokenBalances) */
export async function ownerTokensAfterTx(signature: string, owner: string): Promise<{ mint: string; amount: number }[]> {
  const tx = await rpc().getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  return (tx?.meta?.postTokenBalances ?? [])
    .filter((b) => b.owner === owner)
    .map((b) => ({ mint: b.mint, amount: Number(b.uiTokenAmount.amount) }));
}

/** 지갑의 USDC(소수)·KRW(원) 잔액을 체인에서 읽는다 */
export async function chainBalances(address: string): Promise<{ usdc: number; krw: number }> {
  const reg = await loadRegistry();
  const [usdc, krw] = await balances(new PublicKey(address), [new PublicKey(reg.usdcMint), new PublicKey(reg.krwMint)]);
  return { usdc: Number(usdc) / 1e6, krw: Number(krw) };
}

/** 지갑의 어떤 토큰 잔액 */
export async function chainTokenBalance(address: string, mint: string): Promise<number> {
  const [b] = await balances(new PublicKey(address), [new PublicKey(mint)]);
  return Number(b);
}

export async function sharedMint(key: "bonjeon" | "choryang" | "hotteok" | "kalguksu"): Promise<string> {
  const reg = await loadRegistry();
  const m = reg.shared[key];
  if (!m) throw new Error(`registry에 ${key}가 없습니다`);
  return m.mint;
}
