// 모든 화면 맨 위의 한 줄 띠(PRD 5장). 실제 가게 이름이 나오므로 가상 시나리오임을 밝힌다.
import { Info } from "lucide-react";

import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

import { LangModeButton } from "./lang-mode";

export const DEMO_BANNER_TEXT = "해커톤 시연용 가상 시나리오입니다";

export function DemoBanner({ sticky = true, className }: { sticky?: boolean; className?: string }) {
  const { t } = useT();
  return (
    <div
      role="note"
      className={cn(
        "z-40 bg-foreground pt-[env(safe-area-inset-top)] text-background",
        sticky && "sticky top-0",
        className,
      )}
    >
      <div className="relative flex h-7 items-center justify-center">
        <p className="flex min-w-0 items-center gap-1.5 px-16 text-[12px] font-medium tracking-tight">
          <Info aria-hidden className="size-3.5 opacity-70" />
          <span className="truncate">{t(DEMO_BANNER_TEXT)}</span>
        </p>
        <LangModeButton className="absolute right-1.5" />
      </div>
    </div>
  );
}
