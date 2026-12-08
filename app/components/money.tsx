// 금액과 등락. KRW는 "원", USDC는 소수 둘째 자리. 등락은 한국 관례(상승 빨강 ▲, 하락 파랑 ▼).
import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

import { CountUp, type CountUpOptions } from "./count-up";
import {
  formatInt,
  formatKRW,
  formatPct,
  formatUSDC,
  formatUsdcNumber,
  type MoneyUnit,
} from "./format";

export function Money({
  value,
  unit = "KRW",
  signed = false,
  className,
}: {
  value: number;
  unit?: MoneyUnit;
  /** +2,000원처럼 더하기 부호를 붙인다 */
  signed?: boolean;
  className?: string;
}) {
  const text = unit === "KRW" ? formatKRW(Math.abs(value)) : formatUSDC(Math.abs(value));
  const sign = value < 0 ? "−" : signed && value > 0 ? "+" : "";
  return <span className={cn("num", className)}>{sign + text}</span>;
}

/** 지갑 잔액처럼 크게 보이는 숫자. animate를 주면 바뀔 때 굴러간다. */
export function BigBalance({
  value,
  unit,
  label,
  animate,
  size = "lg",
  className,
}: {
  value: number;
  unit: MoneyUnit | "QTY";
  label?: React.ReactNode;
  animate?: CountUpOptions | false;
  size?: "md" | "lg" | "xl";
  className?: string;
}) {
  const format = unit === "USDC" ? formatUsdcNumber : formatInt;
  const { t } = useT();
  const unitText = unit === "KRW" ? t("원").trim() : unit === "USDC" ? "USDC" : t("개").trim();
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {label && <div className="text-[13px] font-medium text-muted-foreground">{label}</div>}
      <div
        className={cn(
          "flex items-baseline gap-1 font-bold tracking-tight text-foreground",
          size === "md" && "text-[22px]",
          size === "lg" && "text-[28px]",
          size === "xl" && "text-[34px] leading-tight",
        )}
      >
        {animate ? (
          <CountUp value={value} format={format} {...animate} />
        ) : (
          <span className="num">{format(value)}</span>
        )}
        <span
          className={cn(
            "font-semibold text-foreground/80",
            size === "md" ? "text-[17px]" : "text-[20px]",
          )}
        >
          {unitText}
        </span>
      </div>
    </div>
  );
}

/** ▲ +24.0% (빨강) / ▼ −0.6% (파랑) / 0.0% (회색). change를 주면 금액도 붙인다. */
export function PriceChange({
  pct,
  change,
  variant = "text",
  className,
}: {
  pct: number;
  change?: number;
  variant?: "text" | "pill";
  className?: string;
}) {
  const rounded = Number(pct.toFixed(1));
  const dir = rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
  const arrow = dir === "up" ? "▲" : dir === "down" ? "▼" : "";
  return (
    <span
      className={cn(
        "num inline-flex items-center gap-1 font-semibold whitespace-nowrap",
        dir === "up" && "text-up",
        dir === "down" && "text-down",
        dir === "flat" && "text-muted-foreground",
        variant === "pill" && "rounded-md px-1.5 py-0.5 text-[13px]",
        variant === "pill" && dir === "up" && "bg-up-soft",
        variant === "pill" && dir === "down" && "bg-down-soft",
        variant === "pill" && dir === "flat" && "bg-muted",
        className,
      )}
    >
      {arrow && <span aria-hidden className="text-[0.75em]">{arrow}</span>}
      {change !== undefined && change !== 0 && <span>{formatKRW(Math.abs(change))}</span>}
      <span>{formatPct(rounded)}</span>
    </span>
  );
}
