// 상태 점검(심사 기간에 하루 한 번): pnpm health
// SOL 잔액, RPC, DB, 카카오, 프로덕션 페이지, 공유 가게 값, 최근 오류(Hobby 요금제는 런타임 로그를 1시간만 보관)를 한 번에 본다.
// 하나라도 ❌이면 종료 코드 1.
import { execFileSync } from "node:child_process";
import { Connection, PublicKey } from "@solana/web3.js";
import { and, count, gt, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { flushApiLog } from "../app/.server/api-log";
import { opsKeypair } from "../app/.server/real/chain/keys";
import { BUNDLE, SHARED_SHOPS } from "../app/.server/real/config";
import { getDb, schema } from "../app/.server/real/db";
import { searchBusanEateries } from "../app/.server/real/kakao";
import { fetchReserves } from "../app/.server/real/program";
import { loadRegistry } from "../app/.server/real/registry";

const BASE = process.env.BASE_URL ?? "https://busanpick.vercel.app";
type Mark = "✅" | "⚠️" | "❌";
const rows: { mark: Mark; item: string; detail: string }[] = [];
const add = (mark: Mark, item: string, detail: string) => rows.push({ mark, item, detail });

async function timed<T>(fn: () => Promise<T>): Promise<[T, number]> {
  const t = Date.now();
  const v = await fn();
  return [v, Date.now() - t];
}

async function checkSol() {
  const conn = new Connection(process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com", "confirmed");
  const sol = (await conn.getBalance(opsKeypair().publicKey)) / 1e9;
  const sessions = Math.floor(sol / 0.06);
  add(sol >= 3 ? "✅" : sol >= 1 ? "⚠️" : "❌", "ops 지갑 SOL", `${sol.toFixed(3)} SOL (전체 시연 약 ${sessions}회분, 1 SOL 아래면 [다음 단계로]·시연용 충전을 막음)`);
}

async function checkRpc() {
  for (const [name, url] of [["Chainstack", process.env.SOLANA_RPC_URL], ["공개 devnet", "https://api.devnet.solana.com"]] as const) {
    if (!url) {
      add("⚠️", `RPC ${name}`, "주소 없음");
      continue;
    }
    try {
      const [slot, ms] = await timed(() => new Connection(url, "confirmed").getSlot());
      add(ms < 1500 ? "✅" : "⚠️", `RPC ${name}`, `slot ${slot}, ${ms}ms`);
    } catch (e) {
      add(name === "Chainstack" ? "❌" : "⚠️", `RPC ${name}`, (e as Error).message.slice(0, 80));
    }
  }
}

async function checkDb() {
  const db = getDb();
  const day = new Date(Date.now() - 24 * 3600_000);
  const [[v], [s], [a], [stuck]] = await Promise.all([
    db.select({ n: count() }).from(schema.viewers),
    db.select({ n: count() }).from(schema.sessions).where(gt(schema.sessions.createdAt, day)),
    db.select({ n: count() }).from(schema.rateEvents).where(and(gt(schema.rateEvents.createdAt, day), sql`${schema.rateEvents.kind} = 'advance'`)),
    db
      .select({ n: count() })
      .from(schema.sessions)
      // 4분 넘게 '도는 중'이거나, 시작 시각 없이 '도는 중'만 남은 회차(예전 코드의 진행 상황 쓰기가 늦게 닿은 경우)
      .where(
        and(
          isNotNull(schema.sessions.running),
          or(isNull(schema.sessions.runningSince), lt(schema.sessions.runningSince, new Date(Date.now() - 4 * 60_000))),
        ),
      ),
  ]);
  add("✅", "DB", `참가자 ${v.n}명, 지난 24시간 회차 ${s.n}개·[다음 단계로] ${a.n}번`);
  add(Number(stuck.n) === 0 ? "✅" : "⚠️", "멈춘 단계", Number(stuck.n) === 0 ? "없음" : `${stuck.n}개 회차가 4분 넘게 '도는 중'(다시 누르면 이어서 돈다)`);
}

async function checkKakao() {
  try {
    const [found, ms] = await timed(() => searchBusanEateries("이재모피자", 1));
    add(found.some((p) => p.id === "10070964") ? "✅" : "❌", "카카오 검색", `이재모피자 ${found.length}건, ${ms}ms`);
  } catch (e) {
    add("❌", "카카오 검색", (e as Error).message.slice(0, 80));
  }
}

async function checkSite() {
  for (const path of ["/", "/api/map/10070964"]) {
    try {
      const [res, ms] = await timed(() => fetch(BASE + path, { redirect: "manual" }));
      add(res.status === 200 ? "✅" : "❌", `프로덕션 ${path}`, `${res.status}, ${ms}ms`);
    } catch (e) {
      add("❌", `프로덕션 ${path}`, (e as Error).message.slice(0, 80));
    }
  }
}

async function checkPrices() {
  const reg = await loadRegistry(true);
  const items = [
    ...SHARED_SHOPS.filter((s) => s.state === "trading").map((s) => ({ name: s.tokenName, mint: reg.shared[s.key as "bonjeon"]?.mint, target: s.targetPrice! })),
    { name: BUNDLE.name, mint: reg.shared.hotteok?.mint, target: BUNDLE.targetPrice },
  ].filter((x): x is { name: string; mint: string; target: number } => !!x.mint);
  const reserves = await fetchReserves(items.map((x) => new PublicKey(x.mint)));
  const parts = items.map((x, i) => {
    const r = reserves[i];
    const price = r ? r.krw / r.share : NaN;
    const drift = ((price - x.target) / x.target) * 100;
    return { text: `${x.name} ${Math.round(price).toLocaleString()}원(${drift >= 0 ? "+" : ""}${drift.toFixed(1)}%)`, drift };
  });
  const worst = Math.max(...parts.map((p) => Math.abs(p.drift)));
  add(worst < 5 ? "✅" : "⚠️", "공유 가게 값(처음 값 대비)", parts.map((p) => p.text).join(", ") + (worst >= 5 ? " → pnpm seed reset-prices" : ""));
}

function checkVercelErrors() {
  try {
    const out = execFileSync("vercel", ["logs", "--since", "59m", "-n", "200", "--json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 });
    const errors = out
      .split("\n")
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter((d) => d?.data?.level === "error");
    const sample = errors[0]?.data?.message?.split("\n")[0]?.slice(0, 80) ?? "";
    add(errors.length === 0 ? "✅" : "⚠️", "Vercel 오류(1시간)", errors.length === 0 ? "없음" : `${errors.length}건. 예: ${sample}`);
  } catch {
    add("⚠️", "Vercel 오류(1시간)", "vercel CLI로 읽지 못함(vercel login 확인)");
  }
}

async function main() {
  await Promise.all([
    checkSol().catch((e) => add("❌", "ops 지갑 SOL", (e as Error).message.slice(0, 80))),
    checkRpc(),
    checkDb().catch((e) => add("❌", "DB", (e as Error).message.slice(0, 80))),
    checkKakao(),
    checkSite(),
    checkPrices().catch((e) => add("⚠️", "공유 가게 값", (e as Error).message.slice(0, 80))),
  ]);
  checkVercelErrors();
  console.log(`\n부산픽 상태 점검 ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}\n`);
  for (const r of rows) console.log(`${r.mark} ${r.item.padEnd(14)} ${r.detail}`);
  const bad = rows.filter((r) => r.mark === "❌").length;
  console.log(bad ? `\n❌ ${bad}건 — 위를 확인하세요` : "\n이상 없음");
  await flushApiLog();
  process.exit(bad ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
