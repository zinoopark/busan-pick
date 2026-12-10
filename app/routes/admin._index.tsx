// /admin: 방문 통계(기간별), 참가자 목록, 최근 방문 기록. ADMIN_TOKEN으로 들어온다(app/.server/admin.ts).
import { Form, Link, useSearchParams } from "react-router";

import { adminLogin, adminLogout, isAdmin, overview, participants, visits } from "~/.server/admin";
import { PERIODS } from "~/components/admin/periods";
import { AdminShell, ago, Bars, Card, kst, n, Pill, Series, short, Stat, Table } from "~/components/admin/parts";
import { VisitTable } from "~/components/admin/visit-table";

import type { Route } from "./+types/admin._index";

export function meta() {
  return [{ title: "관리 · 부산픽" }, { name: "robots", content: "noindex, nofollow" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (token) {
    const res = await adminLogin(token, "/admin");
    if (!res.ok) return { authed: false as const, error: res.error };
  }
  if (!(await isAdmin(request))) return { authed: false as const, error: null };

  const periodKey = PERIODS[url.searchParams.get("h") ?? ""] ? url.searchParams.get("h")! : "24";
  const hours = PERIODS[periodKey].hours;
  const kind = url.searchParams.get("kind") ?? undefined;
  const ip = url.searchParams.get("ip") ?? undefined;
  const [stats, people, log] = await Promise.all([
    overview(hours),
    participants(hours),
    visits({ hours, kind: kind === "all" ? undefined : (kind ?? undefined), ipHash: ip, limit: 200 }),
  ]);
  return { authed: true as const, periodKey, stats, people, log };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  if (form.get("intent") === "logout") return adminLogout();
  return adminLogin(String(form.get("token") ?? ""), "/admin");
}

export default function Admin({ loaderData, actionData }: Route.ComponentProps) {
  if (!loaderData.authed) return <Login error={actionData?.error ?? loaderData.error} />;
  const { periodKey, stats, people, log } = loaderData;
  return <Dashboard periodKey={periodKey} stats={stats} people={people} log={log} />;
}

function Login({ error }: { error: string | null | undefined }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas p-6">
      <Form method="post" className="flex w-full max-w-sm flex-col gap-3 rounded-xl bg-background p-6 ring-1 ring-border">
        <h1 className="text-[18px] font-bold">부산픽 관리</h1>
        <p className="text-[13px] text-muted-foreground">관리 토큰(ADMIN_TOKEN)을 넣어 주세요.</p>
        <input
          name="token"
          type="password"
          autoComplete="current-password"
          className="h-11 rounded-lg bg-surface px-3 text-[15px] outline-none focus:ring-2 focus:ring-brand"
          autoFocus
        />
        {error && <p className="text-[13px] font-medium text-destructive">{error}</p>}
        <button type="submit" className="h-11 rounded-lg bg-brand text-[15px] font-semibold text-brand-foreground">
          들어가기
        </button>
      </Form>
    </div>
  );
}

type Data = Extract<Route.ComponentProps["loaderData"], { authed: true }>;

function Dashboard({ periodKey, stats, people, log }: Pick<Data, "periodKey" | "stats" | "people" | "log">) {
  const [params] = useSearchParams();
  const kind = params.get("kind") ?? "all";
  const ip = params.get("ip");
  const q = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v === null ? next.delete(k) : next.set(k, v);
    return `?${next.toString()}`;
  };
  const { totals, people: p } = stats;
  const stepNames = ["가입만", "ITO 제안", "청약", "상장", "배당까지"];
  return (
    <AdminShell
      title="방문 통계"
      right={
        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(PERIODS).map(([k, v]) => (
            <Pill key={k} to={q({ h: k })} active={k === periodKey}>
              {v.label}
            </Pill>
          ))}
          <Form method="post">
            <input type="hidden" name="intent" value="logout" />
            <button className="px-2 text-[12px] text-muted-foreground hover:underline">나가기</button>
          </Form>
        </div>
      }
    >
      {totals.firstAt === null && (
        <p className="rounded-lg bg-brand-soft px-3 py-2 text-[13px]">
          이 기간의 방문 기록이 없어요. 방문 기록은 이 화면을 만든 때부터 쌓여요. 가입·회차·거래·AI 숫자는 그 전 기록도 들어 있어요.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <Stat label="방문자(고유 IP)" value={n(totals.visitors)} hint={`봇 요청 ${n(totals.bots)}`} />
        <Stat label="화면 보기" value={n(totals.views)} hint={`평균 ${n(totals.avgMs)}ms`} />
        <Stat label="가입" value={n(p.signups)} hint={`본인확인 ${n(p.verified)}`} />
        <Stat label="시연 끝까지" value={n(p.finished)} hint={`회차 ${n(p.sessions)}개 중`} />
        <Stat label="거래(체인)" value={n(p.txs)} hint={`버튼 동작 ${n(totals.actions)}`} />
        <Stat label="AI 모드" value={`${n(p.ai_users)}명`} hint={`OpenAI ${n(p.ai_calls)}번 · 5xx ${n(totals.errors)}`} />
      </div>

      <Card title={`흐름(${stats.bucket === "hour" ? "시간별" : "날짜별"}, KST)`} aside="막대: 화면 보기 · 위 숫자: 가입">
        <Series data={stats.series} />
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="많이 본 화면" aside="보기 · 방문자">
          <Bars items={stats.paths} />
        </Card>
        <div className="flex flex-col gap-4">
          <Card title="시연 진행(이 기간에 만든 회차)">
            <Bars items={stats.steps.map((s) => ({ key: `${s.step}. ${stepNames[s.step] ?? ""}`, n: s.n }))} />
          </Card>
          <Card title="거래 종류">
            <Bars items={stats.txKinds.map((t) => ({ key: t.kind, n: t.n }))} />
          </Card>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="나라">
          <Bars items={stats.countries} />
        </Card>
        <Card title="기기">
          <Bars items={stats.devices} />
        </Card>
        <Card title="브라우저">
          <Bars items={stats.browsers} />
        </Card>
        <Card title="운영체제">
          <Bars items={stats.oses} />
        </Card>
        <Card title="브라우저 언어">
          <Bars items={stats.langs} />
        </Card>
        <Card title="들어온 곳(바깥 링크)">
          <Bars items={stats.referrers} empty="주소를 직접 쳤거나 QR로 들어왔어요" />
        </Card>
      </div>

      {stats.errors.length > 0 && (
        <Card title="오류 응답(404 빼고)">
          <Bars items={stats.errors.map((e) => ({ key: `${e.status} ${e.path}`, n: e.n }))} />
        </Card>
      )}

      <Card title={`참가자 ${people.length}명`} aside="마지막으로 움직인 순 · 누르면 상세 기록">
        <Table head={["참가자", "가입", "마지막", "단계", "화면", "동작", "거래", "AI", "나라·기기"]}>
          {people.map((r) => (
            <tr key={r.id} className="hover:bg-surface">
              <td>
                <Link to={`/admin/v/${r.id}`} className="num font-semibold text-brand hover:underline">
                  {short(r.id)}
                </Link>
                {!r.verified && <span className="ml-1 text-[11px] text-muted-foreground">미확인</span>}
              </td>
              <td className="num whitespace-nowrap">{kst(r.created_at)}</td>
              <td className="whitespace-nowrap">{ago(r.last_at)}</td>
              <td className="num">{r.step ?? "—"}</td>
              <td className="num">{n(r.views)}</td>
              <td className="num">{n(r.actions)}</td>
              <td className="num">{n(r.txs)}</td>
              <td className="num">{n(r.ai)}</td>
              <td className="whitespace-nowrap text-muted-foreground">
                {[r.country, r.device, r.browser].filter(Boolean).join(" · ") || "—"}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card
        title="최근 방문 기록"
        aside={
          <div className="flex flex-wrap items-center gap-1.5">
            {ip && (
              <Link to={q({ ip: null })} className="mr-2 text-brand hover:underline">
                IP {short(ip)} 거르기 풀기
              </Link>
            )}
            {[
              ["all", "전부"],
              ["page", "열기"],
              ["nav", "이동"],
              ["action", "동작"],
              ["api", "API"],
            ].map(([k, label]) => (
              <Pill key={k} to={q({ kind: k === "all" ? null : k })} active={kind === k}>
                {label}
              </Pill>
            ))}
          </div>
        }
      >
        <VisitTable rows={log} showViewer />
      </Card>
    </AdminShell>
  );
}
