// S07 결제 금액 넣기: QR의 가게 지갑으로 가게를 알아보고, 금액을 넣는다. KRW가 모자라면 그 자리에서 환전.
import { QrCode as QrIcon } from "lucide-react";
import { useState } from "react";
import { Form, Link, redirect, useNavigation } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AmountInput } from "~/components/amount-input";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { formatKRW, shortAddress } from "~/components/format";
import { BottomCTA, EmptyState, ErrorText, Page } from "~/components/page";
import { encodeResult } from "~/components/result-param";
import { ShortfallExchange } from "~/components/shortfall-exchange";
import { useT } from "~/lib/i18n";

import type { Route } from "./+types/_app.pay.amount";

export function meta({}: Route.MetaArgs) {
  return [{ title: "결제 · 부산픽" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const qr = new URL(request.url).searchParams.get("qr") ?? "";
  const [target, wallet] = await Promise.all([
    qr ? service.resolvePayQr(qr) : Promise.resolve(null),
    service.getWallet(viewer.id),
  ]);
  return { qr, target, wallet };
}

export async function action({ request }: Route.ActionArgs) {
  const { viewer, service } = await requireViewer(request);
  const form = await request.formData();
  const qr = String(form.get("qr") ?? "");
  const amount = Math.floor(Number(form.get("amount")));
  const target = await service.resolvePayQr(qr);
  if (!target) return { ok: false as const, error: "모르는 가게예요. QR을 다시 찍어 주세요." };
  if (!Number.isFinite(amount) || amount < 1) return { ok: false as const, error: "결제 금액을 넣어 주세요." };
  const result = await service.pay(viewer.id, target.shopWallet, amount);
  if (!result.ok) return result;
  const r = encodeResult({
    placeId: target.placeId,
    shopName: target.shopName,
    amount,
    txs: result.txs,
  });
  return redirect(`/pay/done?r=${r}`);
}

export default function PayAmount({ loaderData, actionData }: Route.ComponentProps) {
  const { qr, target, wallet } = loaderData;
  const [raw, setRaw] = useState("");
  const navigation = useNavigation();
  const submitting = navigation.state === "submitting" && navigation.formData?.get("intent") === "pay";
  const { t } = useT();

  if (!target) {
    return (
      <>
        <AppBar title={t("결제")} back="/pay" />
        <Page>
          <EmptyState
            icon={QrIcon}
            title={t("모르는 QR이에요")}
            description={t("부산픽 가게의 결제 QR인지 확인해 주세요.")}
            action={
              <CTAButton asChild tone="neutral" size="md">
                <Link to="/pay">{t("다시 찍기")}</Link>
              </CTAButton>
            }
          />
        </Page>
      </>
    );
  }

  const amount = Number(raw) || 0;
  const shortfall = Math.max(0, amount - wallet.krw);

  return (
    <>
      <AppBar title={t("결제")} back="/pay" />
      <Page className="gap-6">
        <div className="rounded-xl bg-surface p-4">
          <p className="text-[13px] font-medium text-muted-foreground">{t("받는 곳")}</p>
          <p className="mt-1 text-[20px] font-bold tracking-tight">{t(target.shopName)}</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {t("가게 지갑")} <span className="font-mono">{shortAddress(target.shopWallet)}</span>
          </p>
        </div>

        <AmountInput
          label={t("결제 금액")}
          unit="KRW"
          value={raw}
          onChange={setRaw}
          chips={[
            { label: t("+1만"), value: (n) => n + 10_000 },
            { label: t("+5만"), value: (n) => n + 50_000 },
            { label: t("+10만"), value: (n) => n + 100_000 },
          ]}
          helper={t("내 {cur} {amount}", { cur: "KRW", amount: formatKRW(wallet.krw) })}
        />

        <ShortfallExchange shortfallKrw={shortfall} usdcBalance={wallet.usdc} rate={wallet.rate} />

        {actionData && !actionData.ok && <ErrorText>{t(actionData.error)}</ErrorText>}

        <BottomCTA>
          <Form method="post">
            <input type="hidden" name="intent" value="pay" />
            <input type="hidden" name="qr" value={qr} />
            <input type="hidden" name="amount" value={raw} />
            <CTAButton
              type="submit"
              disabled={amount < 1 || shortfall > 0}
              loading={submitting}
              loadingText={t("결제를 기록하는 중이에요")}
            >
              {amount > 0 ? t("{amount} 결제하기", { amount: formatKRW(amount) }) : t("결제하기")}
            </CTAButton>
          </Form>
        </BottomCTA>
      </Page>
    </>
  );
}
