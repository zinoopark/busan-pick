// S02 본인확인(더미): 여권 사진을 올리는 것처럼 보이고, 누르면 바로 "확인 완료". 끝나면 지갑을 만들고 지갑 홈으로.
import { Check, CircleCheck, ImageUp, LoaderCircle, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Form, redirect, useNavigation } from "react-router";

import { getService } from "~/.server/service";
import { readViewerId } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { DemoBanner } from "~/components/demo-banner";
import { PhoneFrame } from "~/components/phone-frame";
import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/verify";

export function meta({}: Route.MetaArgs) {
  return [{ title: "본인확인 · 부산픽" }];
}

async function viewerOrRedirect(request: Request) {
  const viewerId = await readViewerId(request);
  if (!viewerId) throw redirect("/");
  const service = await getService();
  const viewer = await service.getViewer(viewerId);
  if (!viewer) throw redirect("/");
  return { viewer, service };
}

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer } = await viewerOrRedirect(request);
  if (viewer.verified) throw redirect("/wallet");
  return null;
}

export async function action({ request }: Route.ActionArgs) {
  const { viewer, service } = await viewerOrRedirect(request);
  if (!viewer.verified) await service.verify(viewer.id);
  return redirect("/wallet?welcome=1");
}

type Phase = "idle" | "checking" | "done";

export default function Verify() {
  const [phase, setPhase] = useState<Phase>("idle");
  const navigation = useNavigation();
  const submitting = navigation.state !== "idle";
  const { t } = useT();

  useEffect(() => {
    if (phase !== "checking") return;
    const id = window.setTimeout(() => setPhase("done"), 1300);
    return () => window.clearTimeout(id);
  }, [phase]);

  return (
    <PhoneFrame>
      <DemoBanner />
      <AppBar title={t("본인확인")} />
      <main className="flex flex-1 flex-col px-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <SignupSteps current={1} />
        <h2 className="mt-7 text-[22px] font-bold tracking-tight">{t("여권 사진을 올려 주세요")}</h2>
        <p className="mt-2 text-[15px] text-muted-foreground">
          {t("청약과 마켓 거래를 하려면 본인확인이 필요해요.")}
        </p>

        <PassportCard phase={phase} className="mt-6" />

        <div className="mt-4">
          {phase === "idle" && (
            <CTAButton tone="neutral" size="md" onClick={() => setPhase("checking")}>
              <ImageUp aria-hidden className="size-5" />
              {t("사진 올리기")}
            </CTAButton>
          )}
          {phase === "checking" && (
            <div role="status" className="flex h-12 items-center justify-center gap-2 text-[15px] font-semibold text-muted-foreground">
              <LoaderCircle aria-hidden className="size-5 animate-spin text-brand" />
              {t("여권을 확인하는 중이에요")}
            </div>
          )}
          {phase === "done" && (
            <div role="status" className="flex items-center gap-3 rounded-xl bg-brand-soft px-4 py-3.5">
              <CircleCheck aria-hidden className="size-6 shrink-0 text-brand" />
              <div>
                <p className="text-[15px] font-bold">{t("확인 완료")}</p>
                <p className="text-[13px] text-muted-foreground">{t("이제 지갑을 쓸 수 있어요")}</p>
              </div>
            </div>
          )}
        </div>

        <p className="mt-3 text-[12px] text-muted-foreground">
          {t("시연용 본인확인이라 사진은 실제로 올라가지 않아요.")}
        </p>

        <Form method="post" className="mt-auto pt-8">
          <CTAButton
            type="submit"
            disabled={phase !== "done"}
            loading={submitting}
            loadingText={t("지갑을 만드는 중이에요")}
          >
            {t("시작하기")}
          </CTAButton>
        </Form>
      </main>
    </PhoneFrame>
  );
}

const SIGNUP_STEPS = ["구글 로그인", "본인확인", "지갑 만들기"];

function SignupSteps({ current }: { current: number }) {
  const { t } = useT();
  return (
    <ol className="flex items-center gap-2 pt-2 text-[13px] font-semibold">
      {SIGNUP_STEPS.map((step, i) => (
        <li key={step} className="flex items-center gap-2">
          <span
            className={cn(
              "flex size-5 items-center justify-center rounded-full text-[11px]",
              i < current && "bg-brand text-brand-foreground",
              i === current && "bg-foreground text-background",
              i > current && "bg-muted text-muted-foreground",
            )}
          >
            {i < current ? <Check aria-label={t("끝남")} className="size-3" strokeWidth={3} /> : i + 1}
          </span>
          <span className={i === current ? "text-foreground" : "text-muted-foreground"}>{t(step)}</span>
          {i < SIGNUP_STEPS.length - 1 && <span aria-hidden className="h-px w-3 bg-border" />}
        </li>
      ))}
    </ol>
  );
}

function PassportCard({ phase, className }: { phase: Phase; className?: string }) {
  const { t } = useT();
  if (phase === "idle") {
    return (
      <div
        className={cn(
          "flex aspect-[1.42] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface text-muted-foreground",
          className,
        )}
      >
        <ImageUp aria-hidden className="size-8" />
        <span className="text-[14px] font-medium">{t("여권 사진")}</span>
      </div>
    );
  }
  return (
    <div
      className={cn(
        "relative flex aspect-[1.42] flex-col overflow-hidden rounded-xl bg-surface p-4 ring-1 ring-border",
        className,
      )}
      aria-label={t("시연용 여권 예시")}
    >
      <div className="flex items-center justify-between text-[11px] font-bold tracking-[0.18em] text-muted-foreground">
        <span>PASSPORT</span>
        <span>SAMPLE</span>
      </div>
      <div className="mt-3 flex flex-1 gap-4">
        <div className="flex w-[30%] items-end justify-center rounded-lg bg-muted text-muted-foreground/70">
          <UserRound aria-hidden className="size-14" strokeWidth={1.3} />
        </div>
        <div className="flex flex-1 flex-col gap-2 pt-1">
          {["TRAVELER", "BUSAN PICK", "SAMPLE 0000000"].map((line) => (
            <div key={line}>
              <div className="h-1.5 w-10 rounded-full bg-muted" />
              <p className="mt-1 text-[12px] font-bold tracking-wide text-foreground/70">{line}</p>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 truncate font-mono text-[10px] tracking-widest text-muted-foreground">
        P&lt;KORTRAVELER&lt;&lt;BUSAN&lt;PICK&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;
      </p>
      {phase === "checking" && <span aria-hidden className="absolute inset-0 animate-pulse bg-brand/10" />}
      {phase === "done" && (
        <span className="absolute right-3 bottom-3 flex size-9 items-center justify-center rounded-full bg-brand text-brand-foreground animate-in zoom-in-50">
          <Check aria-label={t("확인 완료")} className="size-5" strokeWidth={3} />
        </span>
      )}
    </div>
  );
}
