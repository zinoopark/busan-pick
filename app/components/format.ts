// 숫자와 주소를 화면에 쓰는 방식. 화면 단위: KRW는 원(정수), USDC는 소수, 토큰 수량은 개(정수).

export type MoneyUnit = "KRW" | "USDC";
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
export const formatKRW = (n: number) => `${formatInt(n)}원`;
/** 200.00 USDC */
export const formatUSDC = (n: number) => `${formatUsdcNumber(n)} USDC`;
/** 20개 */
export const formatQty = (n: number) => `${formatInt(n)}개`;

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
  const eok = Math.floor(n / 1e8);
  const man = Math.floor((n % 1e8) / 1e4);
  const rest = Math.round(n % 1e4);
  const parts: string[] = [];
  if (eok) parts.push(`${formatInt(eok)}억`);
  if (man) parts.push(`${formatInt(man)}만`);
  if (rest || parts.length === 0) parts.push(formatInt(rest));
  return `${parts.join(" ")} 원`;
}

/** 7Fq3…k9Pz */
export const shortAddress = (a: string, head = 4, tail = 4) =>
  a.length <= head + tail + 1 ? a : `${a.slice(0, head)}…${a.slice(-tail)}`;

/** 입력 글자를 숫자로. 빈 칸이나 잘못된 값은 0 */
export function parseAmount(raw: string): number {
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}
