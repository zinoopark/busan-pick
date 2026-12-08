// S05 환전: USDC ↔ KRW, 시연용 고정 환율, 수수료 없음.
// 이 action은 다른 화면의 "모자란 만큼 환전하기"(components/shortfall-exchange.tsx)도 fetcher로 부른다.
import { ArrowDownUp, CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useFetcher, useSearchParams } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AmountInput, type QuickChip } from "~/components/amount-input";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { CountUp } from "~/components/count-up";
import { floorUsdc, formatInt, formatKRW, formatUSDC, formatUsdcNumber } from "~/components/format";
import { BottomCTA, Page, Reveal } from "~/components/page";
import { Segmented } from "~/components/segmented";
import { TxLink, TxPending } from "~/components/tx";
import { useT } from "~/lib/i18n";

import type { Route } from "./+types/_app.wallet.exchange";

type Currency = "USDC" | "KRW";

export function meta({}: Route.MetaArgs) {
  return [{ title: "환전 · 부산픽" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const wallet = await service.getWallet(viewer.id);
  return { wallet };
}

export async function action({ request }: Route.ActionArgs) {
  const { viewer, service } = await requireViewer(request);
  const form = await request.formData();
  const from: Currency = form.get("from") === "KRW" ? "KRW" : "USDC";
  const amount = Number(form.get("amount"));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false as const, error: "바꿀 금액을 넣어 주세요.", from };
  }
  const result = await service.exchange(viewer.id, from, amount);
  return { ...result, from };
}

export default function Exchange({ loaderData }: Route.ComponentProps) {
  const { wallet } = loaderData;
  const [params] = useSearchParams();
  const [from, setFrom] = useState<Currency>(params.get("from") === "KRW" ? "KRW" : "USDC");
  const [raw, setRaw] = useState("");
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const { t } = useT();

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) setRaw("");
  }, [fetcher.state, fetcher.data]);

  const to: Currency = from === "USDC" ? "KRW" : "USDC";
  const amount = Number(raw) || 0;
  const balance = from === "USDC" ? wallet.usdc : wallet.krw;
  const over = amount > balance + 1e-9;
  const preview =
    from === "USDC" ? Math.floor(amount * wallet.rate) : floorUsdc(amount / wallet.rate);

  const chips: QuickChip[] =
    from === "USDC"
      ? [
          { label: "+10", value: (n) => n + 10 },
          { label: "+100", value: (n) => n + 100 },
          { label: t("절반"), value: floorUsdc(balance / 2) },
          { label: t("전액"), value: balance },
        ]
      : [
          { label: t("+1만"), value: (n) => n + 10_000 },
          { label: t("+10만"), value: (n) => n + 100_000 },
          { label: t("절반"), value: Math.floor(balance / 2) },
          { label: t("전액"), value: balance },
        ];

  const switchTo = (next: Currency) => {
    setFrom(next);
    setRaw("");
  };

  return (
    <>
      <AppBar title={t("환전")} back="/wallet" />
      <Page className="gap-6">
        <Segmented
          label={t("환전 방향")}
          value={from}
          onChange={switchTo}
          options={[
            { value: "USDC", label: "USDC → KRW" },
            { value: "KRW", label: "KRW → USDC" },
          ]}
        />

        <AmountInput
          label={t("바꿀 금액")}
          unit={from}
          value={raw}
          onChange={setRaw}
          max={balance}
          chips={chips}
          error={over ? t("가진 {cur}보다 많아요", { cur: from }) : undefined}
          helper={t("내 {cur} {amount}", { cur: from, amount: from === "USDC" ? formatUSDC(wallet.usdc) : formatKRW(wallet.krw) })}
        />

        <div className="flex flex-col gap-2 rounded-xl bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14px] font-medium text-muted-foreground">{t("받을 금액")}</span>
            <button
              type="button"
              onClick={() => switchTo(to)}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-background px-3 text-[13px] font-semibold text-foreground ring-1 ring-border transition-transform active:scale-95"
            >
              <ArrowDownUp aria-hidden className="size-3.5" />
              {t("방향 바꾸기")}
            </button>
          </div>
          <span className="num text-[26px] font-bold tracking-tight">
            {to === "KRW" ? formatInt(preview) : formatUsdcNumber(preview)}
            <span className="ml-1 text-[18px] font-semibold text-foreground/70">
              {to === "KRW" ? t("원").trim() : "USDC"}
            </span>
          </span>
        </div>

        <dl className="flex flex-col gap-2 text-[14px]">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{t("환율")}</dt>
            <dd className="num font-semibold">1 USDC = {formatKRW(wallet.rate)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{t("수수료")}</dt>
            <dd className="font-semibold">{t("없음")}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{t("내 USDC")}</dt>
            <dd className="num font-semibold">{formatUSDC(wallet.usdc)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{t("내 KRW")}</dt>
            <dd className="num font-semibold">{formatKRW(wallet.krw)}</dd>
          </div>
        </dl>

        {busy && (
          <Reveal>
            <TxPending variant="card" label={t("환전을 기록하는 중이에요")} />
          </Reveal>
        )}
        {result && result.ok && (
          <Reveal role="status" className="flex flex-col gap-2 rounded-xl bg-brand-soft p-4">
            <p className="flex items-center gap-2 text-[15px] font-bold">
              <CircleCheck aria-hidden className="size-5 shrink-0 text-brand" />
              {result.from === "USDC" ? (
                <span>
                  {t("{amount}을 받았어요").split("{amount}")[0]}
                  <CountUp value={result.received} from={0} format={formatKRW} />
                  {t("{amount}을 받았어요").split("{amount}")[1]}
                </span>
              ) : (
                <span>
                  {t("{amount}를 받았어요").split("{amount}")[0]}
                  <CountUp value={result.received} from={0} format={formatUSDC} />
                  {t("{amount}를 받았어요").split("{amount}")[1]}
                </span>
              )}
            </p>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] text-muted-foreground">
                {t("지금 {cur}", { cur: result.from === "USDC" ? "KRW" : "USDC" })}{" "}
                {result.from === "USDC" ? (
                  <CountUp
                    value={wallet.krw}
                    from={wallet.krw - result.received}
                    memoryKey="wallet-krw"
                    format={formatKRW}
                    className="font-semibold text-foreground"
                  />
                ) : (
                  <CountUp
                    value={wallet.usdc}
                    from={wallet.usdc - result.received}
                    memoryKey="wallet-usdc"
                    format={formatUSDC}
                    className="font-semibold text-foreground"
                  />
                )}
              </span>
              {result.txs[0] && <TxLink tx={result.txs[0]} />}
            </div>
          </Reveal>
        )}
        {result && !result.ok && (
          <p role="alert" className="text-[13px] font-medium text-destructive">
            {t(result.error)}
          </p>
        )}

        <BottomCTA>
          <fetcher.Form method="post">
            <input type="hidden" name="from" value={from} />
            <input type="hidden" name="amount" value={raw} />
            <CTAButton
              type="submit"
              disabled={amount <= 0 || over}
              loading={busy}
              loadingText={t("환전하는 중이에요")}
            >
              {t("환전하기")}
            </CTAButton>
          </fetcher.Form>
        </BottomCTA>
      </Page>
    </>
  );
}
