// 환전 계산. 서버(real/service.ts의 exchange)와 같은 식으로 받는 금액을 내고,
// 받고 싶은 금액에서 거꾸로 보낼 금액을 구한다(받는 금액이 목표보다 적지 않은 가장 작은 값).
export type Currency = "USDC" | "KRW";

const USDC_UNIT = 1_000_000;

/** from 쪽 금액을 보내면 받는 금액(서버와 같은 내림) */
export function receivedFor(from: Currency, amount: number, rate: number): number {
  if (!(amount > 0)) return 0;
  if (from === "USDC") {
    const micro = Math.round(amount * USDC_UNIT);
    return Math.floor((micro / USDC_UNIT) * rate);
  }
  const krw = Math.floor(amount);
  return Math.floor((krw / rate) * USDC_UNIT) / USDC_UNIT;
}

/** target만큼 받으려면 보낼 from 쪽 금액. USDC는 백만분의 1 단위, KRW는 1원 단위로 올린다. */
export function sendFor(from: Currency, target: number, rate: number): number {
  if (!(target > 0)) return 0;
  if (from === "USDC") {
    let micro = Math.max(1, Math.floor((target * USDC_UNIT) / rate) - 1);
    while (receivedFor("USDC", micro / USDC_UNIT, rate) < target) micro += 1;
    return micro / USDC_UNIT;
  }
  let krw = Math.max(1, Math.floor(target * rate) - 1);
  while (receivedFor("KRW", krw, rate) + 1e-9 < target) krw += 1;
  return krw;
}

/** 계산한 금액을 입력 칸 글자로(USDC는 끝의 0을 뺀 소수 여섯째 자리까지) */
export function amountText(n: number, cur: Currency): string {
  if (!(n > 0)) return "";
  if (cur === "KRW") return String(Math.floor(n));
  return n.toFixed(6).replace(/\.?0+$/, "");
}
