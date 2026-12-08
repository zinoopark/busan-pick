// 시연 조작(S21, PRD 5.8): 가입 뒤 모든 화면의 "시연" 버튼과 그 시트.
// 점선 모양으로 앱 기능이 아닌 시연용 조작임을 보인다.
// [다음 단계로]는 /api/demo에 POST하고, 도는 동안 /api/demo를 읽어 진행 상황을 보인다.
import { ChevronRight, FlaskConical, LoaderCircle, PartyPopper, RotateCcw } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useRevalidator } from "react-router";
import { toast } from "sonner";

import { useT } from "~/lib/i18n";
import type { DemoProgress, DemoState } from "~/lib/types";
import { cn } from "~/lib/utils";

import { BottomSheet } from "./bottom-sheet";
import { beginBusy } from "./busy-guard";
import { CTAButton } from "./buttons";
import { ProgressBar } from "./status";
import { TxList } from "./tx";

export const DEMO_API = "/api/demo";

/** 점선 "시연용" 꼬리표 */
export function DemoTag({ className }: { className?: string }) {
  const { t } = useT();
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-md border border-dashed border-muted-foreground/60 px-1.5 text-[11px] font-bold text-muted-foreground",
        className,
      )}
    >
      {t("시연용")}
    </span>
  );
}

/** 시연에만 쓰는 버튼(시연용 충전, 시연용 QR로 결제). 점선 테두리 */
export function DemoActionButton({
  children,
  loading,
  className,
  ...props
}: React.ComponentProps<"button"> & { loading?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || loading}
      className={cn(
        "flex h-14 w-full items-center justify-center gap-2 rounded-lg border-[1.5px] border-dashed border-muted-foreground/50 bg-background px-4 text-[16px] font-semibold text-foreground transition-[background-color,transform] hover:bg-surface active:scale-[0.985] disabled:opacity-60",
        className,
      )}
    >
      {loading ? (
        <LoaderCircle aria-hidden className="size-4 animate-spin" />
      ) : (
        <DemoTag />
      )}
      {children}
    </button>
  );
}

// ─── 시연 상태 공유 ───────────────────────────────────────────

type Busy = "advance" | "reset" | null;

type DemoContextValue = {
  state: DemoState;
  busy: Busy;
  open: () => void;
};

const DemoContext = createContext<DemoContextValue | null>(null);

/** 시연 조작을 쓸 수 있는 화면(가입 뒤)이면 값이 있다 */
export function useDemo() {
  return useContext(DemoContext);
}

/** 단계마다 "바로 가기" */
const STEP_LINKS: Record<number, { to: string; label: string }> = {
  0: { to: "/pay", label: "QR 결제하러 가기" },
  1: { to: "/invest", label: "ITO 공고 보러 가기" },
  2: { to: "/invest", label: "ITO 진행률 보러 가기" },
  3: { to: "/invest?tab=market", label: "마켓 보러 가기" },
  4: { to: "/me", label: "내 자산 보러 가기" },
};

type ApiResult = DemoState | { error: string };

/** /api/demo 호출. 실패해도 던지지 않고 { error }를 돌려준다(긴 devnet 거래, 시간 초과에 대비). */
async function callDemoApi(init?: RequestInit): Promise<ApiResult> {
  try {
    const res = await fetch(DEMO_API, { ...init, headers: { Accept: "application/json", ...init?.headers } });
    const data = (await res.json().catch(() => null)) as ApiResult | null;
    if (data && ("step" in data || "error" in data)) return data;
    return { error: `서버가 응답하지 않았어요(${res.status}).` };
  } catch {
    return { error: "서버에 닿지 못했어요. 연결을 확인해 주세요." };
  }
}

export function DemoProvider({ state, children }: { state: DemoState; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [progress, setProgress] = useState<DemoProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const { t } = useT();
  const openRef = useRef(open);
  openRef.current = open;

  // 화면을 옮기면 시트를 닫는다
  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

  // 단계가 도는 동안(내 요청이든, 서버가 아직 돌고 있다고 알려 주든) 진행 상황을 읽는다.
  // 서버가 끝났다고 알려 주면 모든 화면 데이터를 새로 읽는다.
  const serverRunning = state.running !== null;
  useEffect(() => {
    if (busy !== "advance" && !serverRunning) return;
    let stopped = false;
    const id = window.setInterval(async () => {
      const data = await callDemoApi({ cache: "no-store" });
      if (stopped || "error" in data) return;
      setProgress(data.running);
      if (!data.running && busy !== "advance") revalidator.revalidate();
    }, 600);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, serverRunning]);

  const onAdvance = async () => {
    setBusy("advance");
    setError(null);
    setProgress(null);
    const result = await callDemoApi({
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ intent: "advance" }),
    });
    if ("error" in result) {
      setError(result.error);
      toast.error(t(result.error));
    } else if (!openRef.current) {
      toast.success(t("시연 단계: {title}", { title: t(result.title) }));
    }
    revalidator.revalidate();
    setBusy(null);
  };

  const onReset = async () => {
    setBusy("reset");
    setError(null);
    const done = beginBusy(); // [처음으로] 동안 다른 동작을 막는다(짧다)
    const result = await callDemoApi({
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ intent: "reset" }),
    }).finally(done);
    setBusy(null);
    if ("error" in result) {
      setError(result.error);
      toast.error(t(result.error));
      return;
    }
    setOpen(false);
    navigate("/wallet");
    revalidator.revalidate();
    toast.success(t("처음으로 돌아왔어요. 새 지갑으로 시작해요."));
  };

  // 내 요청이 없어도 서버가 돌고 있으면 버튼을 막는다
  const effectiveBusy: Busy = busy ?? (serverRunning ? "advance" : null);
  const shown: DemoState =
    effectiveBusy === "advance"
      ? { ...state, running: progress ?? state.running ?? { label: "다음 단계를 준비하는 중", done: 0, total: 1 } }
      : state;

  return (
    <DemoContext.Provider value={{ state: shown, busy: effectiveBusy, open: () => setOpen(true) }}>
      {children}
      <BottomSheet open={open} onOpenChange={setOpen} title={t("시연 조작")} titleAside={<DemoTag />}>
        <DemoSheetContent
          state={shown}
          busy={effectiveBusy}
          error={error}
          onAdvance={onAdvance}
          onReset={onReset}
          onNavigate={() => setOpen(false)}
        />
      </BottomSheet>
    </DemoContext.Provider>
  );
}

/** 앱 제목 줄 오른쪽의 점선 "시연" 버튼 */
export function DemoButton({ className }: { className?: string }) {
  const demo = useDemo();
  if (!demo) return null;
  return <DemoButtonView step={demo.state.step} busy={demo.busy !== null} onClick={demo.open} className={className} />;
}

export function DemoButtonView({
  step,
  busy,
  onClick,
  className,
}: {
  step: number;
  busy?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const { t } = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("시연 조작 열기, 4단계 가운데 {step}단계", { step })}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-muted-foreground/55 bg-background px-3 text-[13px] font-bold text-foreground transition-transform active:scale-95",
        className,
      )}
    >
      {busy ? (
        <LoaderCircle aria-hidden className="size-3.5 animate-spin text-brand" />
      ) : (
        <FlaskConical aria-hidden className="size-3.5" />
      )}
      {t("시연")}
      <span className="num text-[11px] font-semibold text-muted-foreground">{step}/4</span>
    </button>
  );
}

/** 시트 안의 내용. /design에서도 그대로 보인다. */
export function DemoSheetContent({
  state,
  busy,
  error,
  onAdvance,
  onReset,
  onNavigate,
}: {
  state: DemoState;
  busy: Busy;
  error?: string | null;
  onAdvance?: () => void;
  onReset?: () => void;
  onNavigate?: () => void;
}) {
  const { t } = useT();
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const id = window.setTimeout(() => setConfirming(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirming]);

  const running = state.running;
  const link = STEP_LINKS[state.step];

  return (
    <div className="flex flex-col gap-4 pt-2">
      <StepDots step={state.step} />

      {/* 상태 상자는 도는 중·끝·단계가 바뀔 때마다 새로 떠오르고, 도는 중의 문구는 바뀔 때마다 스며든다 */}
      {running ? (
        <div key="running" className="flex animate-rise flex-col gap-3 rounded-xl bg-surface p-4" role="status" aria-live="polite">
          <p className="flex items-center gap-2 text-[15px] font-bold">
            <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin text-brand" />
            <span key={running.label} className="animate-fade">
              {t(running.label)}
            </span>
          </p>
          <ProgressBar
            value={(running.done / Math.max(1, running.total)) * 100}
            label={t("거래를 보내는 중")}
            detail={`${running.done} / ${running.total}`}
          />
        </div>
      ) : state.finished ? (
        <div key="finished" className="flex animate-rise flex-col gap-1.5 rounded-xl bg-brand-soft p-4">
          <p className="flex items-center gap-2 text-[16px] font-bold text-brand-strong">
            <PartyPopper aria-hidden className="size-5" />
            {t("시연이 끝났어요")}
          </p>
          <p className="text-[14px] leading-relaxed text-foreground/80">{t(state.hint)}</p>
          <p className="text-[13px] text-muted-foreground">
            {t("[처음으로]를 누르면 새 지갑으로 처음부터 다시 해 볼 수 있어요.")}
          </p>
        </div>
      ) : (
        <div key={`step-${state.step}`} className="flex animate-rise flex-col gap-1.5 rounded-xl bg-surface p-4">
          <p className="text-[13px] font-semibold text-brand">{t("지금 단계")}</p>
          <p className="text-[16px] font-bold">{t(state.title)}</p>
          <p className="text-[14px] leading-relaxed text-foreground/80">{t(state.hint)}</p>
        </div>
      )}

      {!running && link && (
        <Link
          to={link.to}
          onClick={onNavigate}
          className="-mt-1 inline-flex items-center gap-0.5 self-start text-[14px] font-semibold text-brand-strong underline-offset-4 hover:underline"
        >
          {t(link.label)}
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      )}

      {!running && state.lastTxs.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-[13px] font-semibold text-muted-foreground">
            {t("직전 단계의 온체인 거래 {n}건", { n: state.lastTxs.length })}
          </p>
          <TxList txs={state.lastTxs} limit={3} />
        </div>
      )}

      {!state.finished && state.next && (
        <div key={`next-${state.step}`} className="flex animate-fade flex-col gap-1">
          <p className="text-[14px] font-bold">{t("다음 단계로 가면")}</p>
          <p className="text-[14px] leading-relaxed text-muted-foreground">{t(state.next)}</p>
        </div>
      )}

      {error && (
        <p role="alert" className="text-[13px] font-medium text-destructive">
          {t(error)} {t("다시 누르면 멈춘 곳부터 이어서 돌아요.")}
        </p>
      )}

      {/* 내용이 길어도 버튼은 늘 보이게 시트 아래에 붙인다 */}
      <div className="sticky bottom-0 -mx-5 -mb-1 flex flex-col gap-2 bg-gradient-to-t from-background from-85% to-background/0 px-5 pt-4 pb-1">
        {!state.finished && (
          <CTAButton
            onClick={onAdvance}
            loading={busy === "advance"}
            loadingText={t("다음 단계로 넘어가는 중")}
            disabled={busy !== null}
          >
            {t("다음 단계로")}
          </CTAButton>
        )}
        <CTAButton
          tone={confirming ? "danger" : state.finished ? "primary" : "neutral"}
          size={state.finished ? "lg" : "md"}
          loading={busy === "reset"}
          loadingText={t("새 지갑을 만드는 중")}
          disabled={busy !== null}
          onClick={() => {
            if (confirming) {
              setConfirming(false);
              onReset?.();
            } else {
              setConfirming(true);
            }
          }}
        >
          <RotateCcw aria-hidden className="size-4" />
          {t(confirming ? "한 번 더 누르면 처음으로 돌아가요" : "처음으로")}
        </CTAButton>
        <p className="text-center text-[12px] leading-relaxed text-muted-foreground">
          {t("처음으로: 지갑을 새로 만들고 이재모피자를 “좋아요 모으는 중”으로 되돌려요. 로그인과 본인확인은 그대로예요.")}
        </p>
      </div>
    </div>
  );
}

function StepDots({ step }: { step: number }) {
  // 시트가 열린 채로 단계가 넘어가면 새로 찬 점만 튕긴다(처음 열 때는 가만히)
  const { t } = useT();
  const [stepPre, stepPost = ""] = t("[다음 단계로] 4번 가운데 {n}번 누름").split("{n}");
  const shown = useRef(step);
  const grew = step > shown.current ? shown.current : step;
  useEffect(() => {
    shown.current = step;
  }, [step]);
  return (
    <div className="flex items-center gap-2">
      <div className="flex gap-1.5" aria-hidden>
        {[1, 2, 3, 4].map((n) => (
          <span
            key={`${n}-${n <= step}`}
            className={cn(
              "size-2.5 rounded-full transition-colors duration-500",
              n <= step ? "bg-brand" : "bg-muted ring-1 ring-border",
              n > grew && n <= step && "animate-pop",
            )}
          />
        ))}
      </div>
      <span className="text-[13px] text-muted-foreground">
        {stepPre}
        <span className="num font-semibold text-foreground">{step}</span>
        {stepPost}
      </span>
    </div>
  );
}
