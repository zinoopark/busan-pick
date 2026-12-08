// 숫자와 주소를 화면에 쓰는 방식. 화면 단위: KRW는 원(정수), USDC는 소수, 토큰 수량은 개(정수).

export type MoneyUnit = "KRW" | "USDC";

// 단위 글자는 언어를 따른다(root.tsx의 I18nProvider가 정한다). 숫자 모양(1,234)은 그대로.
type FormatLocale = "ko" | "en" | "ja" | "zh-TW";
let formatLocale: FormatLocale = "ko";
export function setFormatLocale(l: FormatLocale) {
  formatLocale = l;
}
const WON: Record<FormatLocale, (s: string) => string> = {
  ko: (s) => `${s}원`,
  en: (s) => `${s} KRW`,
  ja: (s) => `${s}ウォン`,
  "zh-TW": (s) => `${s} 韓元`,
};
const QTY: Record<FormatLocale, (s: string) => string> = {
  ko: (s) => `${s}개`,
  en: (s) => s,
  ja: (s) => `${s}枚`,
  "zh-TW": (s) => `${s} 枚`,
};
export type AmountUnit = MoneyUnit | "QTY";

const intFmt = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const usdcFmt = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 1,234 (반올림) */
export const formatInt = (n: number) => intFmt.format(Math.round(n));

/** USDC는 가진 것보다 많아 보이지 않게 소수 둘째 자리에서 내린다 */
export const floorUsdc = (n: number) => Math.floor(n * 100 + 1e-6) / 100;
export const formatUsdcNumber = (n: number) => usdcFmt.format(floorUsdc(n));

/** 32,000원 */
export const formatKRW = (n: number) => WON[formatLocale](formatInt(n));
/** 200.00 USDC */
export const formatUSDC = (n: number) => `${formatUsdcNumber(n)} USDC`;
/** 20개 */
export const formatQty = (n: number) => QTY[formatLocale](formatInt(n));

export function formatAmount(n: number, unit: AmountUnit) {
  if (unit === "KRW") return formatKRW(n);
  if (unit === "USDC") return formatUSDC(n);
  return formatQty(n);
}

/** +24.0% / −0.6% / 0.0% (빼기는 진짜 빼기 기호) */
export function formatPct(p: number, digits = 1) {
  const v = Math.abs(p).toFixed(digits);
  if (Number(v) === 0) return `${(0).toFixed(digits)}%`;
  return `${p > 0 ? "+" : "−"}${v}%`;
}

/** 9억 원, 1,000만 원, 1억 4,000만 원 */
export function formatKoreanWon(n: number) {
  if (formatLocale === "en") return `${formatInt(n)} KRW`;
  if (formatLocale === "zh-TW") return formatZhWon(n);

  const eok = Math.floor(n / 1e8);
  const man = Math.floor((n % 1e8) / 1e4);
  const rest = Math.round(n % 1e4);
  const parts: string[] = [];
  if (eok) parts.push(`${formatInt(eok)}억`);
  if (man) parts.push(`${formatInt(man)}만`);
  if (rest || parts.length === 0) parts.push(formatInt(rest));
  if (formatLocale === "ja") return `${parts.join("")}ウォン`.replace(/억/g, "億").replace(/만/g, "万");
  return `${parts.join(" ")} 원`;
}

function formatZhWon(n: number) {
  const yi = Math.floor(n / 1e8);
  const wan = Math.floor((n % 1e8) / 1e4);
  const rest = Math.round(n % 1e4);
  const parts: string[] = [];
  if (yi) parts.push(`${formatInt(yi)}億`);
  if (wan) parts.push(`${formatInt(wan)}萬`);
  if (rest || parts.length === 0) parts.push(formatInt(rest));
  return `${parts.join("")} 韓元`;
}

/** 7Fq3…k9Pz */
export const shortAddress = (a: string, head = 4, tail = 4) =>
  a.length <= head + tail + 1 ? a : `${a.slice(0, head)}…${a.slice(-tail)}`;

/** 입력 글자를 숫자로. 빈 칸이나 잘못된 값은 0 */
export function parseAmount(raw: string): number {
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}
