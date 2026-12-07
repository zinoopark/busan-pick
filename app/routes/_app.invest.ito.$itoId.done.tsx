// S15 청약 완료와 배정 결과: 청약 직후(배정 기다리는 중)와 배정·발행 뒤(받은 토큰, 돌려받은 KRW).
import { Coins, FileSearch, Hourglass } from "lucide-react";
import { data, Link } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { CountUp } from "~/components/count-up";
import { formatKRW, formatQty } from "~/components/format";
import { BottomCTA, EmptyState, KeyValueList, Page, ResultHero, Section } from "~/components/page";
import { PeriodSteps, periodLabel } from "~/components/status";
import { TxLink, TxList } from "~/components/tx";

import type { Route } from "./+types/_app.invest.ito.$itoId.done";

export function meta({}: Route.MetaArgs) {
  return [{ title: "청약 · 부산픽" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const ito = await service.getIto(viewer.id, params.itoId);
  if (!ito) return data({ ito: null }, { status: 404 });
  return { ito };
}

export default function SubscribeDone({ loaderData }: Route.ComponentProps) {
  const { ito } = loaderData;
  if (!ito || ito.my.length === 0) {
    return (
      <>
        <AppBar title="청약" back={ito ? `/invest/ito/${ito.id}` : "/invest"} />
        <Page>
          <EmptyState
            icon={FileSearch}
            title={ito ? "아직 청약하지 않았어요" : "공고를 찾을 수 없어요"}
            action={
              <CTAButton asChild tone="neutral" size="md">
                <Link to={ito ? `/invest/ito/${ito.id}` : "/invest"}>{ito ? "공고 보기" : "ITO 목록으로"}</Link>
              </CTAButton>
            }
          />
        </Page>
      </>
    );
  }

  const allocatedSubs = ito.my.filter((s) => s.allocated !== undefined);
  const settled = allocatedSubs.length > 0;
  const latest = ito.my[ito.my.length - 1];

  if (!settled) {
    return (
      <>
        <AppBar title="청약" back={`/invest/ito/${ito.id}`} />
        <Page className="gap-6">
          <ResultHero
            title="청약을 마쳤어요"
            description={`${ito.shopName} ${periodLabel(latest.period)} ${formatQty(latest.qty)} · ${formatKRW(latest.deposit)}을 맡겼어요`}
          >
            <span className="mt-4 inline-flex h-7 items-center gap-1.5 rounded-full bg-muted px-3 text-[13px] font-semibold text-muted-foreground">
              <Hourglass aria-hidden className="size-3.5" />
              배정 기다리는 중
            </span>
            {latest.txs[0] && <TxLink tx={latest.txs[0]} className="mt-4" />}
          </ResultHero>

          <Section title="앞으로의 순서">
            <PeriodSteps status={ito.status} />
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              일반 청약이 끝나면 배정하고 STO로 토큰을 발행해요. 배정받지 못한 만큼의 KRW는 지갑으로 돌아와요. 시연에서는
              시연 버튼의 [다음 단계로]로 넘겨요.
            </p>
          </Section>

          <BottomCTA className="grid grid-cols-2 gap-2">
            <CTAButton asChild tone="neutral">
              <Link to={`/invest/ito/${ito.id}`}>공고로</Link>
            </CTAButton>
            <CTAButton asChild>
              <Link to="/wallet">지갑으로</Link>
            </CTAButton>
          </BottomCTA>
        </Page>
      </>
    );
  }

  const totalAllocated = allocatedSubs.reduce((a, s) => a + (s.allocated ?? 0), 0);
  const totalRefunded = allocatedSubs.reduce((a, s) => a + (s.refunded ?? 0), 0);

  return (
    <>
      <AppBar title="배정 결과" back={`/invest/ito/${ito.id}`} />
      <Page className="gap-6">
        <ResultHero
          icon={Coins}
          title={
            <>
              <CountUp
                value={totalAllocated}
                from={0}
                memoryKey={`alloc-${ito.id}`}
                duration={1200}
                format={formatQty}
              />
              를 배정받았어요
            </>
          }
          description={
            ito.status === "listed"
              ? `${ito.shopName} 토큰이 지갑에 들어왔어요. 마켓에 ${formatKRW(ito.price)}으로 상장했어요.`
              : `${ito.shopName} 토큰이 지갑에 들어왔어요.`
          }
        />

        {allocatedSubs.map((sub, i) => (
          <Section key={i} title={periodLabel(sub.period)}>
            <div className="rounded-xl bg-surface px-4 py-1">
              <KeyValueList
                items={[
                  { label: "청약", value: `${formatQty(sub.qty)} · ${formatKRW(sub.deposit)}` },
                  { label: "배정", value: formatQty(sub.allocated ?? 0) },
                  { label: "돌려받은 돈", value: formatKRW(sub.refunded ?? 0) },
                ]}
              />
            </div>
            <TxList txs={sub.txs} />
          </Section>
        ))}

        {totalRefunded > 0 && (
          <p className="text-[13px] text-muted-foreground">
            배정받지 못한 {formatKRW(totalRefunded)}은 지갑으로 돌려드렸어요.
          </p>
        )}

        <BottomCTA className="grid grid-cols-2 gap-2">
          <CTAButton asChild tone="neutral">
            <Link to="/me">내 자산</Link>
          </CTAButton>
          <CTAButton asChild>
            <Link to={ito.marketId ? `/invest/market/${ito.marketId}` : "/invest?tab=market"}>마켓에서 보기</Link>
          </CTAButton>
        </BottomCTA>
      </Page>
    </>
  );
}
