// S17 매수·매도: 가게 토큰(S16)이나 묶음 상품(S18) 화면 위에 뜨는 시트. 확인 전에 수량과 예상 금액(수수료 포함)을 보인다.
import { LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Form, redirect, useFetcher, useNavigate, useNavigation } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AmountInput, type QuickChip } from "~/components/amount-input";
import { BottomSheet } from "~/components/bottom-sheet";
import { CTAButton } from "~/components/buttons";
import { formatKRW, formatQty } from "~/components/format";
import { ErrorText } from "~/components/page";
import { encodeResult } from "~/components/result-param";
import { Segmented } from "~/components/segmented";
import { ShortfallExchange } from "~/components/shortfall-exchange";
import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";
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
  const { t } = useT();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const submitting = navigation.state === "submitting" && navigation.formData?.get("intent") === "trade";
  const [raw, setRaw] = useState(initialQty > 0 ? String(initialQty) : "");
  const quoteFetcher = useFetcher<QuoteResponse>();

  // 매수 ↔ 매도를 바꾸면 수량을 처음 값으로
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
  // 수량을 바꾸면 새 견적이 올 때까지 직전 견적을 흐리게 보여 준다. 비우면 "모자라요" 상자와 줄이 사라졌다 생겨
  // 아래에서 올라온 시트의 높이가 바뀌고, 그만큼 −·+ 버튼이 위아래로 움직여 연달아 누르기 어렵다.
  const [lastQuote, setLastQuote] = useState(quote);
  if (quote && quote !== lastQuote) setLastQuote(quote);
  const shown = quote ?? (qty >= 1 && lastQuote?.side === side ? lastQuote : null);
  const stale = !quote && !!shown;

  useEffect(() => {
    if (qty < 1 || (initialQuote && initialQuote.qty === qty && initialQuote.side === side)) return;
    const id = window.setTimeout(() => {
      quoteFetcher.load(`/api/quote?market=${encodeURIComponent(item.id)}&side=${side}&qty=${qty}`);
    }, 200);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qty, side, item.id]);

  const overHolding = side === "sell" && qty > item.holding;
  const tooBig = side === "buy" && !!shown && shown.krw >= TOO_BIG;
  const shortfall = side === "buy" && shown && !tooBig ? Math.max(0, shown.krw - wallet.krw) : 0;
  const close = () =>
    navigate(`/invest/market/${item.id}`, { replace: true, preventScrollReset: true });

  const chips: QuickChip[] =
    side === "buy"
      ? [
          { label: formatQty(1), value: 1 },
          { label: formatQty(5), value: 5 },
          { label: formatQty(10), value: 10 },
          { label: formatQty(20), value: 20 },
        ]
      : [
          { label: formatQty(1), value: 1 },
          { label: formatQty(5), value: 5 },
          { label: t("절반"), value: Math.floor(item.holding / 2) },
          { label: t("전부"), value: item.holding },
        ];

  return (
    <BottomSheet
      open
      onOpenChange={(open) => !open && close()}
      // 매수·매도를 바꾸거나 "모자라요" 상자가 생겨도 시트가 움직이지 않게 가장 긴 경우(매수 + 모자라요, 약 687px)에 높이를 고정한다.
      // 화면이 낮으면 88dvh까지만, 넘치는 내용은 시트 안에서 스크롤.
      className="h-[min(88dvh,43rem)]"
      title={t(item.name)}
      description={
        <span className="num">
          {t("지금 값 {price} · 거래 수수료 {fee}%", { price: formatKRW(item.price), fee: item.feePct })}
        </span>
      }
    >
      <div className="flex flex-1 flex-col gap-5 pt-1">
        <Segmented
          label={t("매수 또는 매도")}
          value={side}
          options={[
            { value: "buy", label: t("매수"), to: "?side=buy" },
            { value: "sell", label: t("매도"), to: "?side=sell" },
          ]}
        />

        <AmountInput
          label={t(side === "buy" ? "매수 수량" : "매도 수량")}
          unit="QTY"
          value={raw}
          onChange={setRaw}
          stepper
          min={0}
          max={side === "sell" ? item.holding : undefined}
          chips={chips}
          error={overHolding ? t("가진 수량보다 많이 팔 수 없어요") : tooBig ? t("풀에 있는 수량보다 많아요") : undefined}
          helper={side === "sell" ? t("내 보유 {qty}", { qty: formatQty(item.holding) }) : undefined}
        />

        <div className="flex flex-col gap-2 rounded-xl bg-surface p-4 text-[14px]" aria-live="polite">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground">{t(side === "buy" ? "예상 금액" : "받을 금액")}</span>
            <span
              className={cn(
                "num inline-flex h-7 items-center text-[20px] font-bold transition-opacity",
                stale && "opacity-50",
              )}
            >
              {shown && !tooBig ? (
                t("약 {amount}", { amount: formatKRW(shown.krw) })
              ) : qty >= 1 && !tooBig ? (
                <LoaderCircle aria-label={t("계산하는 중")} className="size-5 animate-spin text-muted-foreground" />
              ) : (
                "—"
              )}
            </span>
          </div>
          <Row label={t("수수료(0.3%) 포함")} value={shown && !tooBig ? formatKRW(shown.fee) : "—"} stale={stale} />
          <Row
            label={t("거래 뒤 값")}
            value={shown && !tooBig ? `${formatKRW(shown.price)} → ${formatKRW(shown.priceAfter)}` : "—"}
            stale={stale}
          />
          <Row
            label={t(side === "buy" ? "내 KRW" : "내 보유")}
            value={side === "buy" ? formatKRW(wallet.krw) : formatQty(item.holding)}
          />
        </div>

        {side === "buy" && (
          <ShortfallExchange shortfallKrw={shortfall} usdcBalance={wallet.usdc} rate={wallet.rate} />
        )}

        {actionData && !actionData.ok && <ErrorText>{t(actionData.error)}</ErrorText>}

        <Form method="post" preventScrollReset className="mt-auto">
          <input type="hidden" name="intent" value="trade" />
          <input type="hidden" name="side" value={side} />
          <input type="hidden" name="qty" value={raw} />
          <CTAButton
            type="submit"
            disabled={qty < 1 || !quote || overHolding || tooBig || shortfall > 0}
            loading={submitting}
            loadingText={t("거래를 기록하는 중이에요")}
          >
            {t(side === "buy" ? "매수" : "매도")}
          </CTAButton>
        </Form>
      </div>
    </BottomSheet>
  );
}

function Row({ label, value, stale = false }: { label: string; value: string; stale?: boolean }) {
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("num font-semibold transition-opacity", stale && "opacity-50")}>{value}</span>
    </div>
  );
}
