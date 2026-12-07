// 값 흐름(거래 직후 값들)을 캔들로 묶는다. 화면(components/price-chart.tsx)과 테스트가 같이 쓴다.
// 구간의 경계는 한국 시각(UTC+9) 기준이다(1일 캔들이 한국 자정에 나뉘게).
import type { PricePoint } from "./types";

export type Candle = { time: number; open: number; high: number; low: number; close: number; trades: number };

export const CANDLE_INTERVALS = [
  { key: "1m", label: "1분", sec: 60 },
  { key: "15m", label: "15분", sec: 15 * 60 },
  { key: "1h", label: "1시간", sec: 60 * 60 },
  { key: "1d", label: "1일", sec: 24 * 60 * 60 },
] as const;
export type IntervalKey = (typeof CANDLE_INTERVALS)[number]["key"];

/** 한국 시각(UTC+9)과 UTC의 차이(초) */
export const KST = 9 * 60 * 60;

export const intervalSec = (key: IntervalKey) => CANDLE_INTERVALS.find((i) => i.key === key)!.sec;

/** 거래 기간에 맞는 캔들 크기: 짧으면 1분, 길면 1일 */
export function pickInterval(points: PricePoint[]): IntervalKey {
  if (points.length < 2) return "1m";
  const span = points[points.length - 1].t - points[0].t;
  if (span <= 30 * 60) return "1m";
  if (span <= 15 * 60 * 60) return "15m";
  if (span <= 3 * 24 * 60 * 60) return "1h";
  return "1d";
}

/**
 * 거래 직후 값들을 구간별 캔들로. 풀 값은 거래 때만 바뀌므로
 * 시가 = 그 구간이 시작될 때의 값(앞 구간의 종가, 첫 구간은 첫 값), 종가 = 구간의 마지막 값,
 * 고가·저가 = 시가와 구간 안의 값들 가운데 가장 높고 낮은 값. 거래가 없는 구간은 건너뛴다.
 */
export function toCandles(points: PricePoint[], sec: number): Candle[] {
  const out: Candle[] = [];
  let prevClose: number | null = null;
  for (const p of [...points].sort((a, b) => a.t - b.t)) {
    const time = Math.floor((p.t + KST) / sec) * sec - KST;
    let c = out[out.length - 1];
    if (!c || c.time !== time) {
      const open: number = prevClose ?? p.price;
      c = { time, open, high: open, low: open, close: open, trades: 0 };
      out.push(c);
    }
    c.high = Math.max(c.high, p.price);
    c.low = Math.min(c.low, p.price);
    c.close = p.price;
    c.trades++;
    prevClose = p.price;
  }
  return out;
}

const kst = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", ...opts });
const hm = kst({ hour: "2-digit", minute: "2-digit", hour12: false });
const md = kst({ month: "numeric", day: "numeric" });

/** 캔들 시각을 한국 시각으로: 같은 날이면 "14:05", 아니면 "12. 7. 14:05" */
export function formatCandleTime(sec: number, withDate = false): string {
  const d = new Date(sec * 1000);
  return withDate ? `${md.format(d)} ${hm.format(d)}` : hm.format(d);
}

/** 시간 축 눈금: 하루가 바뀌는 눈금은 날짜, 나머지는 시각 */
export function formatTick(sec: number, dayChange: boolean): string {
  const d = new Date(sec * 1000);
  return dayChange ? md.format(d) : hm.format(d);
}
