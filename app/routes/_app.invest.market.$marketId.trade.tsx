// S17 사기·팔기: 가게 토큰(S16)이나 묶음 상품(S18) 화면 위에 뜨는 시트. 확인 전에 수량과 예상 금액(수수료 포함)을 보인다.
import { LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Form, redirect, useFetcher, useNavigate, useNavigation } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AmountInput, type QuickChip } from "~/components/amount-input";
import { CTAButton } from "~/components/buttons";
import { formatKRW, formatQty } from "~/components/format";
import { ErrorText } from "~/components/page";
import { encodeResult } from "~/components/result-param";
import { Segmented } from "~/components/segmented";
import { ShortfallExchange } from "~/components/shortfall-exchange";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "~/components/ui/drawer";
import type { TradeQuote, TradeSide } from "~/lib/types";

import type { QuoteResponse } from "./api.quote";
import type { Route } from "./+types/_app.invest.market.$marketId.trade";

export async function loader({ request, params }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const side: TradeSide = new URL(request.url).searchParams.get("side") === "sell" ? "sell" : "buy";
  const [item, wallet] = await Promise.all([
    service.getMarketItem(viewer.id, params.marketId),
    service.getWallet(viewer.id),
  ]);
  if (!item) throw redirect("/invest?tab=market");
  const initialQty = side === "buy" ? 5 : Math.min(1, item.holding);
  const quote = initialQty > 0 ? await service.quote(viewer.id, item.id, side, initialQty) : null;
  return { side, item, wallet, initialQty, quote };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { viewer, service } = await requireViewer(request);
  const form = await request.formData();
  const side: TradeSide = form.get("side") === "sell" ? "sell" : "buy";
  const qty = Math.floor(Number(form.get("qty")));
  if (!Number.isFinite(qty) || qty < 1) return { ok: false as const, error: "수량을 넣어 주세요." };
  const item = await service.getMarketItem(viewer.id, params.marketId);
  if (!item) return { ok: false as const, error: "마켓에 없는 상품이에요." };
  const result = await service.trade(viewer.id, item.id, side, qty);
  if (!result.ok) return result;
  const r = encodeResult({ name: item.name, kind: item.kind, quote: result.quote, txs: result.txs });
  return redirect(`/invest/market/${item.id}/done?r=${r}`);
}

const TOO_BIG = Number.MAX_SAFE_INTEGER / 2;

export default function TradeSheet({ loaderData, actionData }: Route.ComponentProps) {
  const { side, item, wallet, initialQty, quote: initialQuote } = loaderData;
  const navigate = useNavigate();
  const navigation = useNavigation();
  const submitting = navigation.state === "submitting" && navigation.formData?.get("intent") === "trade";
  const [raw, setRaw] = useState(initialQty > 0 ? String(initialQty) : "");
  const quoteFetcher = useFetcher<QuoteResponse>();

  // 사기 ↔ 팔기를 바꾸면 수량을 처음 값으로
  const lastSide = useRef(side);
  useEffect(() => {
    if (lastSide.current !== side) {
      lastSide.current = side;
      setRaw(initialQty > 0 ? String(initialQty) : "");
    }
  }, [side, initialQty]);

  const qty = Number(raw) || 0;
  const fetched = quoteFetcher.data?.ok ? quoteFetcher.data.quote : null;
  const quote: TradeQuote | null =
    [fetched, initialQuote].find((q) => q && q.qty === qty && q.side === side) ?? null;

  useEffect(() => {
    if (qty < 1 || (initialQuote && initialQuote.qty === qty && initialQuote.side === side)) return;
    const id = window.setTimeout(() => {
      quoteFetcher.load(`/api/quote?market=${encodeURIComponent(item.id)}&side=${side}&qty=${qty}`);
    }, 200);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qty, side, item.id]);

  const overHolding = side === "sell" && qty > item.holding;
  const tooBig = side === "buy" && !!quote && quote.krw >= TOO_BIG;
  const shortfall = side === "buy" && quote && !tooBig ? Math.max(0, quote.krw - wallet.krw) : 0;
  const close = () =>
    navigate(`/invest/market/${item.id}`, { replace: true, preventScrollReset: true });

  const chips: QuickChip[] =
    side === "buy"
      ? [
          { label: "1개", value: 1 },
          { label: "5개", value: 5 },
          { label: "10개", value: 10 },
          { label: "20개", value: 20 },
        ]
      : [
          { label: "1개", value: 1 },
          { label: "5개", value: 5 },
          { label: "절반", value: Math.floor(item.holding / 2) },
          { label: "전부", value: item.holding },
        ];

  return (
    <Drawer open onOpenChange={(open) => !open && close()}>
      <DrawerContent className="mx-auto w-full max-w-[430px]">
        <DrawerHeader className="px-5 pt-3 pb-2 text-left">
          <DrawerTitle className="text-[19px] font-bold">{item.name}</DrawerTitle>
          <DrawerDescription className="num">
            지금 값 {formatKRW(item.price)} · 거래 수수료 {item.feePct}%
          </DrawerDescription>
        </DrawerHeader>
        <div className="flex flex-col gap-5 overflow-y-auto px-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <Segmented
            label="사기 또는 팔기"
            value={side}
            options={[
              { value: "buy", label: "사기", to: "?side=buy" },
              { value: "sell", label: "팔기", to: "?side=sell" },
            ]}
          />

          <AmountInput
            label={side === "buy" ? "살 수량" : "팔 수량"}
            unit="QTY"
            value={raw}
            onChange={setRaw}
            stepper
            min={0}
            max={side === "sell" ? item.holding : undefined}
            chips={chips}
            error={overHolding ? "가진 수량보다 많이 팔 수 없어요" : tooBig ? "풀에 있는 수량보다 많아요" : undefined}
            helper={side === "sell" ? `내 보유 ${formatQty(item.holding)}` : undefined}
          />

          <div className="flex flex-col gap-2 rounded-xl bg-surface p-4 text-[14px]" aria-live="polite">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-muted-foreground">{side === "buy" ? "예상 금액" : "받을 금액"}</span>
              <span className="num text-[20px] font-bold">
                {quote && !tooBig ? (
                  `약 ${formatKRW(quote.krw)}`
                ) : qty >= 1 && !tooBig ? (
                  <LoaderCircle aria-label="계산하는 중" className="size-5 animate-spin text-muted-foreground" />
                ) : (
                  "—"
                )}
              </span>
            </div>
            <Row label="수수료(0.3%) 포함" value={quote && !tooBig ? formatKRW(quote.fee) : "—"} />
            <Row
              label="거래 뒤 값"
              value={quote && !tooBig ? `${formatKRW(quote.price)} → ${formatKRW(quote.priceAfter)}` : "—"}
            />
            <Row
              label={side === "buy" ? "내 KRW" : "내 보유"}
              value={side === "buy" ? formatKRW(wallet.krw) : formatQty(item.holding)}
            />
          </div>

          {side === "buy" && (
            <ShortfallExchange shortfallKrw={shortfall} usdcBalance={wallet.usdc} rate={wallet.rate} />
          )}

          {actionData && !actionData.ok && <ErrorText>{actionData.error}</ErrorText>}

          <Form method="post" preventScrollReset>
            <input type="hidden" name="intent" value="trade" />
            <input type="hidden" name="side" value={side} />
            <input type="hidden" name="qty" value={raw} />
            <CTAButton
              type="submit"
              disabled={qty < 1 || !quote || overHolding || tooBig || shortfall > 0}
              loading={submitting}
              loadingText="거래를 기록하는 중이에요"
            >
              {side === "buy" ? "사기" : "팔기"}
            </CTAButton>
          </Form>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <span className="num font-semibold">{value}</span>
    </div>
  );
}
