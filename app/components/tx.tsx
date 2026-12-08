// 온체인 거래의 "검증 기록 보기"(PRD 5.7)와 기록하는 동안의 모습.
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import { useState } from "react";

import { useT } from "~/lib/i18n";
import type { Tx } from "~/lib/types";
import { cn } from "~/lib/utils";

/** 솔라나 시험망 탐색기에서 거래를 새 탭으로 연다 */
export function TxLink({
  tx,
  withLabel = false,
  className,
}: {
  tx: Tx;
  withLabel?: boolean;
  className?: string;
}) {
  const { t } = useT();
  return (
    <a
      href={tx.explorerUrl}
      target="_blank"
      rel="noopener noreferrer"
      title={t("{label} 거래를 솔라나 탐색기에서 열어요", { label: t(tx.label) })}
      className={cn(
        "inline-flex items-center gap-1 text-[13px] font-semibold whitespace-nowrap text-brand underline-offset-4 hover:underline",
        className,
      )}
    >
      {withLabel && <span className="font-medium text-muted-foreground">{t(tx.label)} ·</span>}
      {t("검증 기록 보기")}
      <ArrowUpRight aria-hidden className="size-3.5" strokeWidth={2.5} />
    </a>
  );
}

/** 거래 여러 건. 줄마다 거래 이름과 "검증 기록 보기" */
export function TxList({ txs, limit, className }: { txs: Tx[]; limit?: number; className?: string }) {
  const [expanded, setExpanded] = useState(false);
  const { t } = useT();
  if (txs.length === 0) return null;
  const visible = limit && !expanded ? txs.slice(0, limit) : txs;
  const hidden = txs.length - visible.length;
  return (
    <ul className={cn("stagger flex flex-col", className)}>
      {visible.map((tx) => (
        <li
          key={tx.signature}
          className="flex items-center justify-between gap-3 border-b border-border/70 py-2.5 last:border-b-0"
        >
          <span className="min-w-0 truncate text-[13px] text-muted-foreground">{t(tx.label)}</span>
          <TxLink tx={tx} />
        </li>
      ))}
      {hidden > 0 && (
        <li className="pt-2">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="text-[13px] font-semibold text-muted-foreground underline-offset-4 hover:underline"
          >
            {t("{n}건 더 보기", { n: hidden })}
          </button>
        </li>
      )}
    </ul>
  );
}

/** 거래를 보내고 기다리는 동안 */
export function TxPending({
  label = "솔라나 시험망에 기록하는 중이에요",
  variant = "inline",
  className,
}: {
  label?: string;
  variant?: "inline" | "card";
  className?: string;
}) {
  const { t } = useT();
  if (variant === "card") {
    return (
      <div
        role="status"
        className={cn("flex items-center gap-3 rounded-xl bg-surface px-4 py-3.5", className)}
      >
        <LoaderCircle aria-hidden className="size-5 shrink-0 animate-spin text-brand" />
        <div className="min-w-0">
          <p className="text-[14px] font-semibold">{t(label)}</p>
          <p className="text-[12px] text-muted-foreground">
            {t("기록이 끝나면 누구나 탐색기에서 확인할 수 있어요.")}
          </p>
        </div>
      </div>
    );
  }
  return (
    <span role="status" className={cn("inline-flex items-center gap-2", className)}>
      <LoaderCircle aria-hidden className="size-4 animate-spin" />
      {t(label)}
    </span>
  );
}
