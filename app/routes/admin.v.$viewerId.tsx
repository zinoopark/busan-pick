// /admin/v/:viewerId — 참가자 한 명의 상세 기록: 계정·회차, 한 줄 흐름(방문·거래·AI), 바깥 API 합계, 남용 막기 기록.
import { Link, redirect } from "react-router";

import { isAdmin, participant } from "~/.server/admin";
import { AdminShell, Bars, Card, kst, n, Stat, Table } from "~/components/admin/parts";
import { VisitTable } from "~/components/admin/visit-table";

import type { Route } from "./+types/admin.v.$viewerId";

export function meta() {
  return [{ title: "참가자 · 부산픽 관리" }, { name: "robots", content: "noindex, nofollow" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  if (!(await isAdmin(request))) throw redirect("/admin");
  const data = await participant(params.viewerId);
  if (!data) throw new Response("없는 참가자", { status: 404 });
  return data;
}

const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const account = (addr: string) => `https://explorer.solana.com/address/${addr}?cluster=devnet`;

type Event = { at: string; what: string; detail: string; href?: string; tone: "visit" | "tx" | "ai" | "rate" };

export default function ViewerDetail({ loaderData }: Route.ComponentProps) {
  const { viewer, sessions, visits, txs, api, apiSummary, rate } = loaderData;
  const pages = visits.filter((v) => v.kind === "page" || v.kind === "nav");
  const first = visits[visits.length - 1];
  const last = visits[0];

  // 한 줄 흐름: 화면을 옮긴 것, 거래, AI 대화, 남용 막기 기록을 때 순서로
  const events: Event[] = [
    ...visits.map((v) => ({
      at: v.at,
      what: v.kind === "action" ? `동작 ${v.method}` : v.kind === "api" ? "API" : v.kind === "page" ? "열기" : "이동",
      detail: `${v.path}${v.query ? `?${v.query}` : ""}${v.status && v.status >= 400 ? ` (${v.status})` : ""}`,
      tone: "visit" as const,
    })),
    ...txs.map((t) => ({ at: t.created_at, what: `거래 ${t.kind}`, detail: t.label, href: explorer(t.signature), tone: "tx" as const })),
    ...api
      .filter((a) => a.provider === "openai")
      .map((a) => ({
        at: a.at,
        what: "AI",
        detail: `${a.model ?? ""} · ${n(a.total_tokens)} 토큰 · ${a.ms ?? "?"}ms${a.ok ? "" : " · 실패"}`,
        tone: "ai" as const,
      })),
    ...rate.map((r) => ({ at: r.created_at, what: "기록", detail: r.kind, tone: "rate" as const })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  const tone = { visit: "text-muted-foreground", tx: "text-brand font-semibold", ai: "text-up font-semibold", rate: "text-foreground" };

  return (
    <AdminShell title={<span className="num">참가자 {viewer.id}</span>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <Stat label="가입" value={<span className="text-[16px]">{kst(viewer.created_at)}</span>} hint={viewer.verified ? "본인확인 함" : "본인확인 전"} />
        <Stat label="화면 보기" value={n(pages.length)} hint={`처음 ${kst(first?.at)} · 마지막 ${kst(last?.at)}`} />
        <Stat label="거래" value={n(txs.length)} />
        <Stat label="AI 대화" value={n(api.filter((a) => a.provider === "openai").length)} />
        <Stat label="회차" value={n(sessions.length)} hint={sessions[0] ? `지금 ${sessions[0].step}단계` : undefined} />
        <Stat label="접속" value={<span className="text-[15px]">{[last?.country, last?.city].filter(Boolean).join(" ") || "—"}</span>} hint={[last?.device, last?.os, last?.browser].filter(Boolean).join(" · ")} />
      </div>

      <Card title="회차(지갑)">
        <Table head={["회차", "만든 때", "단계", "지갑", "이재모피자 ITO"]}>
          {sessions.map((s) => (
            <tr key={s.id}>
              <td className="num">{s.id.slice(0, 8)}</td>
              <td className="num">{kst(s.created_at)}</td>
              <td className="num">{s.step}</td>
              <td>
                <a href={account(s.wallet_address)} target="_blank" rel="noreferrer" className="num text-brand hover:underline">
                  {s.wallet_address}
                </a>
              </td>
              <td className="num text-muted-foreground">{s.jaemo_ito ? s.jaemo_ito.slice(0, 10) : "—"}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="본 화면">
          <Bars
            items={Object.entries(
              pages.reduce<Record<string, number>>((acc, v) => ((acc[v.path] = (acc[v.path] ?? 0) + 1), acc), {}),
            )
              .map(([key, count]) => ({ key, n: count }))
              .sort((a, b) => b.n - a.n)
              .slice(0, 20)}
          />
        </Card>
        <Card title="바깥 API(솔라나 RPC 포함 합계)">
          <Bars items={apiSummary.map((a) => ({ key: `${a.provider} ${a.op}${a.fail ? ` (실패 ${a.fail})` : ""}`, n: a.n }))} />
        </Card>
      </div>

      <Card title={`한 줄 흐름 ${events.length}개`} aside="최근 순 · 보라: 거래(누르면 익스플로러) · 빨강: AI">
        <ol className="flex flex-col text-[12.5px]">
          {events.map((e, i) => (
            <li key={i} className="flex gap-3 border-b border-border/60 py-1.5">
              <span className="num w-[118px] shrink-0 text-muted-foreground">{kst(e.at)}</span>
              <span className={`w-[92px] shrink-0 ${tone[e.tone]}`}>{e.what}</span>
              <span className="min-w-0 break-all">
                {e.href ? (
                  <a href={e.href} target="_blank" rel="noreferrer" className="hover:underline">
                    {e.detail}
                  </a>
                ) : (
                  e.detail
                )}
              </span>
            </li>
          ))}
        </ol>
      </Card>

      <Card title="방문 기록 원본">
        <VisitTable rows={visits} />
      </Card>

      <Link to="/admin" className="text-[13px] text-brand hover:underline">
        ← 통계로
      </Link>
    </AdminShell>
  );
}
