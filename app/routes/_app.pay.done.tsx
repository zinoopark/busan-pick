// S08 결제 완료와 좋아요 묻기: 결제 장면과 좋아요 장면을 잇는다(PRD 5.2).
import { Heart } from "lucide-react";
import { useState } from "react";
import { Link, redirect, useFetcher } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { formatInt } from "~/components/format";
import { Money } from "~/components/money";
import { BottomCTA, Page, ResultHero } from "~/components/page";
import { decodeResult, isTxList } from "~/components/result-param";
import { TxLink } from "~/components/tx";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "~/components/ui/drawer";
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

  return (
    <>
      <AppBar title="결제 완료" />
      <Page className="gap-6">
        <ResultHero
          title={<Money value={result.amount} className="text-[30px]" />}
          description={`${result.shopName}에 결제했어요`}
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
              <span className="font-bold">{place.name}</span>에 좋아요를 눌렀어요.{" "}
              <span className="text-muted-foreground">ITO 제안 전에 누른 좋아요는 우선 청약 대상이 돼요.</span>
            </p>
          </div>
        )}
        {place && !liked && !open && (
          <CTAButton tone="secondary" size="md" onClick={() => setOpen(true)}>
            <Heart aria-hidden className="size-4" />
            이 가게에 좋아요 누르기
          </CTAButton>
        )}

        <BottomCTA className="grid grid-cols-2 gap-2">
          <CTAButton asChild tone="neutral">
            <Link to={`/places/${result.placeId}`}>가게 보기</Link>
          </CTAButton>
          <CTAButton asChild>
            <Link to="/wallet">지갑으로</Link>
          </CTAButton>
        </BottomCTA>
      </Page>

      {place && (
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerContent className="mx-auto w-full max-w-[430px]">
            <DrawerHeader className="px-5 pt-4">
              <DrawerTitle className="text-[19px] font-bold">
                {justLiked ? "좋아요를 눌렀어요" : "이 가게에 좋아요를 누르시겠습니까?"}
              </DrawerTitle>
              <DrawerDescription className="flex items-center justify-center gap-1 text-[14px]">
                {place.name} ·
                <Heart aria-hidden className="size-3.5 fill-current" />
                <span className="num">{formatInt(likes)}</span>
              </DrawerDescription>
            </DrawerHeader>
            <div className="flex flex-col gap-4 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <p className="text-center text-[13px] leading-relaxed text-muted-foreground">
                {justLiked
                  ? "좋아요가 많이 모이면 DB증권이 ITO를 제안해요. 제안 전에 누른 사람은 우선 청약 대상이 돼요."
                  : "좋아요가 많이 모인 가게에 DB증권이 ITO를 제안해요. 제안 전에 누르면 우선 청약 대상이 돼요."}
              </p>
              {like.data && !like.data.ok && (
                <p role="alert" className="text-center text-[13px] font-medium text-destructive">
                  {like.data.error}
                </p>
              )}
              {justLiked ? (
                <CTAButton onClick={() => setOpen(false)}>확인</CTAButton>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <CTAButton tone="neutral" onClick={() => setOpen(false)}>
                    나중에
                  </CTAButton>
                  <like.Form method="post" action={`/places/${place.id}`}>
                    <input type="hidden" name="intent" value="like" />
                    <CTAButton type="submit" loading={busy} loadingText="누르는 중">
                      <Heart aria-hidden className="size-5" />
                      좋아요
                    </CTAButton>
                  </like.Form>
                </div>
              )}
            </div>
          </DrawerContent>
        </Drawer>
      )}
    </>
  );
}
