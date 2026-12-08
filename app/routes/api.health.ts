// 공개 상태 점검: GET /api/health
// 웹앱이 기대는 셋(DB, 솔라나 RPC, 수수료를 내는 ops 지갑의 SOL)을 한 번에 보고 JSON으로 돌려준다.
// 셋 다 괜찮으면 200, 하나라도 안 되면 503. 비밀값은 담지 않는다(ops 지갑과 계약 셋의 주소는 원래 공개).
// 자주 불려도 RPC·DB를 덜 부르도록 Vercel CDN에 30초 둔다.
import { sql } from "drizzle-orm";

import { connection } from "~/.server/real/chain/connection";
import { opsKeypair } from "~/.server/real/chain/keys";
import { getDb } from "~/.server/real/db";
import { marketProgramId, programId, registryProgramId } from "~/.server/real/program";

/** app/.server/limits.ts의 minOpsSol과 같다: 이 아래면 [다음 단계로]·시연용 충전을 막는다 */
const MIN_OPS_SOL = 1;
const TIMEOUT_MS = 4000;

type Check = { ok: boolean; ms: number; detail?: string; [k: string]: unknown };

async function timed(fn: () => Promise<Record<string, unknown>>): Promise<Check> {
  const t = Date.now();
  try {
    const extra = await Promise.race([
      fn(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`timeout ${TIMEOUT_MS}ms`)), TIMEOUT_MS)),
    ]);
    return { ok: extra.ok !== false, ms: Date.now() - t, ...extra };
  } catch (e) {
    return { ok: false, ms: Date.now() - t, detail: (e as Error).message.slice(0, 120) };
  }
}

export async function loader() {
  const [db, rpc, ops] = await Promise.all([
    timed(async () => {
      await getDb().execute(sql`select 1`);
      return {};
    }),
    timed(async () => ({ slot: await connection().getSlot() })),
    timed(async () => {
      const sol = (await connection().getBalance(opsKeypair().publicKey)) / 1e9;
      return { ok: sol >= MIN_OPS_SOL, sol: Math.round(sol * 1000) / 1000, minSol: MIN_OPS_SOL };
    }),
  ]);
  const ok = db.ok && rpc.ok && ops.ok;
  return Response.json(
    {
      status: ok ? "ok" : "degraded",
      time: new Date().toISOString(),
      commit: process.env.BUSANPICK_COMMIT ?? null,
      cluster: "devnet",
      programs: { issuance: programId().toBase58(), registry: registryProgramId().toBase58(), market: marketProgramId().toBase58() },
      opsWallet: opsKeypair().publicKey.toBase58(),
      checks: { db, rpc, opsSol: ops },
    },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30" },
    },
  );
}
