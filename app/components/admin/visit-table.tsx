// 방문 기록 표(/admin, /admin/v/:id)
import { Link } from "react-router";

import type { VisitRow } from "~/.server/admin";

import { KindTag, kst, short, StatusText, Table } from "./parts";

export function VisitTable({ rows, showViewer }: { rows: VisitRow[]; showViewer?: boolean }) {
  return (
    <Table head={["때(KST)", "종류", "주소", "상태", "ms", ...(showViewer ? ["참가자"] : []), "IP", "나라·도시", "기기"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="num whitespace-nowrap">{kst(r.at)}</td>
          <td>
            <KindTag kind={r.kind} />
          </td>
          <td className="max-w-[340px] break-all">
            {r.method !== "GET" && <span className="mr-1 text-[11px] font-bold text-muted-foreground">{r.method}</span>}
            {r.path}
            {r.query && <span className="text-muted-foreground">?{r.query}</span>}
            {r.referrer && <div className="text-[11px] text-muted-foreground">← {r.referrer}</div>}
          </td>
          <td>
            <StatusText status={r.status} />
          </td>
          <td className="num text-muted-foreground">{r.ms ?? "—"}</td>
          {showViewer && (
            <td>
              {r.viewer_id ? (
                <Link to={`/admin/v/${r.viewer_id}`} className="num text-brand hover:underline">
                  {short(r.viewer_id)}
                </Link>
              ) : (
                <span className="text-muted-foreground">가입 전</span>
              )}
            </td>
          )}
          <td>
            {r.ip_hash ? (
              <Link to={`/admin?ip=${r.ip_hash}`} className="num text-muted-foreground hover:underline">
                {short(r.ip_hash, 6)}
              </Link>
            ) : (
              "—"
            )}
          </td>
          <td className="whitespace-nowrap text-muted-foreground">{[r.country, r.city].filter(Boolean).join(" ") || "—"}</td>
          <td className="whitespace-nowrap text-muted-foreground" title={r.ua ?? undefined}>
            {[r.device, r.os, r.browser].filter(Boolean).join(" · ")}
          </td>
        </tr>
      ))}
      {rows.length === 0 && (
        <tr>
          <td colSpan={9} className="py-6 text-center text-muted-foreground">
            기록 없음
          </td>
        </tr>
      )}
    </Table>
  );
}
