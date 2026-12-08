// S14 청약하기: 수량을 넣으면 맡길 KRW가 계산된다. 청약하면 KRW가 스마트 계약(에스크로)에 맡겨진다.
import { FileSearch } from "lucide-react";
import { useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AmountInput } from "~/components/amount-input";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { formatKRW, formatQty } from "~/components/format";
import { BottomCTA, EmptyState, ErrorText, Page } from "~/components/page";
import { ShortfallExchange } from "~/components/shortfall-exchange";
import { useT } from "~/lib/i18n";

import type { Route } from "./+types/_app.invest.ito.$itoId.subscribe";

export function meta({ data }: Route.MetaArgs) {
  return [{ title: `${data?.ito?.shopName ?? ""} 청약하기 · 부산픽` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const [ito, wallet] = await Promise.all([
    service.getIto(viewer.id, params.itoId),
    service.getWallet(viewer.id),
  ]);
  if (!ito) return data({ ito: null, wallet }, { status: 404 });
  return { ito, wallet };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { viewer, service } = await requireViewer(request);
  const form = await request.formData();
  const qty = Math.floor(Number(form.get("qty")));
  if (!Number.isFinite(qty) || qty < 1) return { ok: false as const, error: "청약 수량을 넣어 주세요." };
  const result = await service.subscribe(viewer.id, params.itoId, qty);
  if (!result.ok) return result;
  return redirect(`/invest/ito/${params.itoId}/done`);
}

const NOTES = [
  "청약금은 스마트 계약에 맡겨져요.",
  "기간마다 한 번 청약할 수 있고, 취소할 수 없어요.",
  "배정받지 못한 만큼은 배정 뒤 돌려드려요.",
  "모집이 80%에 못 미치면 발행을 취소하고 모두 돌려드려요.",
];

export default function Subscribe({ loaderData, actionData }: Route.ComponentProps) {
  const { ito, wallet } = loaderData;
  const { t } = useT();
  // 시연에서는 우선 청약으로 20개(200,000원)를 청약한다(PRD 10.3)
  const [raw, setRaw] = useState(ito?.status === "priority" ? "20" : "");
  const navigation = useNavigation();
  const submitting = navigation.state === "submitting";

  if (!ito) {
    return (
      <>
        <AppBar title={t("청약하기")} back="/invest" />
        <Page>
          <EmptyState icon={FileSearch} title={t("공고를 찾을 수 없어요")} />
        </Page>
      </>
    );
  }

  const periodName = ito.status === "priority" ? t("우선 청약") : t("일반 청약");
  const qty = Number(raw) || 0;
  const deposit = qty * ito.price;
  const shortfall = Math.max(0, deposit - wallet.krw);

  return (
    <>
      <AppBar title={t("청약하기")} back={`/invest/ito/${ito.id}`} />
      <Page className="gap-6">
        <div>
          <h2 className="text-[22px] font-bold tracking-tight">
            {t(ito.shopName)} {periodName}
          </h2>
          <p className="mt-1 text-[14px] text-muted-foreground">
            {t("공모가")} <span className="num">{formatKRW(ito.price)}</span> · {t("토큰 1개")}
          </p>
        </div>

        {!ito.canSubscribe ? (
          <EmptyState
            icon={FileSearch}
            title={t("지금은 청약할 수 없어요")}
            description={ito.disabledReason ? t(ito.disabledReason) : undefined}
            action={
              <CTAButton asChild tone="neutral" size="md">
                <Link to={`/invest/ito/${ito.id}`}>{t("공고로 돌아가기")}</Link>
              </CTAButton>
            }
          />
        ) : (
          <>
            <AmountInput
              label={t("청약 수량")}
              unit="QTY"
              value={raw}
              onChange={setRaw}
              stepper
              min={0}
              chips={[
                { label: formatQty(10), value: 10 },
                { label: formatQty(20), value: 20 },
                { label: formatQty(50), value: 50 },
                { label: formatQty(100), value: 100 },
              ]}
            />

            <div className="flex flex-col gap-2 rounded-xl bg-surface p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[14px] text-muted-foreground">{t("맡길 금액")}</span>
                <span className="num text-[22px] font-bold">{formatKRW(deposit)}</span>
              </div>
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-muted-foreground">{t("내 KRW")}</span>
                <span className="num font-semibold">{formatKRW(wallet.krw)}</span>
              </div>
            </div>

            <ShortfallExchange shortfallKrw={shortfall} usdcBalance={wallet.usdc} rate={wallet.rate} />

            <ul className="flex flex-col gap-1.5 text-[13px] leading-relaxed text-muted-foreground">
              {NOTES.map((note) => (
                <li key={note} className="flex gap-2">
                  <span aria-hidden>·</span>
                  {t(note)}
                </li>
              ))}
            </ul>

            {actionData && !actionData.ok && <ErrorText>{t(actionData.error)}</ErrorText>}

            <BottomCTA>
              <Form method="post">
                <input type="hidden" name="qty" value={raw} />
                <CTAButton
                  type="submit"
                  disabled={qty < 1 || shortfall > 0}
                  loading={submitting}
                  loadingText={t("청약금을 맡기는 중이에요")}
                >
                  {qty > 0 ? t("{amount} 맡기고 청약하기", { amount: formatKRW(deposit) }) : t("청약하기")}
                </CTAButton>
              </Form>
            </BottomCTA>
          </>
        )}
      </Page>
    </>
  );
}
