// 관리 화면(/admin) 부품. 운영자만 보는 화면이라 한국어로만 쓴다(t() 없음).
import { Link } from "react-router";

import { cn } from "~/lib/utils";

const KST = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function kst(at: string | Date | null | undefined) {
  if (!at) return "—";
  return KST.format(new Date(at));
}

export function ago(at: string | null | undefined) {
  if (!at) return "—";
  const s = Math.max(0, (Date.now() - new Date(at).getTime()) / 1000);
  if (s < 60) return `${Math.floor(s)}초 전`;
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

export const n = (v: number | null | undefined) => (v ?? 0).toLocaleString("ko-KR");
export const short = (id: string | null | undefined, k = 8) => (id ? id.slice(0, k) : "—");

export function AdminShell({ children, title, right }: { children: React.ReactNode; title: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Link to="/admin" className="text-[15px] font-bold">
            부산픽 관리
          </Link>
          <span className="text-muted-foreground">/</span>
          <h1 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{title}</h1>
          {right}
        </div>
      </header>
      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6">{children}</main>
    </div>
  );
}

export function Card({ title, children, className, aside }: { title?: React.ReactNode; children: React.ReactNode; className?: string; aside?: React.ReactNode }) {
  return (
    <section className={cn("rounded-xl bg-background p-4 ring-1 ring-border", className)}>
      {(title || aside) && (
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-[14px] font-bold">{title}</h2>
          {aside && <div className="text-[12px] text-muted-foreground">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-background p-4 ring-1 ring-border">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className="num mt-1 text-[24px] font-bold">{value}</p>
      {hint && <p className="mt-0.5 text-[12px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** 가로 막대 목록(많은 순) */
export function Bars({ items, empty = "기록 없음" }: { items: { key: string | null; n: number; people?: number }[]; empty?: string }) {
  if (items.length === 0) return <p className="text-[13px] text-muted-foreground">{empty}</p>;
  const max = Math.max(...items.map((i) => i.n), 1);
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((i) => (
        <li key={i.key ?? "—"} className="relative overflow-hidden rounded-md text-[13px]">
          <div className="absolute inset-y-0 left-0 bg-brand-soft" style={{ width: `${(i.n / max) * 100}%` }} />
          <div className="relative flex justify-between gap-3 px-2 py-1">
            <span className="min-w-0 truncate font-medium">{i.key ?? "—"}</span>
            <span className="num shrink-0 text-muted-foreground">
              {n(i.n)}
              {i.people != null && <span className="ml-2 text-[12px]">· {n(i.people)}명</span>}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 시간 흐름 막대(세로) */
export function Series({ data }: { data: { t: string; views: number; visitors: number; signups: number }[] }) {
  if (data.length === 0) return <p className="text-[13px] text-muted-foreground">기록 없음</p>;
  const max = Math.max(...data.map((d) => d.views), 1);
  return (
    <div className="overflow-x-auto">
      <div className="flex h-40 min-w-full items-end gap-1" style={{ width: Math.max(data.length * 22, 300) }}>
        {data.map((d) => (
          <div key={d.t} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.t} · 화면 ${d.views} · 방문자 ${d.visitors} · 가입 ${d.signups}`}>
            <div className="w-full rounded-t-sm bg-brand/80" style={{ height: `${(d.views / max) * 100}%` }} />
            {d.signups > 0 && <div className="absolute inset-x-0 -top-0.5 text-center text-[10px] font-bold text-up">{d.signups}</div>}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        <span>{data[0]?.t}</span>
        <span>{data[data.length - 1]?.t}</span>
      </div>
    </div>
  );
}

export function Table({ head, children }: { head: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-[12.5px]">
        <thead className="text-[11.5px] text-muted-foreground">
          <tr className="border-b border-border">
            {head.map((h, i) => (
              <th key={i} className="px-2 py-2 font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top [&_tr]:border-b [&_tr]:border-border/60">{children}</tbody>
      </table>
    </div>
  );
}

const KIND_LABEL: Record<string, string> = { page: "열기", nav: "이동", action: "동작", api: "API" };

export function KindTag({ kind }: { kind: string }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        kind === "page" && "bg-brand-soft text-brand",
        kind === "nav" && "bg-surface text-foreground",
        kind === "action" && "bg-up-soft text-up",
        kind === "api" && "bg-muted text-muted-foreground",
      )}
    >
      {KIND_LABEL[kind] ?? kind}
    </span>
  );
}

export function StatusText({ status }: { status: number | null }) {
  if (status == null) return <span className="text-muted-foreground">—</span>;
  return <span className={cn("num", status >= 500 ? "font-bold text-down" : status >= 400 ? "text-down" : status >= 300 ? "text-muted-foreground" : "")}>{status}</span>;
}

export function Pill({ to, active, children }: { to: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      to={to}
      className={cn(
        "rounded-full px-3 py-1 text-[13px] font-semibold ring-1 ring-border",
        active ? "bg-foreground text-background ring-foreground" : "bg-background hover:bg-surface",
      )}
    >
      {children}
    </Link>
  );
}
