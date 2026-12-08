// S19 거래 완료: 결과와 "검증 기록 보기". 떠나는 장면이면 남은 KRW를 USDC로 바꾸러 간다(S05).
import { ArrowLeftRight } from "lucide-react";
import { Link, redirect } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { formatKRW, formatQty } from "~/components/format";
import { BottomCTA, KeyValueList, Page, ResultHero } from "~/components/page";
import { decodeResult, isTxList } from "~/components/result-param";
import { TxLink } from "~/components/tx";
import { useT } from "~/lib/i18n";
import type { TradeQuote, Tx } from "~/lib/types";

import type { Route } from "./+types/_app.invest.market.$marketId_.done";

type TradeResult = { name: string; kind: "shop" | "bundle"; quote: TradeQuote; txs: Tx[] };

function isTradeResult(v: unknown): v is TradeResult {
  const r = v as Partial<TradeResult> | null;
  const q = r?.quote as Partial<TradeQuote> | undefined;
  return (
    !!r &&
    typeof r.name === "string" &&
    (r.kind === "shop" || r.kind === "bundle") &&
    !!q &&
    (q.side === "buy" || q.side === "sell") &&
    ["qty", "krw", "fee", "price", "priceAfter"].every(
      (k) => typeof (q as Record<string, unknown>)[k] === "number",
    ) &&
    isTxList(r.txs)
  );
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "거래 완료 · 부산픽" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireViewer(request);
  const result = decodeResult(new URL(request.url).searchParams.get("r"), isTradeResult);
  if (!result) throw redirect(`/invest/market/${params.marketId}`);
  return { result, marketId: params.marketId };
}

export default function TradeDone({ loaderData }: Route.ComponentProps) {
  const { result, marketId } = loaderData;
  const { quote } = result;
  const { t } = useT();
  const bought = quote.side === "buy";
  return (
    <>
      <AppBar title={t("거래 완료")} />
      <Page className="gap-6">
        <ResultHero
          title={t(bought ? "{name} {qty}를 샀어요" : "{name} {qty}를 팔았어요", {
            name: t(result.name),
            qty: formatQty(quote.qty),
          })}
          description={t("{amount} · 수수료 {fee} 포함", { amount: formatKRW(quote.krw), fee: formatKRW(quote.fee) })}
        >
          <div className="mt-4 flex flex-col items-center gap-1">
            {result.txs.map((tx) => (
              <TxLink key={tx.signature} tx={tx} />
            ))}
          </div>
        </ResultHero>

        <div className="rounded-xl bg-surface px-4 py-1">
          <KeyValueList
            items={[
              { label: t(bought ? "낸 금액" : "받은 금액"), value: formatKRW(quote.krw) },
              { label: t("거래 전 값"), value: formatKRW(quote.price) },
              { label: t("거래 뒤 값"), value: formatKRW(quote.priceAfter) },
            ]}
          />
        </div>

        <Link
          to="/wallet/exchange?from=KRW"
          className="flex items-center gap-3 rounded-xl border border-dashed border-border px-4 py-3.5 transition-colors active:bg-surface"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <ArrowLeftRight aria-hidden className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold">{t("떠나기 전이라면")}</span>
            <span className="block text-[13px] text-muted-foreground">{t("남은 KRW를 USDC로 바꿔 둘 수 있어요")}</span>
          </span>
        </Link>

        <BottomCTA className="grid grid-cols-2 gap-2">
          <CTAButton asChild tone="neutral">
            <Link to={marketId ? "/invest?tab=market" : "/invest"}>{t("마켓으로")}</Link>
          </CTAButton>
          <CTAButton asChild>
            <Link to="/me">{t("내 자산 보기")}</Link>
          </CTAButton>
        </BottomCTA>
      </Page>
    </>
  );
}
