// 상태 표시: ITO 단계 칩, 공모 상태 칩, 청약 진행률, 기간 순서(달력 날짜 없이).
import { Check } from "lucide-react";

import { Progress } from "~/components/ui/progress";
import type { ItoStage, ItoStatus, LiquidityMethod, MySubscription } from "~/lib/types";
import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

/** 상장 뒤 유동성 공급 방식(PRD 7.6) */
export const LIQUIDITY_LABEL: Record<LiquidityMethod, string> = {
  lending: "DB증권(가게가 물량 대여)",
  direct: "가게 직접",
};

export const periodLabel = (period: MySubscription["period"]) =>
  period === "priority" ? "우선 청약" : "일반 청약";

const chipBase =
  "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap";

export const STAGE_LABEL: Record<ItoStage, string> = {
  collecting: "좋아요 모으는 중",
  subscribing: "청약 중",
  trading: "마켓에서 거래 중",
};

/** 목록 줄의 이름 옆 작은 배지용 짧은 글 */
const STAGE_SHORT_LABEL: Record<ItoStage, string> = {
  collecting: "좋아요 모집",
  subscribing: "청약 진행 중",
  trading: "거래 중",
};

/** 가게의 ITO 단계(PRD 5.3). stage가 null이면 아무것도 그리지 않는다. */
export function StageChip({
  stage,
  size = "md",
  className,
}: {
  stage: ItoStage | null;
  /** sm: 목록 줄의 이름 옆에 붙이는 작은 배지 */
  size?: "md" | "sm";
  className?: string;
}) {
  const { t } = useT();
  if (!stage) return null;
  return (
    <span
      className={cn(
        chipBase,
        size === "sm" && "h-5 shrink-0 px-1.5 text-[11px]",
        stage === "collecting" && "bg-muted text-muted-foreground",
        stage === "subscribing" && "bg-brand-soft text-brand-strong",
        stage === "trading" && "bg-brand text-brand-foreground",
        className,
      )}
    >
      {t((size === "sm" ? STAGE_SHORT_LABEL : STAGE_LABEL)[stage])}
    </span>
  );
}

export const ITO_STATUS_LABEL: Record<ItoStatus, string> = {
  priority: "우선 청약 중",
  general: "일반 청약 중",
  settling: "배정 중",
  listed: "상장 완료",
  cancelled: "발행 취소",
};

export function ItoStatusChip({ status, className }: { status: ItoStatus; className?: string }) {
  const { t } = useT();
  return (
    <span
      className={cn(
        chipBase,
        status === "priority" && "bg-brand text-brand-foreground",
        status === "general" && "bg-brand-soft text-brand-strong",
        status === "settling" && "bg-muted text-muted-foreground",
        status === "listed" && "bg-foreground text-background",
        status === "cancelled" && "bg-destructive/10 text-destructive",
        className,
      )}
    >
      {t(ITO_STATUS_LABEL[status])}
    </span>
  );
}

/** 작은 회색 꼬리표(예: "묶음", "우선 청약 대상") */
export function Tag({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "brand";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-md px-1.5 text-[11px] font-bold",
        tone === "neutral" ? "bg-muted text-muted-foreground" : "bg-brand-soft text-brand-strong",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** 청약 진행률. 100%를 넘으면 막대는 가득 차고 글은 그대로 보인다. */
export function ProgressBar({
  value,
  label,
  detail,
  className,
}: {
  value: number;
  label?: React.ReactNode;
  detail?: React.ReactNode;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  const { t } = useT();
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Progress value={pct} aria-label={t("진행률")} className="bp-progress h-2 bg-muted" />
      {(label || detail) && (
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <span className="text-muted-foreground">{label}</span>
          <span className="num font-semibold text-foreground">{detail}</span>
        </div>
      )}
    </div>
  );
}

/** 순서 표시. current 앞은 끝남, current는 강조, 뒤는 회색. */
export function Steps({
  items,
  current,
  className,
}: {
  items: string[];
  current: number;
  className?: string;
}) {
  const { t } = useT();
  return (
    <ol
      className={cn("grid gap-1.5", className)}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        return (
          <li
            key={item}
            aria-current={state === "current" ? "step" : undefined}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-[12px] leading-tight font-semibold",
              state === "current" && "bg-brand text-brand-foreground",
              state === "done" && "bg-brand-soft text-brand-strong",
              state === "todo" && "bg-surface text-muted-foreground",
            )}
          >
            <span className="num flex h-4 items-center text-[11px] opacity-80">
              {state === "done" ? <Check aria-label={t("끝남")} className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            {t(item)}
          </li>
        );
      })}
    </ol>
  );
}

export const PERIODS = ["우선 청약", "일반 청약", "배정·발행", "상장"];

const PERIOD_INDEX: Record<ItoStatus, number> = {
  priority: 0,
  general: 1,
  settling: 2,
  listed: 3,
  cancelled: -1,
};

/** ITO 기간의 순서와 지금 기간(PRD 5.4). 달력 날짜는 보이지 않는다. */
export function PeriodSteps({ status, className }: { status: ItoStatus; className?: string }) {
  return <Steps items={PERIODS} current={PERIOD_INDEX[status]} className={className} />;
}

const STAGES: ItoStage[] = ["collecting", "subscribing", "trading"];

/** 가게 화면의 ITO 단계 셋 */
export function StageSteps({ stage, className }: { stage: ItoStage | null; className?: string }) {
  return (
    <Steps
      items={STAGES.map((s) => STAGE_LABEL[s])}
      current={stage ? STAGES.indexOf(stage) : -1}
      className={className}
    />
  );
}
