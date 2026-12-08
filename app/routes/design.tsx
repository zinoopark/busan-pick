// /design: 부산픽 디자인 시스템. 토큰(색·글자·모서리·간격)과 부품을 상태별로 모아 본다. 원본은 app/app.css와 app/components.
import { ArrowLeftRight, Store } from "lucide-react";
import { useEffect, useState } from "react";

import { AmountInput } from "~/components/amount-input";
import { AppBar } from "~/components/app-bar";
import { BottomTabs } from "~/components/bottom-tabs";
import { CTAButton } from "~/components/buttons";
import { CountUp } from "~/components/count-up";
import { DemoActionButton, DemoButtonView, DemoSheetContent, DemoTag } from "~/components/demo";
import { DemoBanner } from "~/components/demo-banner";
import { formatInt, formatKRW } from "~/components/format";
import { GoogleButton } from "~/components/google-button";
import { AppIcon, Logo } from "~/components/logo";
import { BigBalance, Money, PriceChange } from "~/components/money";
import { NoticeBand } from "~/components/notice-band";
import { EmptyState, ErrorText, KeyValueList, ResultHero, Surface } from "~/components/page";
import { PhoneFrame } from "~/components/phone-frame";
import { PlaceRow } from "~/components/place-row";
import { QrCode } from "~/components/qr";
import { Segmented } from "~/components/segmented";
import { ShortfallExchange } from "~/components/shortfall-exchange";
import {
  ItoStatusChip,
  PeriodSteps,
  ProgressBar,
  StageChip,
  StageSteps,
  Tag,
} from "~/components/status";
import { TokenRow } from "~/components/token-row";
import { TxLink, TxList, TxPending } from "~/components/tx";
import type { DemoState, ItoStatus, MarketItem, Notice, PlaceSummary, Tx } from "~/lib/types";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/design";

export function meta({}: Route.MetaArgs) {
  return [{ title: "디자인 시스템 · 부산픽" }];
}

// ─── 토큰 ───────────────────────────────────────────────────

const COLORS: { name: string; cls: string; hex: string; note: string }[] = [
  { name: "--brand", cls: "bg-brand", hex: "#8433f2", note: "포인트(솔라나 보라). 흰 글자 대비 5.62" },
  { name: "--brand-strong", cls: "bg-brand-strong", hex: "#6420c7", note: "연한 보라 위 글자, 눌림" },
  { name: "--brand-soft", cls: "bg-brand-soft", hex: "#f3ecfe", note: "강조 면, 알림 띠" },
  { name: "--up", cls: "bg-up", hex: "#d92d35", note: "상승 ▲ (한국 관례 빨강)" },
  { name: "--up-soft", cls: "bg-up-soft", hex: "#fdecec", note: "상승 칩 바탕" },
  { name: "--down", cls: "bg-down", hex: "#2563eb", note: "하락 ▼ (한국 관례 파랑)" },
  { name: "--down-soft", cls: "bg-down-soft", hex: "#e9f0fe", note: "하락 칩 바탕" },
  { name: "--foreground", cls: "bg-foreground", hex: "#211f26", note: "글자(mauve12), 시연 띠" },
  { name: "--muted-foreground", cls: "bg-muted-foreground", hex: "#65636d", note: "보조 글자(mauve11)" },
  { name: "--background", cls: "bg-background", hex: "#ffffff", note: "화면 바탕" },
  { name: "--surface", cls: "bg-surface", hex: "#f5f4f7", note: "카드 면(그림자 대신)" },
  { name: "--muted", cls: "bg-muted", hex: "#f2eff3", note: "칩, 진행 막대 바탕" },
  { name: "--border", cls: "bg-border", hex: "#e3dfe6", note: "선" },
  { name: "--canvas", cls: "bg-canvas", hex: "#ecebef", note: "PC에서 폰 열 바깥" },
  { name: "--destructive", cls: "bg-destructive", hex: "#d92d35", note: "오류, 발행 취소" },
];

const TYPE_SCALE: { label: string; cls: string; sample: string }[] = [
  { label: "34 Bold · 큰 숫자", cls: "text-[34px] font-bold tracking-tight", sample: "13,004원" },
  { label: "24 Bold · 화면 제목", cls: "text-[24px] font-bold tracking-tight", sample: "이재모피자" },
  { label: "22 Bold · 탭 제목, 결과", cls: "text-[22px] font-bold tracking-tight", sample: "청약을 마쳤어요" },
  { label: "17 Bold · 구역 제목", cls: "text-[17px] font-bold tracking-tight", sample: "좋아요 많은 순" },
  { label: "15 Medium · 본문", cls: "text-[15px] font-medium", sample: "QR을 찍어 KRW로 결제해요." },
  { label: "14 · 항목, 설명", cls: "text-[14px] text-muted-foreground", sample: "모집 예정액의 80% 이상" },
  { label: "13 · 보조 글", cls: "text-[13px] text-muted-foreground", sample: "관광객과 DB증권이 같은 목록을 봐요." },
  { label: "12 Semibold · 칩, 띠", cls: "text-[12px] font-semibold", sample: "해커톤 시연용 가상 시나리오입니다" },
];

const RADII: { label: string; cls: string }[] = [
  { label: "8px · 칩 안 꼬리표", cls: "rounded-md" },
  { label: "12px · 버튼", cls: "rounded-lg" },
  { label: "16px · 카드", cls: "rounded-xl" },
  { label: "32px · 시트", cls: "rounded-4xl" },
  { label: "끝까지 · 칩, 아바타", cls: "rounded-full" },
];

const SPACING = [4, 8, 12, 16, 20, 24, 32];

// ─── 본보기 데이터 ───────────────────────────────────────────

const sampleTx = (label: string, n: number): Tx => {
  const signature = `5Demo${n}x`.padEnd(88, "Pk7Qz");
  return { signature, label, explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet` };
};

const PLACES: PlaceSummary[] = [
  { id: "10332413", name: "본전돼지국밥", category: "돼지국밥", address: "부산 동구 중앙대로214번길 3-8", likes: 3412, liked: false, stage: "trading", marketId: "bonjeon", price: 12400, changePct: 24 },
  { id: "26338954", name: "해운대31cm해물칼국수 본점", category: "칼국수", address: "부산 해운대구 좌동로91번길 10", likes: 2105, liked: false, stage: "subscribing", itoId: "kalguksu" },
  { id: "17733090", name: "이재모피자 본점", category: "피자", address: "부산 중구 광복중앙로 31", likes: 821, liked: true, stage: "collecting" },
  { id: "13492741", name: "개미집 남포본점", category: "낙곱새", address: "부산 중구 남포길 26", likes: 152, liked: false, stage: null },
];

const MARKETS: MarketItem[] = [
  { id: "bonjeon", kind: "shop", name: "본전돼지국밥", symbol: "BONJEON", price: 12400, basePrice: 10000, changePct: 24, liquidityLabel: "가게 직접", feePct: 0.3, holding: 0 },
  { id: "hotteok-basket", kind: "bundle", name: "씨앗호떡 바스켓", symbol: "HOTTEOK", price: 10600, basePrice: 10000, changePct: 6, liquidityLabel: "DB증권", feePct: 0.3, holding: 5 },
  { id: "sample-down", kind: "shop", name: "하락 본보기", symbol: "DOWN", price: 9940, basePrice: 10000, changePct: -0.6, liquidityLabel: "가게 직접", feePct: 0.3, holding: 0 },
];

const NOTICES: Notice[] = [
  { id: "p", kind: "priority", title: "이재모피자 우선 청약 대상이에요", body: "ITO 제안 전에 좋아요를 누르셔서 일반 청약보다 먼저 청약할 수 있어요.", href: "/design" },
  { id: "i", kind: "ito", title: "이재모피자 일반 청약이 열렸어요", body: "누구나 한 번 청약할 수 있어요.", href: "/design" },
  { id: "l", kind: "listed", title: "이재모피자 토큰 20개를 배정받았어요", body: "공모가 10,000원으로 마켓에 상장했어요." },
  { id: "d", kind: "dividend", title: "이재모피자 첫 달 배당 2,000원이 들어왔어요", body: "가게가 낸 배당을 스마트 계약이 보유 수량에 비례해 보냈어요.", href: "/design" },
];

const DEMO_BASE: DemoState = {
  step: 1,
  title: "이재모피자 우선 청약 기간",
  hint: "ITO 공고에서 우선 청약을 해 보세요. 시연에서는 20개(200,000원)를 청약해요.",
  next: "우선 청약 기간이 끝나고 일반 청약 기간이 열려요. 시연용 지갑들이 남은 물량에 딱 맞게 청약해요.",
  running: null,
  finished: false,
  lastTxs: [sampleTx("이재모피자 토큰·ITO 만들기", 1), sampleTx("우선 청약 · 시연용 지갑 1~3", 2), sampleTx("우선 청약 · 시연용 지갑 4~6", 3), sampleTx("우선 청약 · 시연용 지갑 7~9", 4)],
};

const ITO_STATUSES: ItoStatus[] = ["priority", "general", "settling", "listed", "cancelled"];

// ─── 화면 ───────────────────────────────────────────────────

export default function Design() {
  return (
    <PhoneFrame>
      <DemoBanner />
      <AppBar title="디자인 시스템" />
      <main className="flex flex-col gap-12 px-5 pt-2 pb-20">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <AppIcon />
            <Logo className="text-[30px]" />
          </div>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            깔끔한 핀테크 톤: 흰 바탕, 큰 숫자, 그림자 대신 옅은 회색 면, 모서리 카드 16px·버튼 12px, 포인트 보라 하나. 라이트 모드만.
            원본은 <code className="font-mono text-[12px]">app/app.css</code>와{" "}
            <code className="font-mono text-[12px]">app/components</code>.
          </p>
        </div>

        <Block title="색" note="hex는 이 화면이 지금 읽은 CSS 변수 값이에요.">
          <ul className="flex flex-col gap-2.5">
            {COLORS.map((c) => (
              <ColorRow key={c.name} {...c} />
            ))}
          </ul>
        </Block>

        <Block title="글자" note="Pretendard. 금액과 수량은 num(고정폭 숫자).">
          <ul className="flex flex-col gap-4">
            {TYPE_SCALE.map((t) => (
              <li key={t.label} className="flex flex-col gap-0.5">
                <span className="text-[11px] font-semibold text-muted-foreground">{t.label}</span>
                <span className={cn("num", t.cls)}>{t.sample}</span>
              </li>
            ))}
          </ul>
        </Block>

        <Block title="모서리">
          <div className="grid grid-cols-3 gap-3">
            {RADII.map((r) => (
              <div key={r.label} className="flex flex-col items-center gap-1.5 text-center">
                <span className={cn("size-16 bg-brand-soft ring-1 ring-brand/30", r.cls)} />
                <span className="text-[11px] text-muted-foreground">{r.label}</span>
              </div>
            ))}
          </div>
        </Block>

        <Block title="간격" note="화면 좌우 20px, 구역 사이 24~28px, 카드 안 16~20px.">
          <ul className="flex flex-col gap-2">
            {SPACING.map((px) => (
              <li key={px} className="flex items-center gap-3">
                <span className="num w-10 text-right text-[12px] text-muted-foreground">{px}px</span>
                <span className="h-3 rounded-sm bg-brand" style={{ width: px * 4 }} />
              </li>
            ))}
          </ul>
        </Block>

        <Block title="틀: 시연 띠 · 제목 줄 · 아래 탭" note="띠는 S01·S02를 포함한 모든 화면 맨 위에 있어요. PC에서는 폰 폭(430px) 열이 가운데, 넓으면 오른쪽에 QR 칸.">
          <Frame>
            <DemoBanner sticky={false} />
            <AppBar title="ITO 공고" back="/design" sticky={false} right={<DemoButtonView step={1} />} />
            <AppBar title="지갑" large sticky={false} right={<DemoButtonView step={3} busy />} />
            <BottomTabs activePath="/wallet" sticky={false} />
            <BottomTabs activePath="/invest/market/x" sticky={false} />
          </Frame>
        </Block>

        <Block title="시연 조작(S21)" note="점선은 앱 기능이 아니라 시연용 조작이라는 표시예요.">
          <div className="flex flex-wrap items-center gap-2">
            <DemoButtonView step={0} />
            <DemoButtonView step={2} busy />
            <DemoTag />
          </div>
          <DemoActionButton>시연용 충전 (500 USDC)</DemoActionButton>
          <DemoActionButton loading>시연용 QR로 결제</DemoActionButton>
          <Caption>시트 내용: 지금 단계</Caption>
          <Frame className="p-4">
            <DemoSheetContent state={DEMO_BASE} busy={null} />
          </Frame>
          <Caption>시트 내용: 도는 중</Caption>
          <Frame className="p-4">
            <DemoSheetContent
              state={{ ...DEMO_BASE, running: { label: "시연용 지갑 9개가 우선 청약하는 중", done: 3, total: 5 } }}
              busy="advance"
            />
          </Frame>
          <Caption>시트 내용: 끝 (다음 단계로 숨김)</Caption>
          <Frame className="p-4">
            <DemoSheetContent
              state={{
                ...DEMO_BASE,
                step: 4,
                title: "한 달 뒤, 값이 오르고 배당을 받았어요",
                hint: "내 자산에서 오른 값과 받은 배당을 확인해 보세요.",
                next: null,
                finished: true,
                lastTxs: [sampleTx("마켓 거래 · 시연용 지갑 1", 5), sampleTx("배당", 6)],
              }}
              busy={null}
            />
          </Frame>
        </Block>

        <Block title="버튼">
          <CTAButton>기본(보라)</CTAButton>
          <CTAButton tone="secondary">보조</CTAButton>
          <CTAButton tone="neutral">회색</CTAButton>
          <CTAButton tone="outline">테두리</CTAButton>
          <CTAButton tone="danger">한 번 더 누르면 처음으로 돌아가요</CTAButton>
          <CTAButton disabled>막힘</CTAButton>
          <CTAButton loading loadingText="기록하는 중이에요">로딩</CTAButton>
          <div className="flex flex-wrap gap-2">
            <CTAButton size="md" className="w-auto">
              중간
            </CTAButton>
            <CTAButton size="sm">작게</CTAButton>
            <CTAButton size="sm" tone="secondary">
              <ArrowLeftRight className="size-4" />
              아이콘
            </CTAButton>
          </div>
          <form onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-2">
            <GoogleButton />
            <GoogleButton loading />
          </form>
        </Block>

        <Block title="숫자" note="KRW는 원, USDC는 소수 둘째 자리. 등락은 ▲ 빨강 / ▼ 파랑, +/− 부호.">
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[17px] font-semibold">
            <Money value={403000} />
            <Money value={200} unit="USDC" />
            <Money value={2000} signed className="text-brand-strong" />
            <Money value={-53213} />
          </div>
          <BigBalance label="md" value={403000} unit="KRW" size="md" />
          <BigBalance label="lg" value={500} unit="USDC" size="lg" />
          <BigBalance label="xl" value={313080} unit="KRW" size="xl" />
          <div className="flex flex-wrap items-center gap-3">
            <PriceChange pct={30.04} />
            <PriceChange pct={-0.6} />
            <PriceChange pct={0} />
            <PriceChange pct={24} change={2400} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PriceChange pct={6} variant="pill" />
            <PriceChange pct={-1.2} variant="pill" />
            <PriceChange pct={0} variant="pill" />
          </div>
          <CountUpDemo />
        </Block>

        <Block title="입력">
          <InputsDemo />
        </Block>

        <Block title="목록 줄">
          <Caption>PlaceRow: 순위, 단계별, 좋아요 누름</Caption>
          <ul>
            {PLACES.map((p, i) => (
              <li key={p.id}>
                <PlaceRow place={p} rank={i + 1} />
              </li>
            ))}
          </ul>
          <Caption>TokenRow: 가게 토큰, 묶음 상품, 하락</Caption>
          <ul>
            {MARKETS.map((m) => (
              <li key={m.id}>
                <TokenRow item={m} />
              </li>
            ))}
          </ul>
        </Block>

        <Block title="상태">
          <Caption>StageChip</Caption>
          <div className="flex flex-wrap gap-2">
            <StageChip stage="collecting" />
            <StageChip stage="subscribing" />
            <StageChip stage="trading" />
          </div>
          <Caption>ItoStatusChip · Tag</Caption>
          <div className="flex flex-wrap gap-2">
            {ITO_STATUSES.map((s) => (
              <ItoStatusChip key={s} status={s} />
            ))}
            <Tag>묶음</Tag>
            <Tag tone="brand">나는 우선 청약 대상</Tag>
          </div>
          <Caption>ProgressBar: 0%, 52%, 100%, 120%(막대는 가득)</Caption>
          {[0, 52.3, 100, 120].map((v) => (
            <ProgressBar key={v} value={v} label={`청약 진행률`} detail={`${v}%`} />
          ))}
          <Caption>PeriodSteps: 지금 기간 강조, 달력 날짜 없음</Caption>
          {ITO_STATUSES.slice(0, 4).map((s) => (
            <PeriodSteps key={s} status={s} />
          ))}
          <Caption>StageSteps (가게 화면)</Caption>
          <StageSteps stage="subscribing" />
          <StageSteps stage={null} />
        </Block>

        <MotionBlock />

        <Block title="알림 띠(지갑 홈)">
          {NOTICES.map((n) => (
            <NoticeBand key={n.id} notice={n} />
          ))}
        </Block>

        <Block title="온체인: 검증 기록 보기" note="거래가 끝난 화면마다 둬요. 새 탭에서 솔라나 시험망 탐색기가 열려요.">
          <div className="flex flex-wrap items-center gap-4">
            <TxLink tx={sampleTx("결제", 7)} />
            <TxLink tx={sampleTx("청약", 8)} withLabel />
          </div>
          <TxList txs={DEMO_BASE.lastTxs} limit={2} />
          <TxPending />
          <TxPending variant="card" />
        </Block>

        <Block title="결과 · 빈 화면 · 표 · 오류">
          <Frame>
            <ResultHero title="청약을 마쳤어요" description="이재모피자 우선 청약 20개 · 200,000원을 맡겼어요">
              <TxLink tx={sampleTx("청약", 9)} className="mt-4" />
            </ResultHero>
          </Frame>
          <Frame>
            <EmptyState icon={Store} title="검색 결과가 없어요" description="가게 이름이나 메뉴로 다시 찾아보세요." />
          </Frame>
          <Surface className="py-1">
            <KeyValueList
              items={[
                { label: "공모가", value: formatKRW(10000), sub: "토큰 1개" },
                { label: "발행 수량", value: `${formatInt(100000)}개`, sub: "청약 90,000개 + 유동성 10,000개" },
                { label: "발행 조건", value: "모집 예정액의 80% 이상" },
              ]}
            />
          </Surface>
          <ErrorText>KRW가 12,000원 모자라요.</ErrorText>
          <Caption>모자란 만큼 환전(미리보기, 누를 수 없음)</Caption>
          <div className="pointer-events-none flex flex-col gap-2" aria-hidden>
            <ShortfallExchange shortfallKrw={12000} usdcBalance={200} rate={1330} />
            <ShortfallExchange shortfallKrw={12000} usdcBalance={0} rate={1330} />
          </div>
        </Block>

        <Block title="QR" note="지갑 주소, 결제 QR(솔라나 페이), PC 옆 칸의 폰으로 열기. 카메라 스캔은 /pay에서 볼 수 있어요.">
          <QrCode value="solana:dxcXHBEQ2rZVVjoY1rbm4NtoqpiUXTue5RUMunm5VRYo?label=design" size={140} className="self-start" />
        </Block>
      </main>
    </PhoneFrame>
  );
}

/** 움직임: app.css의 움직임 규칙을 눌러서 다시 볼 수 있게 */
function MotionBlock() {
  const [run, setRun] = useState(0);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [pct, setPct] = useState(35);
  return (
    <Block
      title="움직임"
      note="곡선은 둘: 부드럽게 멈추는 ease-soft, 살짝 튕기는 ease-pop. 화면 전환 260ms, 목록은 35ms씩 차례로(9번째부터 같이), 진행 막대는 0에서 차오른다. 줄인 움직임을 켠 기기에서는 모두 꺼져요."
    >
      <CTAButton size="md" tone="neutral" onClick={() => setRun((n) => n + 1)}>
        다시 보기
      </CTAButton>
      <Caption>화면 전환(animate-screen-in): 새 화면이 6px 떠오르며 나타남</Caption>
      <Surface key={`screen-${run}`} className="animate-screen-in text-[14px]">
        새 화면
      </Surface>
      <Caption>목록(stagger): 위에서부터 차례로</Caption>
      <ul key={`list-${run}`} className="stagger flex flex-col gap-2">
        {["USDC", "KRW", "이재모피자", "씨앗호떡 바스켓", "본전돼지국밥"].map((name) => (
          <li key={name} className="rounded-lg bg-surface px-4 py-3 text-[14px] font-semibold">
            {name}
          </li>
        ))}
      </ul>
      <Caption>결과 체크(animate-pop)</Caption>
      <div key={`pop-${run}`} className="flex justify-center">
        <span className="flex size-12 animate-pop items-center justify-center rounded-full bg-brand text-[20px] font-bold text-brand-foreground">
          ✓
        </span>
      </div>
      <Caption>세그먼트: 고른 칸이 미끄러짐</Caption>
      <Segmented
        label="사기 팔기"
        value={side}
        onChange={setSide}
        options={[
          { value: "buy", label: "사기" },
          { value: "sell", label: "팔기" },
        ]}
      />
      <Caption>진행 막대: 값이 바뀌면 따라감</Caption>
      <ProgressBar key={`bar-${run}`} value={pct} label="청약 진행률" detail={`${pct}%`} />
      <div className="grid grid-cols-3 gap-2">
        {[20, 64, 100].map((v) => (
          <CTAButton key={v} size="md" tone="neutral" onClick={() => setPct(v)}>
            {v}%
          </CTAButton>
        ))}
      </div>
    </Block>
  );
}

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-[20px] font-bold tracking-tight">{title}</h2>
        {note && <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Caption({ children }: { children: React.ReactNode }) {
  return <p className="-mb-2 text-[12px] font-semibold text-muted-foreground">{children}</p>;
}

function Frame({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("overflow-hidden rounded-xl ring-1 ring-border", className)}>{children}</div>;
}

function ColorRow({ name, cls, hex, note }: { name: string; cls: string; hex: string; note: string }) {
  const [live, setLive] = useState(hex);
  useEffect(() => {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (v) setLive(v);
  }, [name]);
  return (
    <li className="flex items-center gap-3">
      <span className={cn("size-11 shrink-0 rounded-lg ring-1 ring-border", cls)} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[14px] font-semibold">
          <code className="font-mono text-[13px]">{name}</code>
          <span className="num font-mono text-[12px] text-muted-foreground uppercase">{live}</span>
        </p>
        <p className="truncate text-[12px] text-muted-foreground">{note}</p>
      </div>
    </li>
  );
}

function CountUpDemo() {
  const [high, setHigh] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-surface p-4">
      <div>
        <p className="text-[12px] font-semibold text-muted-foreground">굴러가는 숫자(핵심 장면에만)</p>
        <CountUp value={high ? 13004 : 10000} format={formatKRW} duration={1200} className="text-[24px] font-bold" />
      </div>
      <CTAButton size="sm" tone="secondary" onClick={() => setHigh((v) => !v)}>
        {high ? "되돌리기" : "굴리기"}
      </CTAButton>
    </div>
  );
}

function InputsDemo() {
  const [krw, setKrw] = useState("32000");
  const [usdc, setUsdc] = useState("8.28");
  const [qty, setQty] = useState("20");
  const [seg, setSeg] = useState<"buy" | "sell">("buy");
  return (
    <div className="flex flex-col gap-7">
      <AmountInput
        label="KRW (빠른 채우기)"
        unit="KRW"
        value={krw}
        onChange={setKrw}
        helper="내 KRW 403,000원"
        chips={[
          { label: "+1만", value: (n) => n + 10000 },
          { label: "+5만", value: (n) => n + 50000 },
          { label: "전액", value: 403000 },
        ]}
      />
      <AmountInput label="USDC (소수)" unit="USDC" value={usdc} onChange={setUsdc} />
      <AmountInput label="수량 (+/−)" unit="QTY" value={qty} onChange={setQty} stepper chips={[{ label: "20개", value: 20 }]} />
      <AmountInput label="오류" unit="KRW" value="900000" onChange={() => {}} error="가진 KRW보다 많아요" />
      <AmountInput label="막힘" unit="KRW" value="" onChange={() => {}} disabled />
      <Segmented
        value={seg}
        onChange={setSeg}
        options={[
          { value: "buy", label: "사기" },
          { value: "sell", label: "팔기" },
        ]}
      />
    </div>
  );
}
