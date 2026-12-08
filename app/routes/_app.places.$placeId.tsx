// S10 가게 화면: 이름, 주소, 지도, 분류, 앱의 좋아요 수, ITO 단계. 좋아요는 가게마다 한 번.
// 이 action(intent=like)은 S08의 좋아요 시트도 fetcher로 부른다.
import { ArrowUpRight, Heart, MapPin, Store } from "lucide-react";
import { data, Link, useFetcher } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { formatInt, formatKRW } from "~/components/format";
import { PriceChange } from "~/components/money";
import { EmptyState, Page, Section } from "~/components/page";
import { PlaceThumb } from "~/components/place-row";
import { StageSteps } from "~/components/status";
import { useT } from "~/lib/i18n";
import type { ActionResult, PlaceDetail } from "~/lib/types";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/_app.places.$placeId";

export function meta({ data }: Route.MetaArgs) {
  return [{ title: `${data?.place?.name ?? "가게"} · 부산픽` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const place = await service.getPlace(viewer.id, params.placeId);
  if (!place) return data({ place: null }, { status: 404 });
  return { place };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { viewer, service } = await requireViewer(request);
  const form = await request.formData();
  if (form.get("intent") !== "like") {
    return { ok: false as const, error: "알 수 없는 요청이에요." };
  }
  return service.like(viewer.id, params.placeId);
}

export default function PlacePage({ loaderData }: Route.ComponentProps) {
  const { place } = loaderData;
  const { t } = useT();
  if (!place) {
    return (
      <>
        <AppBar title={t("가게")} back="/places" />
        <Page>
          <EmptyState icon={Store} title={t("가게를 찾을 수 없어요")} description={t("목록에서 다시 골라 주세요.")} />
        </Page>
      </>
    );
  }
  return (
    <>
      <AppBar title={t(place.name)} back="/places" />
      <Page className="gap-6">
        <div className="relative overflow-hidden rounded-xl bg-surface">
          <img
            src={place.mapImageUrl}
            alt={t("{name} 위치 지도", { name: t(place.name) })}
            className="aspect-[16/9] w-full object-cover"
            loading="lazy"
          />
          <a
            href={place.kakaoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute right-3 bottom-3 inline-flex h-8 items-center gap-1 rounded-full bg-background px-3 text-[13px] font-semibold ring-1 ring-border"
          >
            {t("카카오맵에서 보기")}
            <ArrowUpRight aria-hidden className="size-3.5" />
          </a>
        </div>

        <div className="flex items-start gap-3">
          <PlaceThumb category={place.category} src={place.imageUrl} className="size-14 rounded-2xl" />
          <div className="min-w-0 flex-1">
          <h2 className="text-[24px] leading-tight font-bold tracking-tight">{t(place.name)}</h2>
          <p className="mt-1.5 flex items-start gap-1 text-[14px] text-muted-foreground">
            <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              {t(place.category)} · {place.roadAddress ?? place.address}
            </span>
          </p>
          </div>
        </div>

        <LikeRow place={place} />

        <div className="h-px bg-border/80" />

        <Section title={t("ITO 단계")}>
          <StageSteps stage={place.stage} />
          <StageDetail place={place} />
        </Section>
      </Page>
    </>
  );
}

function LikeRow({ place }: { place: PlaceDetail }) {
  const { t } = useT();
  const fetcher = useFetcher<ActionResult<{ likes: number }>>();
  const pending = fetcher.state !== "idle";
  const liked = place.liked || pending || fetcher.data?.ok === true;
  const likes =
    pending && !place.liked ? place.likes + 1 : fetcher.data?.ok ? Math.max(place.likes, fetcher.data.likes) : place.likes;
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="flex items-center gap-1.5 text-[15px]">
        <Heart aria-hidden className={cn("size-5", liked ? "fill-brand text-brand" : "text-muted-foreground")} />
        <span className="num font-bold">{formatInt(likes)}</span>
        <span className="text-muted-foreground">{t("명이 좋아해요")}</span>
      </p>
      <fetcher.Form method="post">
        <input type="hidden" name="intent" value="like" />
        <CTAButton
          type="submit"
          size="sm"
          tone={liked ? "secondary" : "primary"}
          disabled={liked}
          aria-pressed={liked}
          className="disabled:opacity-100"
        >
          <Heart aria-hidden className={cn("size-4", liked && "fill-current")} />
          {liked ? t("좋아요 누름") : t("좋아요")}
        </CTAButton>
      </fetcher.Form>
      {fetcher.data && !fetcher.data.ok && (
        <span role="alert" className="sr-only">
          {t(fetcher.data.error)}
        </span>
      )}
    </div>
  );
}

function StageDetail({ place }: { place: PlaceDetail }) {
  const { t } = useT();
  if (place.stage === "subscribing" && place.itoId) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-brand-soft px-4 py-3.5">
        <div>
          <p className="text-[15px] font-bold">{t("청약 중이에요")}</p>
          <p className="text-[13px] text-muted-foreground">{t("공고에서 조건과 진행률을 볼 수 있어요")}</p>
        </div>
        <CTAButton asChild size="sm">
          <Link to={`/invest/ito/${place.itoId}`}>{t("ITO 공고")}</Link>
        </CTAButton>
      </div>
    );
  }
  if (place.stage === "trading" && place.marketId) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3.5">
        <Link to={`/invest/market/${place.marketId}`} className="min-w-0">
          <p className="text-[13px] text-muted-foreground">{t("지금 값")}</p>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="num text-[20px] font-bold">{formatKRW(place.price ?? 0)}</span>
            {place.changePct !== undefined && <PriceChange pct={place.changePct} className="text-[13px]" />}
          </p>
        </Link>
        <CTAButton asChild size="sm">
          <Link to={`/invest/market/${place.marketId}/trade?side=buy`}>{t("매수")}</Link>
        </CTAButton>
      </div>
    );
  }
  if (place.stage === "collecting") {
    return (
      <p className="text-[14px] leading-relaxed text-muted-foreground">
        {t("좋아요를 모으는 중이에요. 좋아요가 많이 모이면 DB증권이 ITO를 제안해요. 제안 전에 좋아요를 누르면 우선 청약 대상이 돼요.")}
      </p>
    );
  }
  return (
    <p className="text-[14px] leading-relaxed text-muted-foreground">
      {t("아직 ITO 대상이 아니에요. 좋아요가 많이 모이면 DB증권이 ITO를 제안할 수 있어요.")}
    </p>
  );
}
