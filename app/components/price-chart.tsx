// 값의 흐름: 마켓 종목(S16·S18)의 캔들 차트.
// 유니스왑처럼 풀을 건드린 거래마다 거래 직후 값(풀 KRW ÷ 풀 토큰)을 체인 기록에서 읽어(/api/chart/<id>) 구간별 캔들로 묶는다.
// 시각은 체인의 블록 시각 그대로(한국 시각으로 표시). 상승 빨강·하락 파랑(한국 관례).
// 차트 그리기: TradingView Lightweight Charts™(Apache-2.0). 이 화면에서만 불러온다.
import { useEffect, useMemo, useRef, useState } from "react";

import { Skeleton } from "~/components/ui/skeleton";
import {
  CANDLE_INTERVALS,
  type Candle,
  formatCandleTime,
  formatTick,
  type IntervalKey,
  intervalSec,
  KST,
  pickInterval,
  toCandles,
} from "~/lib/candles";
import { type Locale, useT } from "~/lib/i18n";
import type { PricePoint } from "~/lib/types";
import { cn } from "~/lib/utils";

import { formatInt } from "./format";
import { Section } from "./page";

const DAY = 24 * 60 * 60;

const INTL_LOCALE: Record<Locale, string> = { ko: "ko-KR", en: "en-US", ja: "ja-JP", "zh-TW": "zh-TW" };

/** 고른 언어의 시각 글(한국 시각 기준). 한국어는 ~/lib/candles의 글과 같다. */
type TimeFmt = { candleTime: (sec: number, withDate?: boolean) => string; tick: (sec: number, dayChange: boolean) => string };
const timeFmts = new Map<Locale, TimeFmt>();
function timeFmt(locale: Locale): TimeFmt {
  let f = timeFmts.get(locale);
  if (f) return f;
  if (locale === "ko") {
    f = { candleTime: formatCandleTime, tick: formatTick };
  } else {
    const kst = (opts: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone: "Asia/Seoul", ...opts });
    const hm = kst({ hour: "2-digit", minute: "2-digit", hour12: false });
    const md = kst({ month: "numeric", day: "numeric" });
    f = {
      candleTime: (sec, withDate = false) => {
        const d = new Date(sec * 1000);
        return withDate ? `${md.format(d)} ${hm.format(d)}` : hm.format(d);
      },
      tick: (sec, dayChange) => {
        const d = new Date(sec * 1000);
        return dayChange ? md.format(d) : hm.format(d);
      },
    };
  }
  timeFmts.set(locale, f);
  return f;
}

type ChartResponse = { ok: true; points: PricePoint[] } | { ok: false; error: string };

type Chart = {
  setCandles: (candles: Candle[]) => void;
  remove: () => void;
};

export function PriceChart({ marketId, refreshKey }: { marketId: string; refreshKey?: unknown }) {
  const [points, setPoints] = useState<PricePoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<IntervalKey | null>(null); // null이면 거래 기간에 맞춰 자동
  const [hover, setHover] = useState<Candle | null>(null);
  const { t } = useT();

  useEffect(() => {
    let alive = true;
    fetch(`/api/chart/${encodeURIComponent(marketId)}`, { headers: { Accept: "application/json" } })
      .then((r) => r.json() as Promise<ChartResponse>)
      .then((j) => {
        if (!alive) return;
        if (j.ok) {
          setPoints(j.points);
          setError(null);
        } else setError(j.error);
      })
      .catch(() => alive && setError("값의 흐름을 읽지 못했어요."));
    return () => {
      alive = false;
    };
  }, [marketId, refreshKey]);

  const interval = chosen ?? (points ? pickInterval(points) : "1m");
  const candles = useMemo(() => (points ? toCandles(points, intervalSec(interval)) : []), [points, interval]);
  const shown = hover ?? candles[candles.length - 1] ?? null;
  const [notePre, notePost = ""] = t(
    "풀 거래 {n}건으로 만든 캔들이에요. 값은 거래 직후 풀의 KRW ÷ 토큰(유니스왑과 같은 방식), 시각은 체인 기록 그대로예요. 차트:",
  ).split("{n}");

  return (
    <Section
      title={t("값의 흐름")}
      action={
        points && points.length > 0 ? (
          <div role="group" aria-label={t("캔들 하나의 길이")} className="flex gap-1">
            {CANDLE_INTERVALS.map((it) => (
              <button
                key={it.key}
                type="button"
                aria-pressed={it.key === interval}
                onClick={() => {
                  setChosen(it.key);
                  setHover(null);
                }}
                className={cn(
                  "h-7 rounded-full px-2.5 text-[12px] font-semibold transition-colors",
                  it.key === interval ? "bg-brand-soft text-brand-strong" : "text-muted-foreground hover:bg-surface",
                )}
              >
                {t(it.label)}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      {error ? (
        <p className="rounded-xl bg-surface px-4 py-6 text-center text-[14px] text-muted-foreground">{t(error)}</p>
      ) : !points ? (
        <Skeleton className="h-[220px] rounded-xl" />
      ) : points.length === 0 ? (
        <p className="rounded-xl bg-surface px-4 py-6 text-center text-[14px] text-muted-foreground">{t("아직 거래가 없어요.")}</p>
      ) : (
        <>
          <OhlcLine candle={shown} sec={intervalSec(interval)} />
          <CandleCanvas candles={candles} sec={intervalSec(interval)} onHover={setHover} />
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            {notePre}
            <span className="num">{formatInt(points.length)}</span>
            {notePost}{" "}
            <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer" className="underline underline-offset-2">
              TradingView Lightweight Charts™
            </a>
          </p>
        </>
      )}
    </Section>
  );
}

/** 캔들 하나의 시각 글: 1일 캔들은 날짜만, 나머지는 날짜와 시각 */
const candleLabel = (time: number, sec: number, locale: Locale) =>
  sec >= DAY ? timeFmt(locale).tick(time, true) : timeFmt(locale).candleTime(time, true);

/** 고른(또는 마지막) 캔들의 시각과 시가·고가·저가·종가 */
function OhlcLine({ candle, sec }: { candle: Candle | null; sec: number }) {
  const { t, locale } = useT();
  if (!candle) return null;
  const [tradesPre, tradesPost = ""] = t("거래 {n}건").split("{n}");
  const up = candle.close >= candle.open;
  const v = (n: number) => formatInt(Math.round(n));
  return (
    <div className="-mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[12px]">
      <span className="font-semibold text-foreground">{candleLabel(candle.time, sec, locale)}</span>
      <span className="text-muted-foreground">
        {t("시가")} <span className="num font-semibold text-foreground">{v(candle.open)}</span>
      </span>
      <span className="text-muted-foreground">
        {t("고가")} <span className="num font-semibold text-up">{v(candle.high)}</span>
      </span>
      <span className="text-muted-foreground">
        {t("저가")} <span className="num font-semibold text-down">{v(candle.low)}</span>
      </span>
      <span className="text-muted-foreground">
        {t("종가")} <span className={cn("num font-semibold", up ? "text-up" : "text-down")}>{v(candle.close)}</span>
      </span>
      <span className="text-muted-foreground">
        {tradesPre}
        <span className="num font-semibold text-foreground">{candle.trades}</span>
        {tradesPost}
      </span>
    </div>
  );
}

/**
 * 캔들을 그리는 칸. 라이브러리는 브라우저에서만 불러온다.
 * 라이브러리는 시각을 UTC로 보고 날이 바뀌는 눈금을 정하므로, 시각을 한국 시각만큼(KST) 밀어서 넘기고
 * 글로 바꿀 때 되돌린다. 그래야 날짜 눈금이 한국 자정에 붙고 1일 캔들 아래에 날짜가 나온다.
 */
function CandleCanvas({ candles, sec, onHover }: { candles: Candle[]; sec: number; onHover: (c: Candle | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<Chart | null>(null);
  const latest = useRef(candles);
  const hoverRef = useRef(onHover);
  const secRef = useRef(sec);
  const { t, locale } = useT();
  const localeRef = useRef(locale);
  localeRef.current = locale;
  latest.current = candles;
  hoverRef.current = onHover;
  secRef.current = sec;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    void import("lightweight-charts").then((lw) => {
      if (disposed || !box.current) return;
      const css = getComputedStyle(document.documentElement);
      const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
      const up = token("--up", "#d92d35");
      const down = token("--down", "#2563eb");
      const c = lw.createChart(box.current, {
        autoSize: true,
        layout: {
          background: { type: lw.ColorType.Solid, color: "transparent" },
          textColor: token("--muted-foreground", "#65636d"),
          fontFamily: getComputedStyle(document.body).fontFamily,
          fontSize: 11,
          attributionLogo: false, // 출처는 차트 아래 글로 둔다
        },
        grid: { vertLines: { visible: false }, horzLines: { color: token("--muted", "#f2eff3") } },
        rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.15, bottom: 0.1 } },
        timeScale: {
          borderVisible: false,
          timeVisible: true,
          secondsVisible: false,
          // 오른쪽(지금)은 고정. 왼쪽까지 고정하면 캔들이 몇 개 없을 때 칸을 채우려고 한 개가 화면 절반만큼 넓어진다
          fixRightEdge: true,
          maxBarSpacing: 24, // 캔들이 적으면 이 폭으로 오른쪽에 붙고 왼쪽은 빈다(새로 상장한 종목처럼)
          // 1일 캔들은 늘 날짜(캔들이 하나뿐이면 라이브러리가 날이 바뀌는 눈금인지 모른다)
          tickMarkFormatter: (time: unknown, type: number) =>
            timeFmt(localeRef.current).tick(Number(time) - KST, type < lw.TickMarkType.Time || secRef.current >= DAY),
        },
        localization: {
          locale: INTL_LOCALE[localeRef.current],
          priceFormatter: (p: number) => formatInt(Math.round(p)),
          timeFormatter: (time: unknown) => candleLabel(Number(time) - KST, secRef.current, localeRef.current),
        },
        crosshair: { mode: lw.CrosshairMode.Magnet },
        handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
        handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: false, axisDoubleClickReset: true },
      });
      const series = c.addSeries(lw.CandlestickSeries, {
        upColor: up,
        downColor: down,
        wickUpColor: up,
        wickDownColor: down,
        borderVisible: false,
        priceLineVisible: true,
        priceLineStyle: lw.LineStyle.Dotted,
      });
      c.subscribeCrosshairMove((param) => {
        const t = typeof param.time === "number" ? param.time - KST : null;
        hoverRef.current(t === null ? null : latest.current.find((k) => k.time === t) ?? null);
      });
      chart.current = {
        setCandles: (list) => {
          series.setData(
            list.map((k) => ({
              time: (k.time + KST) as import("lightweight-charts").UTCTimestamp,
              open: k.open,
              high: k.high,
              low: k.low,
              close: k.close,
            })),
          );
          c.timeScale().fitContent();
        },
        remove: () => c.remove(),
      };
      setReady(true);
    });
    return () => {
      disposed = true;
      chart.current?.remove();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    if (ready) chart.current?.setCandles(candles);
  }, [ready, candles]);

  return (
    <div className="relative h-[220px]">
      {!ready && <Skeleton className="absolute inset-0 rounded-xl" />}
      <div ref={box} aria-label={t("캔들 차트")} role="img" className={cn("absolute inset-0", ready && "animate-fade")} />
    </div>
  );
}
