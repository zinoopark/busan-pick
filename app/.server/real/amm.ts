// AMM 식(Uniswap V2 방식, 수수료 0.3%). 계약(anchor/programs/busan_market/src/math.rs)과 같은 정수 식이다.
// 화면의 견적, 시연 계획의 기대값, 시드 스크립트의 값 맞추기가 모두 이것을 쓴다.
import type { TradeQuote, TradeSide } from "~/lib/types";

export type Reserves = { share: number; krw: number };

/** 정해진 수량을 살 때 낼 양 (exact out) */
export function amountInForOut(out: number, rIn: number, rOut: number): number {
  if (out >= rOut) return Number.POSITIVE_INFINITY;
  return Math.floor((rIn * out * 1000) / ((rOut - out) * 997)) + 1;
}

/** 정해진 양을 넣을 때 받을 양 (exact in) */
export function amountOutForIn(inp: number, rIn: number, rOut: number): number {
  return Math.floor((inp * 997 * rOut) / (rIn * 1000 + inp * 997));
}

export function quoteFor(side: TradeSide, qty: number, r: Reserves): TradeQuote {
  const price = r.krw / r.share;
  if (side === "buy") {
    const krw = amountInForOut(qty, r.krw, r.share);
    const noFee = Math.ceil((r.krw * qty) / (r.share - qty));
    return { side, qty, krw, fee: Math.max(0, krw - noFee), price, priceAfter: (r.krw + krw) / (r.share - qty) };
  }
  const krw = amountOutForIn(qty, r.share, r.krw);
  const noFee = Math.floor((qty * r.krw) / (r.share + qty));
  return { side, qty, krw, fee: Math.max(0, noFee - krw), price, priceAfter: (r.krw - krw) / (r.share + qty) };
}

/** 사고팔고 난 뒤의 풀 */
export function afterTrade(side: TradeSide, qty: number, r: Reserves): Reserves {
  return side === "buy"
    ? { share: r.share - qty, krw: r.krw + amountInForOut(qty, r.krw, r.share) }
    : { share: r.share + qty, krw: r.krw - amountOutForIn(qty, r.share, r.krw) };
}

/** 값(KRW/개)을 target에 가장 가깝게 만드는 거래. 올리려면 사고(exact out) 내리려면 판다(exact in). 수수료까지 넣은 정확한 식으로 찾는다 */
export function tradeToReach(target: number, r: Reserves): { side: TradeSide; qty: number; priceAfter: number } {
  const side: TradeSide = r.krw / r.share > target ? "sell" : "buy";
  const priceAfter = (q: number) => {
    const n = afterTrade(side, q, r);
    return n.krw / n.share;
  };
  let lo = 0;
  let hi = side === "sell" ? r.share : r.share - 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (side === "sell" ? priceAfter(mid) > target : priceAfter(mid) < target) lo = mid;
    else hi = mid;
  }
  const qty = Math.abs(priceAfter(lo) - target) <= Math.abs(priceAfter(hi) - target) ? lo : hi;
  return { side, qty, priceAfter: priceAfter(qty) };
}
