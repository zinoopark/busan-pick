// 마켓 종목의 값 흐름(차트). 유니스왑 차트처럼, 풀을 건드린 거래마다 거래 직후의 값(풀 KRW ÷ 풀 토큰)이다.
// 체인의 거래 기록에서 읽는다: 풀 계정의 서명 목록(getSignaturesForAddress) → 거래마다 거래 뒤 잔액(postTokenBalances)의 풀 금고 둘.
// 읽은 것은 DB(pool_prices)에 쌓아 두고, 다음에는 마지막으로 읽은 거래 뒤의 새 거래만 읽는다.
// 시각은 체인의 블록 시각 그대로다(꾸민 시간 없음, docs/DECISIONS.md).
import type { PublicKey } from "@solana/web3.js";
import { asc, eq } from "drizzle-orm";

import type { PricePoint } from "~/lib/types";
import { pool, withRpc } from "./chain/connection";
import { getDb, schema } from "./db";
import * as P from "./program";

const { poolPrices } = schema;

/** 이 풀의 값 흐름(오래된 것부터). 풀이 바뀌지 않은 거래(배당 지급 등)는 뺀다 */
export async function poolHistory(shareMint: PublicKey, krwMint: PublicKey): Promise<PricePoint[]> {
  const db = getDb();
  const poolAddr = P.poolPda(shareMint).toBase58();
  const cached = await db.select().from(poolPrices).where(eq(poolPrices.pool, poolAddr)).orderBy(asc(poolPrices.slot));
  const known = new Set(cached.map((r) => r.signature));
  const latest = cached.at(-1)?.signature;

  // 마지막으로 읽은 거래보다 새 거래(최신이 먼저 온다)
  const sigs = await withRpc((c) =>
    c.getSignaturesForAddress(P.poolPda(shareMint), { until: latest, limit: 1000 }, "confirmed"),
  );
  const fresh = sigs.filter((s) => !s.err && !known.has(s.signature)).reverse();
  const read = await pool(fresh, 4, async (s) => {
    const tx = await withRpc((c) =>
      c.getTransaction(s.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }),
    );
    if (!tx?.meta || tx.meta.err) return null;
    const vaults = (tx.meta.postTokenBalances ?? []).filter((b) => b.owner === poolAddr);
    const share = vaults.find((b) => b.mint === shareMint.toBase58());
    const krw = vaults.find((b) => b.mint === krwMint.toBase58());
    if (!share || !krw) return null; // 풀 금고 둘을 다 건드리지 않은 거래
    return {
      signature: s.signature,
      pool: poolAddr,
      slot: tx.slot,
      blockTime: tx.blockTime ?? s.blockTime ?? Math.floor(Date.now() / 1000),
      share: Number(share.uiTokenAmount.amount),
      krw: Number(krw.uiTokenAmount.amount),
    };
  });
  const rows = read.filter((r): r is NonNullable<typeof r> => !!r);
  if (rows.length) await db.insert(poolPrices).values(rows).onConflictDoNothing();

  const all = [...cached, ...rows].sort((a, b) => a.slot - b.slot);
  const out: PricePoint[] = [];
  let prev: { share: number; krw: number } | null = null;
  for (const r of all) {
    if (r.share <= 0) continue;
    if (prev && prev.share === r.share && prev.krw === r.krw) continue;
    prev = r;
    out.push({ t: r.blockTime, price: r.krw / r.share, signature: r.signature });
  }
  return out;
}
