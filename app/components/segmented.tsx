// 둘(이상) 가운데 하나를 고르는 칸: 환전 방향, ITO | 마켓, 매수 | 매도.
// to를 주면 주소를 바꾸는 링크(뒤로 가기 기록을 쌓지 않음), 아니면 버튼.
// 고른 칸의 흰 바탕은 한 장이고, 고르는 칸이 바뀌면 그쪽으로 미끄러진다.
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
  const n = options.length;
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn("relative grid gap-1 rounded-xl bg-surface p-1", className)}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-lg bg-background ring-1 ring-border transition-transform duration-300 ease-soft"
        style={{
          // 칸 너비 = (전체 - 좌우 여백 0.5rem - 칸 사이 0.25rem × (n-1)) / n, 한 칸 옮기면 칸 너비 + 칸 사이
          width: `calc((100% - 0.5rem - ${n - 1} * 0.25rem) / ${n})`,
          transform: `translateX(calc(${index} * (100% + 0.25rem)))`,
        }}
      />
      {options.map((option) => {
        const active = option.value === value;
        const cls = cn(
          "relative flex h-10 items-center justify-center gap-1.5 rounded-lg text-[15px] font-semibold transition-colors duration-300",
          active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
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
