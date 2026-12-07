// 둘(이상) 가운데 하나를 고르는 칸: 환전 방향, ITO | 마켓, 사기 | 팔기.
// to를 주면 주소를 바꾸는 링크(뒤로 가기 기록을 쌓지 않음), 아니면 버튼.
import { Link } from "react-router";

import { cn } from "~/lib/utils";

export type SegmentOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  to?: string;
};

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: SegmentOption<T>[];
  onChange?: (value: T) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn("grid gap-1 rounded-xl bg-surface p-1", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const active = option.value === value;
        const cls = cn(
          "flex h-10 items-center justify-center gap-1.5 rounded-lg text-[15px] font-semibold transition-colors",
          active ? "bg-background text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
        );
        return option.to ? (
          <Link
            key={option.value}
            role="tab"
            aria-selected={active}
            to={option.to}
            replace
            preventScrollReset
            className={cls}
          >
            {option.label}
          </Link>
        ) : (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(option.value)}
            className={cls}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
