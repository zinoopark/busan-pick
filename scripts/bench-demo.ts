// [다음 단계로] 네 번이 각각 얼마나 걸리는지 잰다(브라우저에서 누른 것과 같은 요청). 시험용 SOL이 든다.
//   node --env-file=.env.local --import tsx scripts/bench-demo.ts [횟수=1]
import { createHash } from "node:crypto";
import { chromium, devices } from "playwright";

import { demoTopUp, exchange, likePlace, JAEMO_PLACE, signup, subscribe } from "../tests/e2e/helpers";

const BASE = process.env.BASE_URL ?? "https://busanpick.vercel.app";
const bypass = createHash("sha256").update(`${process.env.SESSION_SECRET ?? ""}:limit-bypass`).digest("hex");

async function once(run: number) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: BASE, locale: "ko-KR", extraHTTPHeaders: { "x-busanpick-limit-bypass": bypass } });
  const page = await ctx.newPage();
  await signup(page);
  await demoTopUp(page);
  await exchange(page, "USDC", 300);
  await likePlace(page, JAEMO_PLACE);
  const times: number[] = [];
  for (let step = 1; step <= 4; step++) {
    if (step === 2) await subscribe(page, "jaemo", 20);
    const ms = await page.evaluate(async () => {
      const t = performance.now();
      const r = await fetch("/api/demo", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ intent: "advance" }),
      });
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      return Math.round(performance.now() - t);
    });
    times.push(ms);
  }
  await browser.close();
  console.log(`#${run} 첫째 ${times[0]}ms · 둘째 ${times[1]}ms · 셋째 ${times[2]}ms · 넷째 ${times[3]}ms · 합 ${times.reduce((a, b) => a + b, 0)}ms`);
  return times;
}

const n = Number(process.argv[2] ?? 1);
const all: number[][] = [];
for (let i = 1; i <= n; i++) all.push(await once(i));
if (n > 1) {
  const avg = [0, 1, 2, 3].map((k) => Math.round(all.reduce((a, t) => a + t[k], 0) / n));
  console.log(`평균 첫째 ${avg[0]}ms · 둘째 ${avg[1]}ms · 셋째 ${avg[2]}ms · 넷째 ${avg[3]}ms`);
}
