// 금액·수량 입력: 큰 숫자, 숫자 자판, 단위(원/USDC/개), 빠른 채우기 칩, 수량 +/−.
import { Minus, Plus } from "lucide-react";
import { useId } from "react";

import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

import { floorUsdc, type AmountUnit } from "./format";

export type QuickChip = {
  label: string;
  /** 넣을 값, 또는 지금 값을 받아 새 값을 돌려주는 함수(예: +1만) */
  value: number | ((current: number) => number);
};

const UNIT_LABEL: Record<AmountUnit, string> = { KRW: "원", USDC: "USDC", QTY: "개" };

/** 입력 글자를 단위에 맞는 숫자 글자로(쉼표 없이) */
export function sanitizeAmount(input: string, unit: AmountUnit): string {
  if (unit === "USDC") {
    let s = input.replace(/[^\d.]/g, "");
    const dot = s.indexOf(".");
    if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, "").slice(0, 2);
    s = s.replace(/^0+(?=\d)/, "");
    if (s.startsWith(".")) s = `0${s}`;
    return s.slice(0, 15);
  }
  return input.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 12);
}

/** 숫자를 입력 글자로 */
export function amountToRaw(n: number, unit: AmountUnit): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  if (unit === "USDC") return String(floorUsdc(n));
  return String(Math.floor(n));
}

function displayOf(raw: string): string {
  if (!raw) return "";
  const [int, frac] = raw.split(".");
  const intText = Number(int || "0").toLocaleString("ko-KR");
  return frac !== undefined ? `${intText}.${frac}` : intText;
}

export function AmountInput({
  value,
  onChange,
  unit,
  label,
  name,
  chips,
  min = 0,
  max,
  stepper = false,
  error,
  helper,
  autoFocus,
  disabled,
  id,
  className,
}: {
  value: string;
  onChange: (raw: string) => void;
  unit: AmountUnit;
  label?: React.ReactNode;
  /** 폼으로 보낼 때의 이름(쉼표 없는 값이 숨은 입력으로 간다) */
  name?: string;
  chips?: QuickChip[];
  min?: number;
  max?: number;
  stepper?: boolean;
  error?: React.ReactNode;
  helper?: React.ReactNode;
  autoFocus?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const current = Number(value) || 0;
  const text = displayOf(value);
  const { t } = useT();

  const clamp = (n: number) => {
    let v = Math.max(min, n);
    if (max !== undefined) v = Math.min(max, v);
    return v;
  };
  const set = (n: number) => onChange(amountToRaw(clamp(n), unit));

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {label && (
        <label htmlFor={inputId} className="text-[14px] font-medium text-muted-foreground">
          {label}
        </label>
      )}
      <div
        className={cn(
          "flex items-center gap-2 border-b-2 pb-2 transition-colors",
          error ? "border-destructive" : "border-border focus-within:border-brand",
          disabled && "opacity-50",
        )}
      >
        {stepper && (
          <StepButton label={t("하나 빼기")} disabled={disabled || current <= min} onClick={() => set(current - 1)}>
            <Minus className="size-5" />
          </StepButton>
        )}
        <input
          id={inputId}
          type="text"
          inputMode={unit === "USDC" ? "decimal" : "numeric"}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="0"
          autoFocus={autoFocus}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          value={text}
          onChange={(e) => onChange(sanitizeAmount(e.target.value, unit))}
          className={cn(
            "num w-full min-w-0 flex-1 bg-transparent font-bold tracking-tight outline-none placeholder:text-muted-foreground/40",
            text.length > 11 ? "text-[26px]" : "text-[32px]",
            stepper && "text-center",
          )}
        />
        <span className="shrink-0 text-[22px] font-semibold text-foreground/70">{t(UNIT_LABEL[unit]).trim()}</span>
        {stepper && (
          <StepButton
            label={t("하나 더하기")}
            disabled={disabled || (max !== undefined && current >= max)}
            onClick={() => set(current + 1)}
          >
            <Plus className="size-5" />
          </StepButton>
        )}
        {name && <input type="hidden" name={name} value={value} />}
      </div>
      {(error || helper) && (
        <p
          role={error ? "alert" : undefined}
          className={cn("text-[13px]", error ? "font-medium text-destructive" : "text-muted-foreground")}
        >
          {error ?? helper}
        </p>
      )}
      {chips && chips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={disabled}
              onClick={() => set(typeof chip.value === "function" ? chip.value(current) : chip.value)}
              className="h-8 rounded-full bg-surface px-3.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-50"
            >
              {t(chip.label)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StepButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-foreground transition active:scale-95 disabled:opacity-40"
    >
      {children}
    </button>
  );
}
