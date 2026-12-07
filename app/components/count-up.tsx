// 숫자가 굴러가며 바뀌는 효과. 데모의 핵심 숫자에만 쓴다
// (환전 뒤 잔액, 토큰 20개 입금, 10,000 → 13,000, 배당 2,000). docs/DECISIONS.md "디자인 시스템".
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { cn } from "~/lib/utils";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const MEMORY_PREFIX = "bp:seen:";

function readMemory(key: string): number | undefined {
  try {
    const raw = window.sessionStorage.getItem(MEMORY_PREFIX + key);
    if (raw === null) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  } catch {
    return undefined;
  }
}

function writeMemory(key: string, value: number) {
  try {
    window.sessionStorage.setItem(MEMORY_PREFIX + key, String(value));
  } catch {
    // 저장소를 못 쓰면 효과만 빠진다
  }
}

function reducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export type CountUpOptions = {
  /** 처음 보일 때 여기서부터 굴린다(예: 배당 0 → 2,000) */
  from?: number;
  /** 화면을 옮겨 다녀도 마지막으로 본 값에서부터 굴린다(sessionStorage) */
  memoryKey?: string;
  duration?: number;
};

/**
 * 값이 바뀌면 이전 값에서 새 값까지 굴린다.
 * 서버 렌더와 첫 클라이언트 렌더는 최종 값을 그대로 그린다(하이드레이션이 어긋나지 않게).
 */
export function useCountUp(value: number, { from, memoryKey, duration = 900 }: CountUpOptions = {}) {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  const baseRef = useRef<number | null>(null);

  useIsoLayoutEffect(() => {
    let start: number | undefined;
    if (baseRef.current === null) {
      start = (memoryKey ? readMemory(memoryKey) : undefined) ?? from;
    } else if (baseRef.current !== value) {
      start = baseRef.current;
    }
    if (memoryKey) writeMemory(memoryKey, value);

    const set = (v: number) => {
      shownRef.current = v;
      setShown(v);
    };
    if (start === undefined || start === value || reducedMotion()) {
      baseRef.current = value;
      set(value);
      return;
    }

    const s = start;
    const t0 = performance.now();
    let raf = 0;
    set(s);
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      set(t >= 1 ? value : s + (value - s) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else baseRef.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      baseRef.current = shownRef.current;
    };
  }, [value]);

  return shown;
}

export function CountUp({
  value,
  format,
  className,
  ...options
}: CountUpOptions & {
  value: number;
  format: (n: number) => string;
  className?: string;
}) {
  const shown = useCountUp(value, options);
  return <span className={cn("num", className)}>{format(shown)}</span>;
}
