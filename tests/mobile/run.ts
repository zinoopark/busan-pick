// 모바일 에뮬레이션으로 시나리오 S01→S20을 끝까지 돌린다(Playwright).
//   node --env-file=.env.local --import tsx tests/mobile/run.ts [iphone|pixel|all]
// - iPhone 15(WebKit, 사파리 엔진): 카메라 대신 "시연용 QR로 결제"
// - Pixel 7(Chromium): 가짜 카메라 영상에 이재모피자 결제 QR을 띄워 진짜 스캔 경로를 시험
// 화면마다 캡처하고, 가로 넘침·콘솔 오류·실패한 요청을 모은다.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, devices, webkit, type Browser, type Page } from "playwright";
import QRCode from "qrcode";

const BASE = process.env.BASE_URL ?? "https://busanpick.vercel.app";
const OUT = process.env.OUT_DIR ?? "/tmp/busanpick-mobile";

type Finding = { device: string; step: string; kind: string; detail: string };
const findings: Finding[] = [];

/** QR을 YUV4MPEG2(가짜 카메라 파일)로 그린다 */
function writeQrY4m(text: string, path: string) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const W = 640;
  const H = 480;
  const quiet = 4;
  const scale = Math.floor((Math.min(W, H) * 0.85) / (n + quiet * 2));
  const size = (n + quiet * 2) * scale;
  const ox = Math.floor((W - size) / 2);
  const oy = Math.floor((H - size) / 2);
  const Y = Buffer.alloc(W * H, 200);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mx = Math.floor(x / scale) - quiet;
      const my = Math.floor(y / scale) - quiet;
      const dark = mx >= 0 && my >= 0 && mx < n && my < n && qr.modules.data[my * n + mx] === 1;
      Y[(oy + y) * W + (ox + x)] = dark ? 16 : 235;
    }
  }
  const U = Buffer.alloc((W / 2) * (H / 2), 128);
  const V = Buffer.alloc((W / 2) * (H / 2), 128);
  const frame = Buffer.concat([Buffer.from("FRAME\n"), Y, U, V]);
  const header = Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`);
  writeFileSync(path, Buffer.concat([header, ...Array.from({ length: 10 }, () => frame)]));
}

async function demoPayPayload(): Promise<string> {
  const { createRealService } = await import("../../app/.server/real/service");
  return (await createRealService().demoPayTarget()).qrPayload;
}

class Run {
  i = 0;
  constructor(public device: string, public page: Page, public dir: string) {}

  async shot(name: string, fullPage = false) {
    this.i += 1;
    const file = join(this.dir, `${String(this.i).padStart(2, "0")}-${name}.png`);
    await this.page.screenshot({ path: file, fullPage });
    await this.audit(name);
    return file;
  }

  async audit(step: string) {
    const r = await this.page.evaluate(() => {
      const vw = window.innerWidth;
      const overflowX = document.documentElement.scrollWidth > vw + 1;
      const clipped = [...document.querySelectorAll("button, a, p, h1, h2, h3, span, input")]
        .filter((el) => {
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.height === 0) return false;
          const style = getComputedStyle(el);
          if (style.visibility === "hidden" || style.display === "none") return false;
          // 가로로 스크롤하도록 만든 줄 안의 것은 뺀다
          let p: Element | null = el.parentElement;
          while (p) {
            const ps = getComputedStyle(p);
            if (ps.overflowX === "auto" || ps.overflowX === "scroll" || ps.overflowX === "hidden") return false;
            p = p.parentElement;
          }
          return b.right > vw + 1 || b.left < -1;
        })
        .slice(0, 4)
        .map((el) => `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 24)}" right=${Math.round(el.getBoundingClientRect().right)}`);
      return { overflowX, clipped, vw, sw: document.documentElement.scrollWidth };
    });
    if (r.overflowX) findings.push({ device: this.device, step, kind: "가로 넘침", detail: `scrollWidth ${r.sw} > ${r.vw}` });
    for (const c of r.clipped) findings.push({ device: this.device, step, kind: "화면 밖 요소", detail: c });
  }

  async step(name: string, fn: () => Promise<void>) {
    const t = Date.now();
    try {
      await fn();
      console.log(`  ✓ ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
    } catch (e) {
      const msg = (e as Error).message.split("\n")[0].slice(0, 200);
      console.log(`  ✗ ${name}: ${msg}`);
      findings.push({ device: this.device, step: name, kind: "실패", detail: msg });
      await this.shot(`FAIL-${name.replace(/[^\w가-힣]+/g, "_")}`).catch(() => {});
      throw e;
    }
  }

  /** 시연 시트에서 [다음 단계로]를 누르고, 도는 동안 한 번 찍고, 끝날 때까지 기다린다 */
  async advance(label: string, expectStep: number) {
    const p = this.page;
    await p.getByRole("button", { name: /시연 조작 열기/ }).first().click();
    await p.getByRole("button", { name: "다음 단계로" }).click();
    await p.waitForTimeout(2500);
    await this.shot(`${label}-진행중`);
    const deadline = Date.now() + 150_000;
    while (Date.now() < deadline) {
      const s = await p.evaluate(async () => {
        const r = await fetch("/api/demo", { headers: { Accept: "application/json" }, cache: "no-store" });
        return (await r.json()) as { step: number; running: unknown };
      });
      if (s.step >= expectStep && !s.running) break;
      await p.waitForTimeout(1000);
    }
    await p.waitForTimeout(1500);
    await this.shot(`${label}-끝`);
    await p.keyboard.press("Escape").catch(() => {});
  }
}

async function scenario(browser: Browser, device: "iphone" | "pixel") {
  const desc = device === "iphone" ? devices["iPhone 15"] : devices["Pixel 7"];
  const context = await browser.newContext({
    ...desc,
    locale: "ko-KR",
    ...(device === "pixel" ? { permissions: ["camera"] } : {}),
  });
  const page = await context.newPage();
  const dir = join(OUT, device);
  mkdirSync(dir, { recursive: true });
  const run = new Run(device, page, dir);

  page.on("console", (m) => {
    if (m.type() === "error") findings.push({ device, step: page.url().replace(BASE, ""), kind: "콘솔 오류", detail: m.text().slice(0, 200) });
  });
  page.on("pageerror", (e) => findings.push({ device, step: page.url().replace(BASE, ""), kind: "페이지 오류", detail: e.message.slice(0, 200) }));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().startsWith(BASE)) findings.push({ device, step: page.url().replace(BASE, ""), kind: `HTTP ${r.status()}`, detail: r.url().replace(BASE, "") });
  });

  console.log(`\n■ ${device} (${desc.viewport.width}×${desc.viewport.height})`);
  const t0 = Date.now();

  await run.step("S01 시작", async () => {
    await page.goto(BASE + "/");
    await run.shot("S01-시작");
    await page.getByRole("button", { name: /Google로 계속하기/ }).click();
    await page.waitForURL(/\/verify/);
  });
  await run.step("S02 본인확인", async () => {
    await run.shot("S02-본인확인");
    await page.getByRole("button", { name: /사진 올리기/ }).click();
    await page.waitForTimeout(800);
    await run.shot("S02-확인완료");
    await page.getByRole("button", { name: "시작하기" }).click();
    await page.waitForURL(/\/wallet/);
    await page.waitForTimeout(1000);
    await run.shot("S03-지갑홈");
  });
  await run.step("S04 시연용 충전", async () => {
    await page.goto(BASE + "/wallet/receive");
    await run.shot("S04-받기");
    await page.getByRole("button", { name: /시연용 충전/ }).click();
    await page.getByText(/500 USDC가 들어왔어요/).waitFor({ timeout: 30_000 });
    await run.shot("S04-충전완료");
  });
  await run.step("S05 환전", async () => {
    await page.goto(BASE + "/wallet/exchange");
    for (let k = 0; k < 3; k++) await page.getByRole("button", { name: "+100" }).click();
    await run.shot("S05-환전입력");
    await page.getByRole("button", { name: "환전하기" }).click();
    await page.getByText(/원을 받았어요/).waitFor({ timeout: 30_000 });
    await run.shot("S05-환전완료");
  });
  await run.step("S06 QR 결제", async () => {
    await page.goto(BASE + "/pay");
    await page.waitForTimeout(device === "pixel" ? 6000 : 1500);
    await run.shot("S06-QR찍기");
    if (!/\/pay\/amount/.test(page.url())) {
      if (device === "pixel") findings.push({ device, step: "S06", kind: "카메라 스캔", detail: "가짜 카메라의 QR을 6초 안에 읽지 못해 시연용 버튼으로 진행" });
      await page.getByRole("button", { name: /시연용 QR로 결제/ }).click();
    } else if (device === "pixel") {
      console.log("    📷 가짜 카메라의 QR을 읽어 결제 화면으로 넘어감");
    }
    await page.waitForURL(/\/pay\/amount/);
  });
  await run.step("S07 결제", async () => {
    for (let k = 0; k < 3; k++) await page.getByRole("button", { name: "+1만" }).click();
    await run.shot("S07-금액");
    await page.getByRole("button", { name: "결제하기" }).click();
    await page.waitForURL(/\/pay\/done/, { timeout: 40_000 });
    await page.waitForTimeout(1200);
    await run.shot("S08-결제완료-좋아요묻기");
    await page.getByRole("button", { name: "좋아요" }).click();
    await page.waitForTimeout(1500);
    await run.shot("S08-좋아요누름");
    await page.getByRole("button", { name: "확인" }).click();
  });
  await run.step("S09 맛집 검색", async () => {
    await page.goto(BASE + "/places?q=" + encodeURIComponent("이재모피자"));
    await page.waitForTimeout(1500);
    await run.shot("S09-검색");
    await page.goto(BASE + "/places");
    await page.waitForTimeout(1500);
    await run.shot("S09-좋아요순", true);
  });
  await run.step("S10 가게", async () => {
    await page.goto(BASE + "/places/10070964");
    await page.waitForTimeout(2500);
    await run.shot("S10-가게", true);
  });
  await run.step("S21 첫째 누름", async () => {
    await page.goto(BASE + "/wallet");
    await page.getByRole("button", { name: /시연 조작 열기/ }).first().click();
    await page.waitForTimeout(800);
    await run.shot("S21-시연시트");
    await page.keyboard.press("Escape");
    await run.advance("S21-첫째", 1);
    await page.goto(BASE + "/wallet");
    await page.waitForTimeout(1200);
    await run.shot("S03-우선배정알림");
  });
  await run.step("S13 공고와 S14 청약", async () => {
    await page.goto(BASE + "/invest");
    await page.waitForTimeout(1500);
    await run.shot("S11-ITO목록");
    await page.goto(BASE + "/invest/ito/jaemo");
    await page.waitForTimeout(1500);
    await run.shot("S13-공고", true);
    await page.getByRole("link", { name: "우선 청약하기" }).click();
    await page.waitForURL(/subscribe/);
    await page.getByRole("button", { name: "20개" }).click();
    await run.shot("S14-청약하기");
    await page.getByRole("button", { name: /맡기고 청약하기/ }).click();
    await page.waitForURL(/\/done/, { timeout: 40_000 });
    await page.waitForTimeout(1000);
    await run.shot("S15-청약완료");
  });
  await run.step("S21 둘째·셋째 누름", async () => {
    await run.advance("S21-둘째", 2);
    await run.advance("S21-셋째", 3);
    await page.goto(BASE + "/invest/ito/jaemo/done");
    await page.waitForTimeout(1500);
    await run.shot("S15-배정결과", true);
  });
  await run.step("S12·S16 마켓", async () => {
    await page.goto(BASE + "/invest?tab=market");
    await page.waitForTimeout(1500);
    await run.shot("S12-마켓목록", true);
    await page.goto(BASE + "/invest/market/jaemo");
    await page.waitForTimeout(1500);
    await run.shot("S16-이재모피자", true);
  });
  await run.step("S18·S17·S19 바스켓 재투자", async () => {
    await page.goto(BASE + "/invest/market/hotteok");
    await page.waitForTimeout(1500);
    await run.shot("S18-바스켓", true);
    await page.goto(BASE + "/invest/market/hotteok/trade?side=buy");
    await page.waitForTimeout(1200);
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "1개" }).click();
    await sheet.getByRole("button", { name: "하나 더하기" }).click();
    await page.waitForTimeout(1200);
    await run.shot("S17-매수");
    await sheet.getByRole("button", { name: "매수", exact: true }).click();
    await page.waitForURL(/\/done/, { timeout: 40_000 });
    await page.waitForTimeout(1000);
    await run.shot("S19-거래완료");
  });
  await run.step("S05 남은 KRW를 USDC로", async () => {
    await page.goto(BASE + "/wallet/exchange?from=KRW");
    await page.getByRole("button", { name: "절반" }).click();
    await page.getByRole("button", { name: "환전하기" }).click();
    await page.getByText(/USDC를 받았어요|받았어요/).waitFor({ timeout: 30_000 });
    await run.shot("S05-USDC로");
  });
  await run.step("S21 넷째 누름과 S20", async () => {
    await run.advance("S21-넷째", 4);
    await page.goto(BASE + "/me");
    await page.waitForTimeout(2000);
    await run.shot("S20-내자산", true);
    const text = await page.locator("main").innerText();
    const ok20 = /20개/.test(text);
    const okPrice = /13,0\d\d원/.test(text);
    const okDiv = /\+2,000원/.test(text);
    if (!(ok20 && okPrice && okDiv)) findings.push({ device, step: "S20", kind: "숫자", detail: `20개:${ok20} 13,0xx원:${okPrice} 배당 2,000:${okDiv}` });
    else console.log("    🎯 S20: 20개, 13,0xx원, 배당 +2,000원 확인");
  });

  console.log(`  총 ${Math.round((Date.now() - t0) / 1000)}초`);
  await context.close();
}

async function main() {
  const which = process.argv[2] ?? "all";
  mkdirSync(OUT, { recursive: true });
  if (which === "all" || which === "iphone") {
    const b = await webkit.launch();
    await scenario(b, "iphone").catch(() => {});
    await b.close();
  }
  if (which === "all" || which === "pixel") {
    const y4m = join(OUT, "pay-qr.y4m");
    writeQrY4m(await demoPayPayload(), y4m);
    const b = await chromium.launch({
      args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${y4m}`],
    });
    await scenario(b, "pixel").catch(() => {});
    await b.close();
  }
  writeFileSync(join(OUT, "findings.json"), JSON.stringify(findings, null, 2));
  console.log(`\n발견 ${findings.length}건 → ${join(OUT, "findings.json")}`);
  for (const f of findings) console.log(`  [${f.device}] ${f.step} · ${f.kind}: ${f.detail}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
