// S20 내 자산: 보유한 가게 토큰과 묶음 상품(수량, 산 값, 지금 값, 평가액, 수익률)과 받은 배당. 시연의 마지막 장면.
import { ChartPie, ChevronRight, Gift } from "lucide-react";
import { Link } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { CountUp } from "~/components/count-up";
import { formatKRW, formatQty, formatUSDC } from "~/components/format";
import { BigBalance, PriceChange } from "~/components/money";
import { EmptyState, KeyValueList, Page, Section } from "~/components/page";
import { Tag } from "~/components/status";
import { TokenAvatar } from "~/components/token-row";
import { TxLink } from "~/components/tx";
import { useT } from "~/lib/i18n";
import type { DividendRecord, Holding } from "~/lib/types";

import type { Route } from "./+types/_app.me";

export function meta({}: Route.MetaArgs) {
  return [{ title: "내 자산 · 부산픽" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const [portfolio, wallet] = await Promise.all([
    service.getPortfolio(viewer.id),
    service.getWallet(viewer.id),
  ]);
  return { portfolio, wallet };
}

export default function Me({ loaderData }: Route.ComponentProps) {
  const { portfolio, wallet } = loaderData;
  const { t } = useT();
  return (
    <>
      <AppBar title={t("내 자산")} large />
      <Page className="gap-7">
        <div className="rounded-xl bg-surface p-5">
          <BigBalance
            label={t("보유 증권 평가액")}
            value={portfolio.totalValue}
            unit="KRW"
            size="xl"
            animate={{ memoryKey: "me-total", duration: 1400 }}
          />
          <p className="num mt-3 text-[13px] text-muted-foreground">
            {t("지갑 {usdc} · {krw}", { usdc: formatUSDC(wallet.usdc), krw: formatKRW(wallet.krw) })}
          </p>
        </div>

        <Section title={t("보유 증권")}>
          {portfolio.holdings.length === 0 ? (
            <EmptyState
              icon={ChartPie}
              title={t("아직 가진 증권이 없어요")}
              description={t("ITO에 청약하거나 마켓에서 사 보세요.")}
              action={
                <CTAButton asChild tone="neutral" size="md">
                  <Link to="/invest">{t("투자 둘러보기")}</Link>
                </CTAButton>
              }
            />
          ) : (
            <ul className="stagger flex flex-col gap-3">
              {portfolio.holdings.map((h) => (
                <li key={h.marketId}>
                  <HoldingCard holding={h} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={t("받은 배당")}>
          {portfolio.dividends.length === 0 ? (
            <p className="text-[14px] text-muted-foreground">
              {t("아직 받은 배당이 없어요. 가게 토큰을 가지고 있으면 가게가 낸 배당을 보유 수량에 비례해 받아요.")}
            </p>
          ) : (
            <ul className="stagger flex flex-col gap-3">
              {portfolio.dividends.map((d, i) => (
                <li key={`${d.shopName}-${d.label}-${i}`}>
                  <DividendCard dividend={d} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </Page>
    </>
  );
}

function HoldingCard({ holding: h }: { holding: Holding }) {
  const { t } = useT();
  return (
    <div className="rounded-xl bg-surface p-4">
      <Link to={`/invest/market/${h.marketId}`} className="flex items-center gap-3">
        <TokenAvatar symbol={h.name} kind={h.kind} className="size-10" />
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="truncate text-[17px] font-bold tracking-tight">{t(h.name)}</span>
          {h.kind === "bundle" && <Tag>{t("묶음")}</Tag>}
        </span>
        <PriceChange pct={h.returnPct} className="text-[15px]" />
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Link>
      <KeyValueList
        className="mt-2"
        items={[
          { label: t("보유"), value: formatQty(h.qty) },
          {
            label: t("산 값"),
            value: formatKRW(Math.round(h.avgCost * h.qty)),
            sub: t("1개 평균 {price}", { price: formatKRW(h.avgCost) }),
          },
          {
            label: t("지금 값"),
            value: (
              <CountUp value={h.price} memoryKey={`price-${h.marketId}`} duration={1400} format={formatKRW} />
            ),
          },
          {
            label: t("평가액"),
            value: (
              <CountUp value={h.value} memoryKey={`value-${h.marketId}`} duration={1400} format={formatKRW} />
            ),
          },
        ]}
      />
    </div>
  );
}

function DividendCard({ dividend: d }: { dividend: DividendRecord }) {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[15px] font-bold">
          <span className="flex size-8 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Gift aria-hidden className="size-4" />
          </span>
          {t(d.shopName)} · {t(d.label)}
        </span>
        <span className="num text-[17px] font-bold text-brand-strong">
          +
          <CountUp
            value={d.amount}
            from={0}
            memoryKey={`div-${d.shopName}-${d.label}`}
            duration={1200}
            format={formatKRW}
          />
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-muted-foreground">{t("가게 지갑의 KRW를 스마트 계약이 나눠 보냈어요")}</span>
        {d.txs[0] && <TxLink tx={d.txs[0]} />}
      </div>
    </div>
  );
}
