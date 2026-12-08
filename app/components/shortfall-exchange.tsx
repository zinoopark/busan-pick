// KRW가 모자랄 때 그 자리에서 모자란 만큼 환전(PRD 5.2 결제, 청약과 마켓 매수에도 쓴다).
// /wallet/exchange의 action을 fetcher로 부른다. 끝나면 지금 화면의 loader가 다시 돌아 잔액이 바뀐다.
import { ArrowLeftRight, CircleCheck } from "lucide-react";
import { Link, useFetcher } from "react-router";

import { useT } from "~/lib/i18n";
import type { ActionResult } from "~/lib/types";
import { cn } from "~/lib/utils";

import { CTAButton } from "./buttons";
import { formatKRW, formatUSDC } from "./format";
import { TxLink } from "./tx";

/** 모자란 KRW를 채우는 데 드는 USDC(소수 둘째 자리 올림) */
export function usdcFor(krw: number, rate: number) {
  return Math.ceil((krw / rate) * 100) / 100;
}

export function ShortfallExchange({
  shortfallKrw,
  usdcBalance,
  rate,
  className,
}: {
  shortfallKrw: number;
  usdcBalance: number;
  rate: number;
  className?: string;
}) {
  const fetcher = useFetcher<ActionResult<{ received: number }>>({ key: "shortfall-exchange" });
  const busy = fetcher.state !== "idle";
  const result = fetcher.data;
  const usdc = usdcFor(shortfallKrw, rate);
  const canCover = usdc <= usdcBalance + 1e-9;
  const { t } = useT();
  const [shortPre, shortPost] = t("KRW가 {amount} 모자라요").split("{amount}");
  const [topupPre, topupPost] = t("USDC도 모자라요. {link}으로 USDC를 먼저 받아 주세요.").split("{link}");
  const [gotPre, gotPost] = t("{amount}으로 바꿨어요").split("{amount}");

  if (shortfallKrw <= 0 && !(result && result.ok)) return null;

  return (
    <div className={cn("flex flex-col gap-3 rounded-xl bg-surface p-4", className)}>
      {shortfallKrw > 0 && (
        <>
          <p className="text-[14px] font-semibold">
            {shortPre}
            <span className="num text-destructive">{formatKRW(shortfallKrw)}</span>
            {shortPost}
          </p>
          {canCover ? (
            <fetcher.Form method="post" action="/wallet/exchange">
              <input type="hidden" name="from" value="USDC" />
              <input type="hidden" name="amount" value={usdc} />
              <CTAButton
                type="submit"
                tone="secondary"
                size="md"
                loading={busy}
                loadingText={t("환전하는 중이에요")}
              >
                <ArrowLeftRight aria-hidden className="size-4" />
                {t("모자란 만큼 환전하기 ({amount})", { amount: formatUSDC(usdc) })}
              </CTAButton>
            </fetcher.Form>
          ) : (
            <p className="text-[13px] text-muted-foreground">
              {topupPre}
              <Link to="/wallet/receive" className="font-semibold text-brand underline-offset-4 hover:underline">
                {t("시연용 충전")}
              </Link>
              {topupPost}
            </p>
          )}
        </>
      )}
      {result && !busy && (
        result.ok ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CircleCheck aria-hidden className="size-4 text-brand" />
              <span>
                {gotPre}
                <span className="num">{formatKRW(result.received)}</span>
                {gotPost}
              </span>
            </span>
            {result.txs[0] && <TxLink tx={result.txs[0]} />}
          </div>
        ) : (
          <p role="alert" className="text-[13px] font-medium text-destructive">
            {t(result.error)}
          </p>
        )
      )}
    </div>
  );
}
