// 화면을 짜는 기본 틀: 본문 여백, 구역 제목, 아래 고정 버튼 자리, 항목-값 목록, 결과 화면, 빈 화면.
import { Check, type LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { cn } from "~/lib/utils";

/** 나타날 때 화면 안으로 스크롤한다(거래 결과와 "검증 기록 보기"가 아래 탭에 가리지 않게). */
export function Reveal({ children, className, ...props }: React.ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);
  return (
    <div ref={ref} className={cn("scroll-mt-28 scroll-mb-40", className)} {...props}>
      {children}
    </div>
  );
}

/** 화면 본문. 좌우 20px */
export function Page({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-1 flex-col px-5 pt-2 pb-8", className)}>{children}</div>;
}

export function Section({
  title,
  action,
  children,
  className,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-3", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3">
          {title && <h2 className="text-[17px] font-bold tracking-tight">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** 회색 면 카드(그림자 대신) */
export function Surface({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div className={cn("rounded-xl bg-surface p-4", className)} {...props}>
      {children}
    </div>
  );
}

/** 탭 바로 위에 붙는 아래 버튼 자리 */
export function BottomCTA({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "sticky bottom-(--tabs-h) z-20 -mx-5 mt-auto bg-gradient-to-t from-background from-70% to-background/0 px-5 pt-6 pb-3",
        className,
      )}
    >
      {children}
    </div>
  );
}

export type KeyValue = {
  label: React.ReactNode;
  value: React.ReactNode;
  sub?: React.ReactNode;
};

/** 항목과 값 표(공모 조건, 보유 내역 등) */
export function KeyValueList({ items, className }: { items: KeyValue[]; className?: string }) {
  return (
    <dl className={cn("flex flex-col", className)}>
      {items.map((it, i) => (
        <div
          key={i}
          className="flex items-start justify-between gap-4 border-b border-border/70 py-3 last:border-b-0"
        >
          <dt className="shrink-0 text-[14px] text-muted-foreground">{it.label}</dt>
          <dd className="flex min-w-0 flex-col items-end text-right text-[14px] font-semibold">
            <span className="num">{it.value}</span>
            {it.sub && <span className="mt-0.5 text-[12px] font-normal text-muted-foreground">{it.sub}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** 끝난 화면의 머리(체크 표시, 제목, 설명) */
export function ResultHero({
  title,
  description,
  icon: Icon = Check,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: LucideIcon;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-2 pt-8 pb-4 text-center", className)}>
      <span className="flex size-16 items-center justify-center rounded-full bg-brand text-brand-foreground animate-in duration-300 zoom-in-50 fade-in-0">
        <Icon aria-hidden className="size-8" strokeWidth={3} />
      </span>
      <h2 className="mt-5 text-[22px] leading-snug font-bold tracking-tight">{title}</h2>
      {description && <p className="mt-2 text-[15px] text-muted-foreground">{description}</p>}
      {children}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-4 py-12 text-center", className)}>
      {Icon && (
        <span className="mb-2 flex size-14 items-center justify-center rounded-full bg-surface text-muted-foreground">
          <Icon aria-hidden className="size-6" />
        </span>
      )}
      <p className="text-[16px] font-semibold">{title}</p>
      {description && <p className="text-[14px] text-muted-foreground">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** 오류 한 줄 */
export function ErrorText({ children, className }: { children?: React.ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className={cn("text-[13px] font-medium text-destructive", className)}>
      {children}
    </p>
  );
}
