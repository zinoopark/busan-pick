// S16 마켓: 가게 토큰 / S18 마켓: 묶음 상품(씨앗호떡 바스켓). 사기·팔기(S17)는 이 화면 위에 뜨는 시트(자식 라우트).
import { ChevronRight, Store } from "lucide-react";
import { data, Link, Outlet } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { CountUp } from "~/components/count-up";
import { formatInt, formatKRW, formatQty } from "~/components/format";
import { PriceChange } from "~/components/money";
import { BottomCTA, EmptyState, KeyValueList, Page, Section } from "~/components/page";
import { PlaceThumb } from "~/components/place-row";
import { PriceChart } from "~/components/price-chart";
import { Tag } from "~/components/status";
import type { MarketItem } from "~/lib/types";

import type { Route } from "./+types/_app.invest.market.$marketId";

export function meta({ data }: Route.MetaArgs) {
  return [{ title: `${data?.item?.name ?? "마켓"} · 부산픽` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const item = await service.getMarketItem(viewer.id, params.marketId);
  if (!item) return data({ item: null }, { status: 404 });
  return { item };
}

export default function MarketItemPage({ loaderData }: Route.ComponentProps) {
  const { item } = loaderData;
  if (!item) {
    return (
      <>
        <AppBar title="마켓" back="/invest?tab=market" />
        <Page>
          <EmptyState
            icon={Store}
            title="마켓에 없는 상품이에요"
            description="아직 상장하지 않았거나, 처음으로 돌아가 새 회차가 시작됐어요."
            action={
              <CTAButton asChild tone="neutral" size="md">
                <Link to="/invest?tab=market">마켓 목록으로</Link>
              </CTAButton>
            }
          />
        </Page>
      </>
    );
  }

  const bundle = item.kind === "bundle";
  return (
    <>
      <AppBar title={item.name} back="/invest?tab=market" />
      <Page className="gap-6">
        {bundle && (
          <div className="flex items-center gap-2">
            <Tag>묶음 상품</Tag>
            <span className="text-[13px] text-muted-foreground">DB증권이 구성</span>
          </div>
        )}

        <div>
          <p className="text-[14px] font-medium text-muted-foreground">지금 값</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-[34px] leading-tight font-bold tracking-tight">
              <CountUp value={item.price} memoryKey={`price-${item.id}`} duration={1400} format={formatInt} />
              <span className="ml-1 text-[22px] font-semibold text-foreground/80">원</span>
            </span>
            <PriceChange pct={item.changePct} change={item.price - item.basePrice} className="text-[15px]" />
          </div>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {bundle ? "기준가" : "공모가"} <span className="num">{formatKRW(item.basePrice)}</span> 대비
          </p>
        </div>

        {/* 사고팔면 지금 값이 바뀌므로 그때 차트도 새로 읽는다 */}
        <PriceChart marketId={item.id} refreshKey={item.price} />

        <HoldingCard item={item} />

        {bundle && item.members && (
          <Section title="묶인 가게">
            <ul className="stagger">
              {item.members.map((m) => (
                <li key={m.name}>
                  {m.placeId ? (
                    <Link
                      to={`/places/${m.placeId}`}
                      className="-mx-5 flex items-center gap-3 px-5 py-2.5 transition-colors active:bg-surface"
                    >
                      <PlaceThumb category="호떡" />
                      <span className="flex-1 text-[15px] font-semibold">{m.name}</span>
                      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3 py-2.5">
                      <PlaceThumb category="호떡" />
                      <span className="text-[15px] font-semibold">{m.name}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title={bundle ? "상품 정보" : "토큰 정보"}>
          <KeyValueList
            items={[
              bundle
                ? { label: "기준가", value: formatKRW(item.basePrice), sub: "처음 풀을 만든 값" }
                : { label: "공모가", value: formatKRW(item.basePrice) },
              { label: "유동성 공급", value: item.liquidityLabel },
              { label: "거래 수수료", value: `${item.feePct}%`, sub: "유동성 공급자에게" },
              { label: "토큰 심볼", value: item.symbol },
            ]}
          />
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            지금 값은 풀에 든 KRW와 토큰의 비율로 정해져요(Uniswap V2와 같은 식). 사고팔기는 KRW로 해요.
          </p>
        </Section>

        {!bundle && item.placeId && (
          <Link
            to={`/places/${item.placeId}`}
            className="flex items-center justify-between rounded-xl bg-surface px-4 py-3.5 text-[14px] transition-colors active:bg-muted"
          >
            <span className="text-muted-foreground">가게 정보</span>
            <span className="inline-flex items-center font-semibold">
              맛집에서 보기
              <ChevronRight aria-hidden className="size-4" />
            </span>
          </Link>
        )}

        <BottomCTA className="grid grid-cols-2 gap-2">
          {item.holding > 0 ? (
            <CTAButton asChild tone="neutral">
              <Link to="trade?side=sell" preventScrollReset>
                팔기
              </Link>
            </CTAButton>
          ) : (
            <CTAButton tone="neutral" disabled>
              팔기
            </CTAButton>
          )}
          <CTAButton asChild>
            <Link to="trade?side=buy" preventScrollReset>
              사기
            </Link>
          </CTAButton>
        </BottomCTA>
      </Page>
      <Outlet />
    </>
  );
}

function HoldingCard({ item }: { item: MarketItem }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface p-4">
      <div className="flex items-center justify-between">
        <span className="text-[14px] text-muted-foreground">내 보유</span>
        <span className="num text-[17px] font-bold">{formatQty(item.holding)}</span>
      </div>
      <div className="flex items-center justify-between text-[14px]">
        <span className="text-muted-foreground">평가액</span>
        <span className="num font-semibold">{formatKRW(item.holding * item.price)}</span>
      </div>
    </div>
  );
}
