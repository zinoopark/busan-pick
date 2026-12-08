// 지갑 홈 위쪽의 앱 안 알림 띠(PRD 5.2): ITO 우선 배정 알림, ITO 소식, 상장, 배당.
import { BadgeCheck, Bell, ChevronRight, Coins, Gift, type LucideIcon } from "lucide-react";
import { Link } from "react-router";

import { useT } from "~/lib/i18n";
import type { Notice } from "~/lib/types";
import { cn } from "~/lib/utils";

const ICON: Record<Notice["kind"], LucideIcon> = {
  priority: BadgeCheck,
  ito: Bell,
  listed: Coins,
  dividend: Gift,
};

export function NoticeBand({ notice, className }: { notice: Notice; className?: string }) {
  const Icon = ICON[notice.kind];
  const { t } = useT();
  const body = (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl px-4 py-3.5",
        notice.kind === "priority" ? "bg-brand-soft" : "bg-surface",
        className,
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
          notice.kind === "priority" ? "bg-brand text-brand-foreground" : "bg-background text-brand",
        )}
      >
        <Icon aria-hidden className="size-4" strokeWidth={2.4} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-snug font-bold">{t(notice.title)}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{t(notice.body)}</p>
      </div>
      {notice.href && (
        <span className="mt-1 inline-flex shrink-0 items-center text-[13px] font-semibold text-brand-strong">
          {t("보기")}
          <ChevronRight aria-hidden className="size-4" />
        </span>
      )}
    </div>
  );
  return notice.href ? (
    <Link to={notice.href} aria-label={t("알림: {title}", { title: t(notice.title) })} className="block rounded-xl transition-opacity active:opacity-80">
      {body}
    </Link>
  ) : (
    <div role="status" aria-label={t("알림")}>
      {body}
    </div>
  );
}
