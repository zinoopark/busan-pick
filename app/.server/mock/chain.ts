// 가짜 체인 흉내: base58 주소와 거래 서명, 탐색기 링크, AMM 식.
import type { Tx } from "~/lib/types";

import { FEE_PCT } from "./config";

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function randomBase58(length: number, rand: () => number = Math.random): string {
  let out = B58[1 + Math.floor(rand() * (B58.length - 1))]; // 맨 앞은 '1'이 아니게
  for (let i = 1; i < length; i++) out += B58[Math.floor(rand() * B58.length)];
  return out;
}

/** 시드가 같으면 늘 같은 주소(가게 지갑, 민트). 서버를 다시 켜도 결제 QR이 그대로 맞는다. */
export function seededAddress(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  return randomBase58(44, rand);
}

export function randomAddress(): string {
  return randomBase58(44);
}

export function randomId(): string {
  return crypto.randomUUID();
}

/** 가짜 거래 하나: 무작위 base58 서명(약 88자)과 devnet 탐색기 링크 */
export function fakeTx(label: string): Tx {
  const signature = randomBase58(87 + Math.round(Math.random()));
  return {
    signature,
    label,
    explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
  };
}

export const KRW_MINT = seededAddress("busanpick:mint:KRW");
export const USDC_MINT = seededAddress("busanpick:mint:USDC");

// ─── AMM (Uniswap V2: x·y=k, 수수료 0.3%는 풀에 남는다) ────────────────

export type Pool = { token: number; krw: number };

const FEE_NUM = 1000 - Math.round(FEE_PCT * 10); // 997

export const spotPrice = (pool: Pool) => pool.krw / pool.token;

/** qty개를 살 때 낼 KRW(수수료 포함, 올림)와 그 가운데 수수료 */
export function buyCost(pool: Pool, qty: number): { krw: number; fee: number } {
  if (qty <= 0) return { krw: 0, fee: 0 };
  if (qty >= pool.token) return { krw: Number.MAX_SAFE_INTEGER, fee: 0 };
  const krw = Math.ceil((pool.krw * qty * 1000) / ((pool.token - qty) * FEE_NUM));
  const noFee = Math.ceil((pool.krw * qty) / (pool.token - qty));
  return { krw, fee: Math.max(0, krw - noFee) };
}

/** qty개를 팔 때 받을 KRW(수수료 뺀 뒤, 내림)와 수수료 */
export function sellProceeds(pool: Pool, qty: number): { krw: number; fee: number } {
  if (qty <= 0) return { krw: 0, fee: 0 };
  const krw = Math.floor((qty * FEE_NUM * pool.krw) / (pool.token * 1000 + qty * FEE_NUM));
  const noFee = Math.floor((qty * pool.krw) / (pool.token + qty));
  return { krw, fee: Math.max(0, noFee - krw) };
}

/** 비례 배정: 각자 내림한 뒤 남는 개수를 나머지가 큰 순서로 하나씩 */
export function prorata(requests: number[], available: number): number[] {
  const total = requests.reduce((a, b) => a + b, 0);
  if (total <= available) return [...requests];
  const exact = requests.map((q) => (q * available) / total);
  const out = exact.map(Math.floor);
  let left = available - out.reduce((a, b) => a + b, 0);
  const order = exact
    .map((v, i) => ({ i, r: v - Math.floor(v) }))
    .sort((a, b) => b.r - a.r);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}
