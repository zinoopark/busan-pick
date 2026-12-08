// 범용 로딩 표시와 중복 동작 막기. 돈이 움직이거나 기록이 남는 일(폼 보내기, fetcher 보내기,
// 화면이 직접 부르는 요청)이 도는 동안 앱 전체의 누름·폼 보내기를 막고, 0.35초가 넘으면 가운데에 "처리 중이에요"를 띄운다.
// 화면 이동(GET)만 할 때는 막지 않는다(띠 아래 보라 줄만, routes/_app.tsx의 NavProgress).
// [다음 단계로]는 길고 자기 진행 시트가 있어서 여기서 막지 않는다(그 버튼은 스스로 잠긴다).
import { LoaderCircle } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useFetchers, useNavigation } from "react-router";

import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

// ─── 화면이 직접 부르는 요청(fetch)용: const done = beginBusy(); try { … } finally { done(); } ───
// spinner: false면 막기만 한다(자기 로딩 표시가 있는 화면, 예: AI 모드)
let manual = 0;
let manualSilent = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function beginBusy(opts: { spinner?: boolean } = {}): () => void {
  const silent = opts.spinner === false;
  if (silent) manualSilent++;
  else manual++;
  emit();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    if (silent) manualSilent--;
    else manual--;
    emit();
  };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
/** 0: 없음, 1: 막기만, 2: 막고 표시 */
function useManualBusy(): 0 | 1 | 2 {
  return useSyncExternalStore(subscribe, () => (manual > 0 ? 2 : manualSilent > 0 ? 1 : 0), () => 0);
}

/** 지금 보내는 중인 일이 있는가: 0 없음, 1 막기만, 2 막고 "처리 중이에요" */
export function useAppBusy(): 0 | 1 | 2 {
  const navigation = useNavigation();
  const fetchers = useFetchers();
  const manualBusy = useManualBusy();
  const navBusy =
    navigation.state === "submitting" ||
    // 보낸 뒤 화면을 다시 읽는 동안(리다이렉트 포함)도 끝난 것이 아니다
    (navigation.state === "loading" && !!navigation.formMethod && navigation.formMethod.toUpperCase() !== "GET");
  const fetcherBusy = fetchers.some(
    (f) => f.state === "submitting" || (f.state === "loading" && !!f.formMethod && f.formMethod.toUpperCase() !== "GET"),
  );
  return navBusy || fetcherBusy ? 2 : manualBusy;
}

export function BusyGuard() {
  const level = useAppBusy();
  const busy = level > 0;
  const { t } = useT();
  const [showSpinner, setShowSpinner] = useState(false);

  // 짧은 일은 깜빡이지 않게 0.35초 뒤에만 표시
  useEffect(() => {
    if (level < 2) {
      setShowSpinner(false);
      return;
    }
    const id = setTimeout(() => setShowSpinner(true), 350);
    return () => clearTimeout(id);
  }, [level]);

  // 누름·폼 보내기·엔터를 맨 앞(capture)에서 막는다: 시트(포털) 안의 버튼과 키보드도 함께
  useEffect(() => {
    if (!busy) return;
    const stop = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    // 글 칸에서는 엔터(보내기)만 막는다: 기다리는 동안 다음 말을 미리 쓸 수 있게
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if (e.key === "Enter" || (!typing && e.key === " ")) stop(e);
    };
    document.addEventListener("click", stop, true);
    document.addEventListener("submit", stop, true);
    document.addEventListener("keydown", onKey, true);
    document.body.setAttribute("aria-busy", "true");
    return () => {
      document.removeEventListener("click", stop, true);
      document.removeEventListener("submit", stop, true);
      document.removeEventListener("keydown", onKey, true);
      document.body.removeAttribute("aria-busy");
    };
  }, [busy]);

  if (!showSpinner) return null;
  // 겹침은 누름을 받지 않는다(스크롤은 된다). 막는 일은 위의 capture가 한다
  return (
    <div className="pointer-events-none fixed inset-0 z-[100]">
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "absolute top-1/2 left-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-foreground/85 px-4 py-2.5 text-[14px] font-semibold text-background shadow-lg transition-opacity duration-200",
          showSpinner ? "opacity-100" : "opacity-0",
        )}
      >
        <LoaderCircle aria-hidden className="size-4 animate-spin" />
        {t("처리 중이에요")}
      </div>
    </div>
  );
}
