// 로고: "부산픽" 글자 + 보라 점. 앱 아이콘: 보라 바탕 흰 "픽". docs/DECISIONS.md "디자인 시스템".
import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

export function Logo({ className }: { className?: string }) {
  const { t } = useT();
  return (
    <span
      className={cn("inline-flex items-baseline font-extrabold tracking-[-0.04em] text-foreground", className)}
      aria-label={t("부산픽")}
    >
      {t("부산픽")}
      <span aria-hidden className="ml-[0.08em] inline-block size-[0.26em] rounded-full bg-brand" />
    </span>
  );
}

export function AppIcon({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-12 items-center justify-center rounded-[28%] bg-brand text-[1.35rem] font-extrabold tracking-tight text-brand-foreground",
        className,
      )}
    >
      픽
    </span>
  );
}
