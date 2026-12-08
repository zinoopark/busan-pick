// 바깥 API 사용 보고: api_calls 표(app/.server/api-log.ts)를 모아 본다.
//   pnpm usage            최근 24시간
//   pnpm usage 168        최근 168시간(7일)
//   pnpm usage 24 <참가자 ID>   한 참가자만, 부름 하나하나까지
import { and, desc, eq, gte, sql } from "drizzle-orm";

import { getDb, schema } from "../app/.server/real/db";

const hours = Number(process.argv[2] ?? 24) || 24;
const viewer = process.argv[3];
const since = new Date(Date.now() - hours * 3600_000);
const t = schema.apiCalls;
const where = viewer ? and(gte(t.at, since), eq(t.viewerId, viewer)) : gte(t.at, since);
const db = getDb();

const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-US");

console.log(`\n바깥 API 사용 — 최근 ${hours}시간${viewer ? ` · 참가자 ${viewer}` : ""} (${since.toISOString()} 부터)\n`);

const byOp = await db
  .select({
    provider: t.provider,
    op: t.op,
    calls: sql<number>`count(*)`,
    fail: sql<number>`count(*) filter (where not ${t.ok})`,
    units: sql<number>`coalesce(sum(${t.units}), 0)`,
    input: sql<number>`coalesce(sum(${t.inputTokens}), 0)`,
    cached: sql<number>`coalesce(sum(${t.cachedTokens}), 0)`,
    output: sql<number>`coalesce(sum(${t.outputTokens}), 0)`,
    lamports: sql<number>`coalesce(sum(${t.lamports}), 0)`,
    avgMs: sql<number>`round(avg(${t.ms}))`,
  })
  .from(t)
  .where(where)
  .groupBy(t.provider, t.op)
  .orderBy(t.provider, t.op);

console.log("제공자·동작별");
console.table(
  byOp.map((r) => ({
    provider: r.provider,
    op: r.op,
    calls: n(r.calls),
    fail: n(r.fail),
    units: n(r.units),
    "input tok": n(r.input),
    "cached tok": n(r.cached),
    "output tok": n(r.output),
    SOL: r.lamports ? (Number(r.lamports) / 1e9).toFixed(6) : "",
    "avg ms": n(r.avgMs),
  })),
);

const byModel = await db
  .select({
    model: t.model,
    calls: sql<number>`count(*)`,
    turns: sql<number>`count(distinct ${t.detail}->>'turnId')`,
    input: sql<number>`coalesce(sum(${t.inputTokens}), 0)`,
    cached: sql<number>`coalesce(sum(${t.cachedTokens}), 0)`,
    output: sql<number>`coalesce(sum(${t.outputTokens}), 0)`,
    reasoning: sql<number>`coalesce(sum(${t.reasoningTokens}), 0)`,
  })
  .from(t)
  .where(and(where, eq(t.provider, "openai")))
  .groupBy(t.model);
if (byModel.length) {
  console.log("\nOpenAI 모델별 (turn = 사용자 요청 하나, calls = 그 안의 모델 부름)");
  console.table(byModel.map((r) => ({ model: r.model, turns: n(r.turns), calls: n(r.calls), input: n(r.input), cached: n(r.cached), output: n(r.output), reasoning: n(r.reasoning) })));
}

const byRoute = await db
  .select({
    route: t.route,
    calls: sql<number>`count(*)`,
    tokens: sql<number>`coalesce(sum(${t.totalTokens}), 0)`,
    kakao: sql<number>`count(*) filter (where ${t.provider} = 'kakao')`,
    rpc: sql<number>`count(*) filter (where ${t.op} = 'rpc')`,
    txs: sql<number>`count(*) filter (where ${t.op} = 'tx')`,
    lamports: sql<number>`coalesce(sum(${t.lamports}), 0)`,
  })
  .from(t)
  .where(where)
  .groupBy(t.route)
  .orderBy(desc(sql`count(*)`))
  .limit(25);
console.log("\n주소별(어디서 썼나)");
console.table(byRoute.map((r) => ({ route: r.route, calls: n(r.calls), "AI tok": n(r.tokens), kakao: n(r.kakao), rpc: n(r.rpc), tx: n(r.txs), SOL: r.lamports ? (Number(r.lamports) / 1e9).toFixed(6) : "" })));

if (!viewer) {
  const byViewer = await db
    .select({
      viewer: t.viewerId,
      calls: sql<number>`count(*)`,
      tokens: sql<number>`coalesce(sum(${t.totalTokens}), 0)`,
      kakao: sql<number>`count(*) filter (where ${t.provider} = 'kakao')`,
      txs: sql<number>`count(*) filter (where ${t.op} = 'tx')`,
      lamports: sql<number>`coalesce(sum(${t.lamports}), 0)`,
    })
    .from(t)
    .where(where)
    .groupBy(t.viewerId)
    .orderBy(desc(sql`coalesce(sum(${t.totalTokens}), 0)`), desc(sql`count(*)`))
    .limit(15);
  console.log("\n참가자별 상위 15 (빈 칸 = 참가자 없는 호출: 스크립트, 지도 이미지 등)");
  console.table(byViewer.map((r) => ({ viewer: r.viewer ?? "", calls: n(r.calls), "AI tok": n(r.tokens), kakao: n(r.kakao), tx: n(r.txs), SOL: r.lamports ? (Number(r.lamports) / 1e9).toFixed(6) : "" })));
} else {
  const rows = await db.select().from(t).where(where).orderBy(t.at).limit(500);
  console.log("\n부름 하나하나(최대 500)");
  for (const r of rows) {
    const tok = r.totalTokens != null ? ` tok ${r.inputTokens}/${r.outputTokens}` : "";
    const d = r.detail as Record<string, unknown> | null;
    const what = r.provider === "openai" ? JSON.stringify(d?.input) + ` #${d?.round}` : r.op === "rpc" ? String(d?.method) : JSON.stringify(d?.query ?? d?.placeId ?? r.signature ?? "");
    console.log(`${r.at.toISOString()} ${r.ok ? "✓" : "✗"} ${r.provider}/${r.op} ${r.route ?? ""}${tok} ${r.ms ?? ""}ms ${what}`);
  }
}
process.exit(0);
