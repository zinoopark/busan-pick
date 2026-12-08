// 마켓 목록의 한 줄: 토큰 표시, 이름, 공모가(묶음 상품은 기준가), 지금 값과 오르내림.
import { Link } from "react-router";

import type { MarketItem } from "~/lib/types";
import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

import { formatKRW, formatQty } from "./format";
import { PriceChange } from "./money";
import { Tag } from "./status";

export function TokenAvatar({
  symbol,
  kind,
  className,
}: {
  symbol: string;
  kind: MarketItem["kind"];
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-full text-[13px] font-bold tracking-tight",
        kind === "bundle" ? "bg-foreground text-background" : "bg-brand-soft text-brand-strong",
        className,
      )}
    >
      {symbol.slice(0, 2)}
    </span>
  );
}

export function TokenRow({ item, className }: { item: MarketItem; className?: string }) {
  const { t } = useT();
  const [holdPre, holdPost = ""] = t("보유 {qty}").split("{qty}");
  return (
    <Link
      to={`/invest/market/${item.id}`}
      className={cn(
        "-mx-5 flex items-center gap-3 px-5 py-3.5 transition-colors active:bg-surface",
        className,
      )}
    >
      <TokenAvatar symbol={item.symbol} kind={item.kind} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[15px] font-semibold">
          <span className="truncate">{t(item.name)}</span>
          {item.kind === "bundle" && <Tag>{t("묶음")}</Tag>}
        </p>
        <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
          {t(item.kind === "bundle" ? "기준가" : "공모가")} <span className="num">{formatKRW(item.basePrice)}</span>
          {item.holding > 0 && (
            <>
              {" · "}
              {holdPre}
              <span className="num">{formatQty(item.holding)}</span>
              {holdPost}
            </>
          )}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <span className="num text-[16px] font-bold">{formatKRW(item.price)}</span>
        <PriceChange pct={item.changePct} className="text-[13px]" />
      </div>
    </Link>
  );
}
