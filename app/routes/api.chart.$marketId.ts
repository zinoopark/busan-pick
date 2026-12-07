// S16·S18 값의 흐름(캔들 차트)의 바탕: 풀을 건드린 거래마다 거래 직후 값. GET /api/chart/<마켓 id>
import { requireViewer } from "~/.server/viewer";
import type { PricePoint } from "~/lib/types";

import type { Route } from "./+types/api.chart.$marketId";

export type ChartResponse = { ok: true; points: PricePoint[] } | { ok: false; error: string };

export async function loader({ request, params }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  try {
    const points = await service.getPriceHistory(viewer.id, params.marketId);
    return Response.json({ ok: true, points } satisfies ChartResponse, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "값의 흐름을 읽지 못했어요.";
    return Response.json({ ok: false, error: message } satisfies ChartResponse, { status: 502 });
  }
}
