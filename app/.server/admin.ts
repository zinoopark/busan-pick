// 관리 화면(/admin): 방문 통계와 참가자별 상세 로그. 관리 비밀번호(ADMIN_TOKEN)를 아는 사람만.
// ADMIN_TOKEN이 없으면 화면 자체가 없다(404). 값은 Vercel 환경 변수와 .env.local에만 둔다.
// 틀린 비밀번호는 IP마다 1시간에 10번까지(rate_events의 admin_fail).
import { createHash, timingSafeEqual } from "node:crypto";
import { and, count, eq, gt, sql, type SQL } from "drizzle-orm";
import { createCookie, data, redirect } from "react-router";

import { clientIp, ipHash } from "./limits";
import { getDb, schema } from "./real/db";

export { PERIODS } from "~/components/admin/periods";

const adminCookie = createCookie("bp_admin", {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/", // 화면 이동의 데이터 요청(/admin.data)에도 실리게
  maxAge: 60 * 60 * 24 * 30,
  secrets: [process.env.SESSION_SECRET ?? "busanpick-dev-secret"],
});

function tokenDigest(token: string) {
  return createHash("sha256").update(`busanpick-admin:${token}`).digest("hex");
}

function adminToken(): string {
  const token = process.env.ADMIN_TOKEN;
  if (!token || token.length < 8) throw data(null, { status: 404 });
  return token;
}

export function tokenMatches(given: string): boolean {
  const a = Buffer.from(tokenDigest(given));
  const b = Buffer.from(tokenDigest(adminToken()));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function isAdmin(request: Request): Promise<boolean> {
  const expected = tokenDigest(adminToken());
  const value = await adminCookie.parse(request.headers.get("Cookie"));
  return value === expected;
}

const FAIL_LIMIT = 10;
const FAIL_WINDOW_MIN = 60;

/** 들어가기: 맞는 비밀번호면 쿠키를 굽고 원래 주소로. 틀리면 IP마다 세어 1시간에 10번 넘으면 막는다 */
export async function adminLogin(request: Request, token: string, to = "/admin") {
  const db = getDb();
  const t = schema.rateEvents;
  const ip = ipHash(clientIp(request));
  const since = new Date(Date.now() - FAIL_WINDOW_MIN * 60_000);
  const [row] = await db
    .select({ n: count() })
    .from(t)
    .where(and(eq(t.kind, "admin_fail"), eq(t.ipHash, ip), gt(t.createdAt, since)));
  if (Number(row?.n ?? 0) >= FAIL_LIMIT) return { ok: false as const, error: "여러 번 틀려서 잠시 막았어요. 1시간 뒤 다시 해 주세요." };
  if (!tokenMatches(token)) {
    await db.insert(t).values({ kind: "admin_fail", ipHash: ip, viewerId: null });
    return { ok: false as const, error: "비밀번호가 맞지 않아요." };
  }
  throw redirect(to, { headers: { "Set-Cookie": await adminCookie.serialize(tokenDigest(token)) } });
}

export async function adminLogout() {
  throw redirect("/admin", { headers: { "Set-Cookie": await adminCookie.serialize("", { maxAge: 0 }) } });
}

// ── 조회 ──

async function rows<T>(query: SQL): Promise<T[]> {
  const res = (await getDb().execute(query)) as unknown as { rows: T[] };
  return res.rows;
}

const num = (v: unknown) => Number(v ?? 0);

/** 화면 주소를 묶는다: /places/123 → /places/:id */
const PATH_GROUP = sql`regexp_replace(regexp_replace(regexp_replace(path, '^/places/[^/]+', '/places/:id'), '^/invest/(ito|market)/[^/]+', '/invest/\\1/:id'), '^/api/(chart|map)/[^/]+', '/api/\\1/:id')`;

export async function overview(hours: number) {
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  const bucket = hours <= 48 ? "hour" : "day";
  const human = sql`device is distinct from 'bot'`;

  const [totals] = await rows<Record<string, unknown>>(sql`
    select
      count(*) filter (where kind in ('page','nav')) as views,
      count(*) filter (where kind = 'action') as actions,
      count(*) filter (where kind = 'api') as api,
      count(distinct ip_hash) filter (where ${human}) as visitors,
      count(distinct viewer_id) as viewers,
      count(*) filter (where device = 'bot') as bots,
      count(*) filter (where status >= 500) as errors,
      round(avg(ms) filter (where kind in ('page','nav'))) as avg_ms,
      min(at) as first_at
    from page_views where at >= ${since}`);

  const [people] = await rows<Record<string, unknown>>(sql`
    select
      (select count(*) from viewers where created_at >= ${since}) as signups,
      (select count(*) from viewers where created_at >= ${since} and verified) as verified,
      (select count(*) from sessions where created_at >= ${since}) as sessions,
      (select count(*) from sessions where created_at >= ${since} and step >= 4) as finished,
      (select count(distinct viewer_id) from api_calls where at >= ${since} and provider = 'openai' and viewer_id is not null) as ai_users,
      (select count(*) from api_calls where at >= ${since} and provider = 'openai') as ai_calls,
      (select count(*) from txs where created_at >= ${since} and session_id is not null) as txs`);

  const steps = await rows<{ step: number; n: number }>(sql`
    select step, count(*)::int as n from sessions where created_at >= ${since} group by step order by step`);

  const txKinds = await rows<{ kind: string; n: number }>(sql`
    select kind, count(*)::int as n from txs where created_at >= ${since} and session_id is not null group by kind order by n desc`);

  const series = await rows<{ t: string; views: number; visitors: number; signups: number }>(sql`
    with v as (
      select date_trunc(${bucket}, at at time zone 'Asia/Seoul') as t,
        count(*) filter (where kind in ('page','nav'))::int as views,
        count(distinct ip_hash) filter (where ${human})::int as visitors
      from page_views where at >= ${since} group by 1
    ), s as (
      select date_trunc(${bucket}, created_at at time zone 'Asia/Seoul') as t, count(*)::int as signups
      from viewers where created_at >= ${since} group by 1
    )
    select to_char(coalesce(v.t, s.t), ${bucket === "hour" ? "MM-DD HH24시" : "YYYY-MM-DD"}) as t,
      coalesce(v.views, 0) as views, coalesce(v.visitors, 0) as visitors, coalesce(s.signups, 0) as signups
    from v full join s on v.t = s.t order by coalesce(v.t, s.t)`);

  const group = (col: SQL, limit = 12) =>
    rows<{ key: string | null; n: number; people: number }>(sql`
      select ${col} as key, count(*)::int as n, count(distinct ip_hash)::int as people
      from page_views where at >= ${since} and kind in ('page','nav') and ${human}
      group by 1 order by n desc limit ${limit}`);

  const [paths, countries, devices, browsers, oses, langs, referrers] = await Promise.all([
    group(PATH_GROUP, 25),
    group(sql`country`),
    group(sql`device`),
    group(sql`browser`),
    group(sql`os`),
    group(sql`split_part(lang, '-', 1)`),
    rows<{ key: string | null; n: number; people: number }>(sql`
      select regexp_replace(referrer, '^https?://([^/]+).*$', '\\1') as key, count(*)::int as n, count(distinct ip_hash)::int as people
      from page_views where at >= ${since} and referrer is not null group by 1 order by n desc limit 12`),
  ]);

  const errors = await rows<{ path: string; status: number; n: number }>(sql`
    select ${PATH_GROUP} as path, status, count(*)::int as n from page_views
    where at >= ${since} and status >= 400 and status <> 404 group by 1, 2 order by n desc limit 10`);

  return {
    bucket,
    totals: {
      views: num(totals?.views),
      actions: num(totals?.actions),
      api: num(totals?.api),
      visitors: num(totals?.visitors),
      viewers: num(totals?.viewers),
      bots: num(totals?.bots),
      errors: num(totals?.errors),
      avgMs: num(totals?.avg_ms),
      firstAt: totals?.first_at ? String(totals.first_at) : null,
    },
    people: Object.fromEntries(Object.entries(people ?? {}).map(([k, v]) => [k, num(v)])) as Record<string, number>,
    steps,
    txKinds,
    series,
    paths,
    countries,
    devices,
    browsers,
    oses,
    langs,
    referrers,
    errors,
  };
}

export type ParticipantRow = {
  id: string;
  created_at: string;
  verified: boolean;
  step: number | null;
  wallet: string | null;
  views: number;
  actions: number;
  txs: number;
  ai: number;
  last_at: string | null;
  country: string | null;
  device: string | null;
  browser: string | null;
};

/** 기간 안에 가입했거나 움직인 참가자. 마지막으로 움직인 순 */
export async function participants(hours: number, limit = 100) {
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  return rows<ParticipantRow>(sql`
    with pv as (
      select viewer_id, count(*) filter (where kind in ('page','nav'))::int as views,
        count(*) filter (where kind = 'action')::int as actions, max(at) as last_at,
        (array_agg(country order by at desc))[1] as country,
        (array_agg(device order by at desc))[1] as device,
        (array_agg(browser order by at desc))[1] as browser
      from page_views where viewer_id is not null and at >= ${since} group by viewer_id
    ), ai as (
      select viewer_id, count(*)::int as n, max(at) as last_at from api_calls
      where provider = 'openai' and viewer_id is not null and at >= ${since} group by viewer_id
    ), tx as (
      select s.viewer_id, count(*)::int as n, max(t.created_at) as last_at
      from txs t join sessions s on s.id = t.session_id where t.created_at >= ${since} group by s.viewer_id
    )
    select v.id, v.created_at, v.verified, s.step, s.wallet_address as wallet,
      coalesce(pv.views, 0) as views, coalesce(pv.actions, 0) as actions, coalesce(tx.n, 0) as txs, coalesce(ai.n, 0) as ai,
      greatest(pv.last_at, ai.last_at, tx.last_at, v.created_at) as last_at, pv.country, pv.device, pv.browser
    from viewers v
    left join sessions s on s.id = v.current_session_id
    left join pv on pv.viewer_id = v.id
    left join ai on ai.viewer_id = v.id
    left join tx on tx.viewer_id = v.id
    where v.created_at >= ${since} or pv.viewer_id is not null or ai.viewer_id is not null or tx.viewer_id is not null
    order by last_at desc nulls last
    limit ${limit}`);
}

export type VisitRow = {
  id: number;
  at: string;
  viewer_id: string | null;
  kind: string;
  method: string;
  path: string;
  query: string | null;
  status: number | null;
  ms: number | null;
  ip_hash: string | null;
  country: string | null;
  city: string | null;
  device: string | null;
  browser: string | null;
  os: string | null;
  lang: string | null;
  referrer: string | null;
  ua: string | null;
};

/** 방문 기록 줄들. 참가자·IP 해시·종류로 거를 수 있다 */
export async function visits(opts: { hours: number; viewerId?: string; ipHash?: string; kind?: string; limit?: number }) {
  const since = new Date(Date.now() - opts.hours * 3600_000).toISOString();
  const conds = [sql`at >= ${since}`];
  if (opts.viewerId) conds.push(sql`viewer_id = ${opts.viewerId}`);
  if (opts.ipHash) conds.push(sql`ip_hash = ${opts.ipHash}`);
  if (opts.kind) conds.push(sql`kind = ${opts.kind}`);
  return rows<VisitRow>(sql`
    select id, at, viewer_id, kind, method, path, query, status, ms, ip_hash, country, city, device, browser, os, lang, referrer, ua
    from page_views where ${sql.join(conds, sql` and `)} order by at desc limit ${opts.limit ?? 200}`);
}

/** 참가자 한 명: 계정, 회차, 방문, 거래, 바깥 API, 남용 막기 기록 */
export async function participant(viewerId: string) {
  const [viewer] = await rows<{ id: string; created_at: string; verified: boolean; current_session_id: string | null }>(sql`
    select id, created_at, verified, current_session_id from viewers where id = ${viewerId}`);
  if (!viewer) return null;
  const [sessions, pv, txs, api, apiSummary, rate] = await Promise.all([
    rows<{ id: string; step: number; wallet_address: string; created_at: string; jaemo_ito: string | null }>(sql`
      select id, step, wallet_address, created_at, jaemo_ito from sessions where viewer_id = ${viewerId} order by created_at desc`),
    visits({ hours: 24 * 365 * 5, viewerId, limit: 1000 }),
    rows<{ id: number; kind: string; label: string; signature: string; meta: Record<string, unknown>; created_at: string }>(sql`
      select t.id, t.kind, t.label, t.signature, t.meta, t.created_at from txs t
      join sessions s on s.id = t.session_id where s.viewer_id = ${viewerId} order by t.created_at desc limit 500`),
    rows<{ at: string; provider: string; op: string; route: string | null; ok: boolean; ms: number | null; model: string | null; total_tokens: number | null; detail: Record<string, unknown> | null }>(sql`
      select at, provider, op, route, ok, ms, model, total_tokens, detail from api_calls
      where viewer_id = ${viewerId} and provider <> 'solana' order by at desc limit 300`),
    rows<{ provider: string; op: string; n: number; fail: number; tokens: number; lamports: number }>(sql`
      select provider, op, count(*)::int as n, count(*) filter (where not ok)::int as fail,
        coalesce(sum(total_tokens), 0)::int as tokens, coalesce(sum(lamports), 0)::bigint as lamports
      from api_calls where viewer_id = ${viewerId} group by 1, 2 order by n desc`),
    rows<{ kind: string; created_at: string }>(sql`
      select kind, created_at from rate_events where viewer_id = ${viewerId} order by created_at desc limit 100`),
  ]);
  return { viewer, sessions, visits: pv, txs, api, apiSummary, rate };
}
