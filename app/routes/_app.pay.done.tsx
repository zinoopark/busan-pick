// S08 결제 완료와 좋아요 묻기: 결제 장면과 좋아요 장면을 잇는다(PRD 5.2).
import { Heart } from "lucide-react";
import { useState } from "react";
import { Link, redirect, useFetcher } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { BottomSheet } from "~/components/bottom-sheet";
import { CTAButton } from "~/components/buttons";
import { formatInt } from "~/components/format";
import { Money } from "~/components/money";
import { BottomCTA, Page, ResultHero } from "~/components/page";
import { decodeResult, isTxList } from "~/components/result-param";
import { TxLink } from "~/components/tx";
import { useT } from "~/lib/i18n";
import type { ActionResult, Tx } from "~/lib/types";

import type { Route } from "./+types/_app.pay.done";

type PayResult = { placeId: string; shopName: string; amount: number; txs: Tx[] };

function isPayResult(v: unknown): v is PayResult {
  const r = v as Partial<PayResult> | null;
  return (
    !!r &&
    typeof r.placeId === "string" &&
    typeof r.shopName === "string" &&
    typeof r.amount === "number" &&
    isTxList(r.txs)
  );
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "결제 완료 · 부산픽" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const result = decodeResult(new URL(request.url).searchParams.get("r"), isPayResult);
  if (!result) throw redirect("/wallet");
  const place = await service.getPlace(viewer.id, result.placeId);
  return { result, place };
}

export default function PayDone({ loaderData }: Route.ComponentProps) {
  const { result, place } = loaderData;
  const like = useFetcher<ActionResult<{ likes: number }>>();
  const [open, setOpen] = useState(() => !!place && !place.liked);
  const busy = like.state !== "idle";
  const justLiked = !busy && like.data?.ok === true;
  const liked = !!place?.liked || justLiked;
  const likes = like.data?.ok ? like.data.likes : (place?.likes ?? 0);
  const { t } = useT();
  const [likedPre, likedPost] = t("{shop}에 좋아요를 눌렀어요.").split("{shop}");

  return (
    <>
      <AppBar title={t("결제 완료")} />
      <Page className="gap-6">
        <ResultHero
          title={<Money value={result.amount} className="text-[30px]" />}
          description={t("{shop}에 결제했어요", { shop: t(result.shopName) })}
        >
          <div className="mt-4 flex flex-col items-center gap-1">
            {result.txs.map((tx) => (
              <TxLink key={tx.signature} tx={tx} />
            ))}
          </div>
        </ResultHero>

        {place && liked && (
          <div className="flex items-center gap-3 rounded-xl bg-brand-soft px-4 py-3.5">
            <Heart aria-hidden className="size-5 shrink-0 fill-brand text-brand" />
            <p className="text-[14px] leading-snug">
              {likedPre}
              <span className="font-bold">{t(place.name)}</span>
              {likedPost}{" "}
              <span className="text-muted-foreground">{t("ITO 제안 전에 누른 좋아요는 우선 청약 대상이 돼요.")}</span>
            </p>
          </div>
        )}
        {place && !liked && !open && (
          <CTAButton tone="secondary" size="md" onClick={() => setOpen(true)}>
            <Heart aria-hidden className="size-4" />
            {t("이 가게에 좋아요 누르기")}
          </CTAButton>
        )}

        <BottomCTA className="grid grid-cols-2 gap-2">
          <CTAButton asChild tone="neutral">
            <Link to={`/places/${result.placeId}`}>{t("가게 보기")}</Link>
          </CTAButton>
          <CTAButton asChild>
            <Link to="/wallet">{t("지갑으로")}</Link>
          </CTAButton>
        </BottomCTA>
      </Page>

      {place && (
        <BottomSheet
          open={open}
          onOpenChange={setOpen}
          align="center"
          title={justLiked ? t("좋아요를 눌렀어요") : t("이 가게에 좋아요를 누르시겠습니까?")}
          description={
            <>
              {t(place.name)} ·
              <Heart aria-hidden className="size-3.5 fill-current" />
              <span className="num">{formatInt(likes)}</span>
            </>
          }
        >
          <div className="flex flex-col gap-4 pt-1">
            <p className="text-center text-[13px] leading-relaxed text-muted-foreground">
              {justLiked
                ? t("좋아요가 많이 모이면 DB증권이 ITO를 제안해요. 제안 전에 누른 사람은 우선 청약 대상이 돼요.")
                : t("좋아요가 많이 모인 가게에 DB증권이 ITO를 제안해요. 제안 전에 누르면 우선 청약 대상이 돼요.")}
            </p>
            {like.data && !like.data.ok && (
              <p role="alert" className="text-center text-[13px] font-medium text-destructive">
                {t(like.data.error)}
              </p>
            )}
            {justLiked ? (
              <CTAButton onClick={() => setOpen(false)}>{t("확인")}</CTAButton>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <CTAButton tone="neutral" onClick={() => setOpen(false)}>
                  {t("나중에")}
                </CTAButton>
                <like.Form method="post" action={`/places/${place.id}`}>
                  <input type="hidden" name="intent" value="like" />
                  <CTAButton type="submit" loading={busy} loadingText={t("누르는 중")}>
                    <Heart aria-hidden className="size-5" />
                    {t("좋아요")}
                  </CTAButton>
                </like.Form>
              </div>
            )}
          </div>
        </BottomSheet>
      )}
    </>
  );
}
