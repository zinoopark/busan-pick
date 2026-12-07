// S17 사기·팔기의 예상 금액. GET ?market=<id>&side=buy|sell&qty=<n>
import { requireViewer } from "~/.server/viewer";
import type { TradeQuote } from "~/lib/types";

import type { Route } from "./+types/api.quote";

export type QuoteResponse = { ok: true; quote: TradeQuote } | { ok: false; error: string };

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const url = new URL(request.url);
  const market = url.searchParams.get("market") ?? "";
  const side = url.searchParams.get("side") === "sell" ? "sell" : "buy";
  const qty = Math.floor(Number(url.searchParams.get("qty")));
  if (!market || !Number.isFinite(qty) || qty < 1) {
    return Response.json({ ok: false, error: "수량을 넣어 주세요." } satisfies QuoteResponse, { status: 400 });
  }
  try {
    const quote = await service.quote(viewer.id, market, side, qty);
    return Response.json({ ok: true, quote } satisfies QuoteResponse, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "값을 계산하지 못했어요.";
    return Response.json({ ok: false, error: message } satisfies QuoteResponse, { status: 400 });
  }
}
