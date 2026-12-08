// 아래 탭 넷: 지갑 / 맛집 / 투자 / 내 자산(PRD 2.1).
import { ChartCandlestick, ChartPie, UtensilsCrossed, Wallet, type LucideIcon } from "lucide-react";
import { Link, useLocation } from "react-router";

import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

type Tab = { to: string; label: string; icon: LucideIcon; match: string[] };

export const TABS: Tab[] = [
  { to: "/wallet", label: "지갑", icon: Wallet, match: ["/wallet", "/pay"] },
  { to: "/places", label: "맛집", icon: UtensilsCrossed, match: ["/places"] },
  { to: "/invest", label: "투자", icon: ChartCandlestick, match: ["/invest"] },
  { to: "/me", label: "내 자산", icon: ChartPie, match: ["/me"] },
];

export function BottomTabs({
  activePath,
  sticky = true,
  className,
}: {
  /** /design 미리보기처럼 주소와 다르게 보일 때 */
  activePath?: string;
  sticky?: boolean;
  className?: string;
}) {
  const location = useLocation();
  const path = activePath ?? location.pathname;
  const { t } = useT();
  return (
    <nav
      aria-label={t("주요 메뉴")}
      className={cn(
        "z-30 border-t border-border/70 bg-background pb-[env(safe-area-inset-bottom)]",
        sticky && "sticky bottom-0",
        className,
      )}
    >
      <ul className="grid h-16 grid-cols-4">
        {TABS.map((tab) => {
          const active = tab.match.some((m) => path === m || path.startsWith(`${m}/`));
          const Icon = tab.icon;
          return (
            <li key={tab.to}>
              <Link
                to={tab.to}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-[color,transform] duration-200 active:scale-95",
                  active ? "text-foreground" : "text-muted-foreground/70 hover:text-muted-foreground",
                )}
              >
                <Icon
                  key={active ? "on" : "off"}
                  aria-hidden
                  className={cn("size-6", active && "animate-tab-pop")}
                  strokeWidth={active ? 2.3 : 1.8}
                />
                {t(tab.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
