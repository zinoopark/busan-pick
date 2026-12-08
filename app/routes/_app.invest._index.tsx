// S11 투자: ITO 목록 / S12 투자: 마켓 목록. ?tab=market 이면 마켓.
import { BadgeCheck, ChevronRight, Store } from "lucide-react";
import { Link } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { formatKRW, formatPct } from "~/components/format";
import { EmptyState, Page, Section } from "~/components/page";
import { Segmented } from "~/components/segmented";
import { ItoStatusChip, ProgressBar, Tag } from "~/components/status";
import { TokenRow } from "~/components/token-row";
import { useT } from "~/lib/i18n";
import type { ItoListItem, MarketItem } from "~/lib/types";

import type { Route } from "./+types/_app.invest._index";

type Tab = "ito" | "market";

export function meta({ data }: Route.MetaArgs) {
  return [{ title: `${data?.tab === "market" ? "마켓" : "ITO"} · 투자 · 부산픽` }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const tab: Tab = new URL(request.url).searchParams.get("tab") === "market" ? "market" : "ito";
  const itos: ItoListItem[] = tab === "ito" ? await service.listItos(viewer.id) : [];
  const markets: MarketItem[] = tab === "market" ? await service.listMarket(viewer.id) : [];
  return { tab, itos, markets };
}

export default function Invest({ loaderData }: Route.ComponentProps) {
  const { tab, itos, markets } = loaderData;
  const { t } = useT();
  const open = itos.filter((i) => i.status === "priority" || i.status === "general" || i.status === "settling");
  const closed = itos.filter((i) => i.status === "listed" || i.status === "cancelled");

  return (
    <>
      <AppBar title={t("투자")} large />
      <Page className="gap-6">
        <Segmented
          label={t("투자 메뉴")}
          value={tab}
          options={[
            { value: "ito", label: "ITO", to: "/invest" },
            { value: "market", label: t("마켓"), to: "/invest?tab=market" },
          ]}
        />

        {tab === "ito" ? (
          <>
            <p className="-mt-2 text-[13px] leading-relaxed text-muted-foreground">
              {t("ITO는 부산 가게의 토큰증권을 관광객에게 공모하는 거예요. 좋아요를 먼저 누른 사람은 우선 청약을 해요.")}
            </p>
            <Section title={t("청약 중")}>
              {open.length === 0 ? (
                <EmptyState icon={Store} title={t("지금 청약 중인 ITO가 없어요")} />
              ) : (
                <ul className="stagger flex flex-col gap-3">
                  {open.map((ito) => (
                    <li key={ito.id}>
                      <ItoCard ito={ito} />
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            {closed.length > 0 && (
              <Section title={t("끝난 공모")}>
                <ul className="stagger flex flex-col gap-3">
                  {closed.map((ito) => (
                    <li key={ito.id}>
                      <ItoCard ito={ito} />
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </>
        ) : (
          <>
            <ul className="stagger -mt-2">
              {markets.map((m) => (
                <li key={m.id}>
                  <TokenRow item={m} />
                </li>
              ))}
            </ul>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              {t("값은 원, 오르내림은 공모가(묶음 상품은 기준가) 대비예요. 마켓은 AMM 방식의 DEX이고 거래 수수료는 0.3%예요.")}
            </p>
          </>
        )}
      </Page>
    </>
  );
}

function progressLabel(status: ItoListItem["status"]) {
  if (status === "priority") return "우선 청약 진행률";
  if (status === "general") return "청약 진행률";
  if (status === "settling") return "청약 마감, 배정 중";
  if (status === "listed") return "청약 마감, 상장 완료";
  return "발행 취소";
}

function ItoCard({ ito }: { ito: ItoListItem }) {
  const { t } = useT();
  return (
    <Link
      to={`/invest/ito/${ito.id}`}
      className="flex flex-col gap-3 rounded-xl bg-surface p-4 transition-colors active:bg-muted"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[17px] font-bold tracking-tight">{t(ito.shopName)}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {t(ito.category)} · {t("공모가")} <span className="num">{formatKRW(ito.price)}</span>
          </p>
        </div>
        <ItoStatusChip status={ito.status} />
      </div>
      <ProgressBar
        value={ito.progressPct}
        label={t(progressLabel(ito.status))}
        detail={formatPct(ito.progressPct).replace("+", "")}
      />
      <div className="flex items-center justify-between">
        {ito.eligible ? (
          <Tag tone="brand" className="gap-1">
            <BadgeCheck aria-hidden className="size-3" />
            {t("나는 우선 청약 대상")}
          </Tag>
        ) : (
          <span />
        )}
        <span className="inline-flex items-center text-[13px] font-semibold text-muted-foreground">
          {t("공고 보기")}
          <ChevronRight aria-hidden className="size-4" />
        </span>
      </div>
    </Link>
  );
}
