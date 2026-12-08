// S13 ITO 공고: 공모 조건, 기간 순서와 지금 기간(달력 날짜 없음), 발행 조건, 유동성 공급, 진행률,
// 우선 청약 대상인지, 내 청약과 배정 결과(PRD 5.4).
import { BadgeCheck, CircleAlert, FileSearch, Info } from "lucide-react";
import { data, Link } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { formatInt, formatKoreanWon, formatKRW, formatPct, formatQty } from "~/components/format";
import { BottomCTA, EmptyState, KeyValueList, Page, Section } from "~/components/page";
import {
  ItoStatusChip,
  LIQUIDITY_LABEL,
  PeriodSteps,
  periodLabel,
  ProgressBar,
} from "~/components/status";
import { TxList } from "~/components/tx";
import { useT } from "~/lib/i18n";
import type { ItoNotice } from "~/lib/types";

import type { Route } from "./+types/_app.invest.ito.$itoId._index";

export function meta({ data }: Route.MetaArgs) {
  return [{ title: `${data?.ito?.shopName ?? "ITO"} 공고 · 부산픽` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const ito = await service.getIto(viewer.id, params.itoId);
  if (!ito) return data({ ito: null }, { status: 404 });
  return { ito };
}

export default function ItoNoticePage({ loaderData }: Route.ComponentProps) {
  const { ito } = loaderData;
  const { t } = useT();
  if (!ito) {
    return (
      <>
        <AppBar title={t("ITO 공고")} back="/invest" />
        <Page>
          <EmptyState
            icon={FileSearch}
            title={t("공고를 찾을 수 없어요")}
            description={t("처음으로 돌아가면 이재모피자 공고가 새로 만들어져요.")}
            action={
              <CTAButton asChild tone="neutral" size="md">
                <Link to="/invest">{t("ITO 목록으로")}</Link>
              </CTAButton>
            }
          />
        </Page>
      </>
    );
  }

  return (
    <>
      <AppBar title={t("ITO 공고")} back="/invest" />
      <Page className="gap-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[24px] leading-tight font-bold tracking-tight">{t(ito.shopName)}</h2>
            <p className="mt-1 text-[14px] text-muted-foreground">
              {t(ito.securityType)} · {t("공모가")} <span className="num">{formatKRW(ito.price)}</span>
            </p>
          </div>
          <ItoStatusChip status={ito.status} />
        </div>

        <PeriodSteps status={ito.status} />

        {ito.status === "cancelled" && (
          <div role="status" className="flex gap-2 rounded-xl bg-destructive/10 p-4 text-[14px] text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t("모집이 발행 조건(80%)에 못 미쳐 발행을 취소했어요. 청약금은 모두 돌려드렸어요.")}
          </div>
        )}

        <ProgressSection ito={ito} />

        <EligibilityCard ito={ito} />

        <Section title={t("공모 조건")}>
          <KeyValueList
            items={[
              { label: t("증권 종류"), value: t(ito.securityType) },
              { label: t("공모가"), value: `${formatKRW(ito.price)}`, sub: t("토큰 1개") },
              {
                label: t("발행 수량"),
                value: formatQty(ito.totalSupply),
                sub: t("청약 {offer} + 유동성 {liquidity}", {
                  offer: formatQty(ito.offerQty),
                  liquidity: formatQty(ito.liquidityQty),
                }),
              },
              { label: t("청약 모집"), value: formatKoreanWon(ito.offerQty * ito.price) },
              {
                label: t("우선 청약 몫"),
                value: formatQty(ito.priorityQty),
                sub: t("청약 물량의 {pct}%", { pct: Math.round((ito.priorityQty / ito.offerQty) * 100) }),
              },
              { label: t("발행 조건"), value: t("모집 예정액의 {pct}% 이상", { pct: ito.minRaisePct }) },
              {
                label: t("상장 뒤 유동성 공급"),
                value: t(LIQUIDITY_LABEL[ito.liquidityMethod]),
                sub: t("토큰 {qty} + {amount}", {
                  qty: formatQty(ito.liquidityQty),
                  amount: formatKoreanWon(ito.liquidityQty * ito.price),
                }),
              },
            ]}
          />
        </Section>

        <MySubscriptions ito={ito} />

        <BottomCTA className="flex flex-col gap-2">
          <NoticeActions ito={ito} />
        </BottomCTA>
      </Page>
    </>
  );
}

function ProgressSection({ ito }: { ito: ItoNotice }) {
  const { t } = useT();
  const priority = ito.status === "priority";
  const denominator = priority ? ito.priorityQty : ito.offerQty;
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface p-4">
      <p className="text-[14px] font-semibold">{priority ? t("우선 청약 진행률") : t("청약 진행률")}</p>
      <ProgressBar
        value={ito.progressPct}
        label={
          <span className="num">
            {priority ? t("우선 청약") : t("청약")} {formatInt(ito.subscribedQty)} / {formatQty(denominator)}
          </span>
        }
        detail={formatPct(ito.progressPct).replace("+", "")}
      />
    </div>
  );
}

function EligibilityCard({ ito }: { ito: ItoNotice }) {
  const { t } = useT();
  if (ito.eligible) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-brand-soft px-4 py-3.5">
        <BadgeCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-brand" />
        <div>
          <p className="text-[15px] font-bold">{t("나는 우선 청약 대상이에요")}</p>
          <p className="text-[13px] text-muted-foreground">{t("ITO 제안 전에 좋아요를 눌렀어요")}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3 rounded-xl bg-surface px-4 py-3.5">
      <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
      <div>
        <p className="text-[15px] font-bold">{t("우선 청약 대상이 아니에요")}</p>
        <p className="text-[13px] text-muted-foreground">
          {t("ITO 제안 전에 좋아요를 누른 사람만 우선 청약해요. 일반 청약은 누구나 할 수 있어요.")}
        </p>
      </div>
    </div>
  );
}

function MySubscriptions({ ito }: { ito: ItoNotice }) {
  const { t } = useT();
  return (
    <Section title={t("내 청약")}>
      {ito.my.length === 0 ? (
        <p className="text-[14px] text-muted-foreground">{t("아직 청약하지 않았어요.")}</p>
      ) : (
        <ul className="stagger flex flex-col gap-3">
          {ito.my.map((sub, i) => (
            <li key={i} className="flex flex-col gap-1 rounded-xl bg-surface p-4">
              <div className="flex items-center justify-between">
                <p className="text-[15px] font-bold">{t(periodLabel(sub.period))}</p>
                <span className="text-[13px] font-semibold text-muted-foreground">
                  {sub.allocated === undefined ? t("배정 기다리는 중") : t("배정 끝")}
                </span>
              </div>
              <KeyValueList
                items={[
                  { label: t("청약"), value: `${formatQty(sub.qty)} · ${formatKRW(sub.deposit)}` },
                  ...(sub.allocated !== undefined
                    ? [
                        { label: t("배정"), value: formatQty(sub.allocated) },
                        { label: t("돌려받은 돈"), value: formatKRW(sub.refunded ?? 0) },
                      ]
                    : []),
                ]}
              />
              <TxList txs={sub.txs} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function NoticeActions({ ito }: { ito: ItoNotice }) {
  const { t } = useT();
  const hasAllocation = ito.my.some((s) => s.allocated !== undefined);
  if (ito.status === "listed") {
    return (
      <div className="grid grid-cols-2 gap-2">
        <CTAButton asChild tone="neutral">
          <Link to={`/invest/ito/${ito.id}/done`}>{hasAllocation ? t("배정 결과") : t("내 청약")}</Link>
        </CTAButton>
        <CTAButton asChild disabled={!ito.marketId}>
          <Link to={ito.marketId ? `/invest/market/${ito.marketId}` : "/invest?tab=market"}>{t("마켓에서 보기")}</Link>
        </CTAButton>
      </div>
    );
  }
  if (ito.canSubscribe) {
    return (
      <CTAButton asChild>
        <Link to={`/invest/ito/${ito.id}/subscribe`}>
          {ito.status === "priority" ? t("우선 청약하기") : t("청약하기")}
        </Link>
      </CTAButton>
    );
  }
  return (
    <>
      {ito.disabledReason && (
        <p className="rounded-lg bg-surface px-3 py-2 text-center text-[13px] text-muted-foreground">
          {t(ito.disabledReason)}
        </p>
      )}
      <CTAButton disabled>{ito.status === "priority" ? t("우선 청약하기") : t("청약하기")}</CTAButton>
    </>
  );
}
