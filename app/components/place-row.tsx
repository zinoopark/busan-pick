// 맛집 목록의 한 줄: 순위, 그림, 이름, 분류·동네·좋아요, ITO 단계.
import {
  Beef,
  Fish,
  Heart,
  Pizza,
  Soup,
  UtensilsCrossed,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import type { PlaceSummary } from "~/lib/types";
import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

import { formatInt, formatKRW } from "./format";
import { PriceChange } from "./money";
import { StageChip } from "./status";

function iconFor(category: string): LucideIcon {
  if (/피자/.test(category)) return Pizza;
  if (/국밥|삼계탕|칼국수|밀면|복국|완당|국수|탕/.test(category)) return Soup;
  if (/호떡|만두|떡볶이|빵/.test(category)) return Wheat;
  if (/장어|회|생선|해물|낙지/.test(category)) return Fish;
  if (/갈비|고기|곱창|낙곱새|곰장어/.test(category)) return Beef;
  return UtensilsCrossed;
}

export function PlaceThumb({
  category,
  src,
  className,
}: {
  category: string;
  /** 가게 사진. 없거나 못 불러오면 분류 그림 */
  src?: string;
  className?: string;
}) {
  const Icon = iconFor(category);
  const [broken, setBroken] = useState(false);
  if (src && !broken) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={cn("size-11 shrink-0 rounded-xl bg-surface object-cover", className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

/** "부산 중구 광복중앙로 31" → "중구" */
export function districtOf(address: string) {
  const parts = address.split(/\s+/);
  return (parts[0] === "부산" || parts[0]?.startsWith("부산") ? parts[1] : parts[0]) ?? "";
}

export function PlaceRow({
  place,
  rank,
  className,
}: {
  place: PlaceSummary;
  rank?: number;
  className?: string;
}) {
  const { t } = useT();
  return (
    <Link
      to={`/places/${place.id}`}
      className={cn(
        "-mx-5 flex items-center gap-3 px-5 py-3 transition-colors active:bg-surface",
        className,
      )}
    >
      {rank !== undefined && (
        <span
          className={cn(
            "num w-6 shrink-0 text-center text-[16px] font-bold whitespace-nowrap",
            rank <= 3 ? "text-brand" : "text-muted-foreground",
          )}
        >
          {rank}
        </span>
      )}
      <PlaceThumb category={place.category} src={place.imageUrl} />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold">{t(place.name)}</span>
          {place.stage && <StageChip stage={place.stage} size="sm" />}
        </p>
        <p className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-muted-foreground">
          <span>{t(place.category)}</span>
          <span aria-hidden>·</span>
          <span>{t(districtOf(place.address))}</span>
          <span aria-hidden>·</span>
          <Heart
            aria-label={t("좋아요")}
            className={cn("size-3", place.liked ? "fill-brand text-brand" : "fill-current")}
          />
          <span className="num">{formatInt(place.likes)}</span>
        </p>
      </div>
      {place.stage === "trading" && place.price !== undefined && (
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="num text-[15px] font-semibold">{formatKRW(place.price)}</span>
          {place.changePct !== undefined && (
            <PriceChange pct={place.changePct} className="text-[12px]" />
          )}
        </div>
      )}
    </Link>
  );
}
