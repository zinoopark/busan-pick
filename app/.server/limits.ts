// 남용 막기. 심사 기간에 누구나 라이브 URL을 쓰므로, 비용이 드는 동작을 같은 곳(IP)·같은 참가자·전체 기준으로
// 시간 창 안에서 센다. 서버 ops 지갑의 시험용 SOL이 바닥나 시연이 멈추지 않게 하는 것이 목적이다.
// - 가입·[처음으로]: 온체인 비용은 없지만 DB를 채우므로 IP·참가자당 횟수 제한
// - [다음 단계로]·시연용 충전: 온체인 거래(수수료·임대료)가 들므로 횟수 제한 + ops 지갑 잔액 하한
// 같은 와이파이(데모데이 행사장)를 여럿이 쓰면 IP가 같으므로 IP 한도는 넉넉히 둔다.
import { createHash } from "node:crypto";
import { and, count, eq, gt } from "drizzle-orm";

export type LimitKind = "signup" | "reset" | "advance" | "topup" | "ai";

export type LimitRule = {
  windowMin: number;
  perIp: number;
  perViewer?: number;
  global?: number;
  /** ops 지갑에 이만큼(SOL) 넘게 있어야 한다 */
  minOpsSol?: number;
};

export const RULES: Record<LimitKind, LimitRule> = {
  signup: { windowMin: 60, perIp: 60 },
  reset: { windowMin: 60, perIp: 60, perViewer: 12 },
  advance: { windowMin: 60, perIp: 120, perViewer: 48, global: 600, minOpsSol: 1 },
  topup: { windowMin: 60, perIp: 60, perViewer: 12, global: 300, minOpsSol: 1 },
  // AI 모드 한 번의 대화(OpenAI 호출 비용)
  ai: { windowMin: 60, perIp: 300, perViewer: 80, global: 2000 },
};

const MESSAGES = {
  busy: "잠시 뒤 다시 해 주세요. 짧은 시간에 요청이 많아 시연을 잠깐 쉬어 가요.",
  sol: "시연에 쓰는 시험용 SOL이 거의 떨어져서 잠깐 멈췄어요. 곧 채워 둘게요.",
};

export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip");
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return real || fwd || "local";
}

export function ipHash(ip: string): string {
  return createHash("sha256")
    .update(`${process.env.SESSION_SECRET ?? "busanpick"}:${ip}`)
    .digest("hex")
    .slice(0, 32);
}

let opsSolCache: { at: number; sol: number } | null = null;
async function opsSol(): Promise<number> {
  if (opsSolCache && Date.now() - opsSolCache.at < 60_000) return opsSolCache.sol;
  const { connection } = await import("./real/chain/connection");
  const { opsKeypair } = await import("./real/chain/keys");
  const sol = (await connection().getBalance(opsKeypair().publicKey)) / 1e9;
  opsSolCache = { at: Date.now(), sol };
  return sol;
}

/** 테스트 실행기만 아는 우회 토큰(서버 비밀값에서 만든다). 횟수 제한만 건너뛰고 SOL 하한은 그대로 본다. */
export function limitBypassToken(): string {
  return createHash("sha256").update(`${process.env.SESSION_SECRET ?? ""}:limit-bypass`).digest("hex");
}

export type LimitResult = { ok: true } | { ok: false; error: string; reason: "ip" | "viewer" | "global" | "sol" };

/**
 * 한도를 보고, 넘지 않았으면 이번 동작을 기록한다. BUSANPICK_LIMITS=off면 언제나 통과.
 * rule을 주면 그 규칙으로 센다(테스트용).
 */
export async function checkLimit(
  request: Request,
  kind: LimitKind,
  viewerId?: string,
  rule: LimitRule = RULES[kind],
): Promise<LimitResult> {
  if (process.env.BUSANPICK_LIMITS === "off") return { ok: true };
  const { getDb, schema } = await import("./real/db");
  const db = getDb();
  const t = schema.rateEvents;
  const since = new Date(Date.now() - rule.windowMin * 60_000);
  const ip = ipHash(clientIp(request));
  const bypass = !!process.env.SESSION_SECRET && request.headers.get("x-busanpick-limit-bypass") === limitBypassToken();
  const recent = (extra: ReturnType<typeof eq>) =>
    db
      .select({ n: count() })
      .from(t)
      .where(and(eq(t.kind, kind), gt(t.createdAt, since), extra))
      .then((r) => Number(r[0]?.n ?? 0));

  const [byIp, byViewer, all] = await Promise.all([
    recent(eq(t.ipHash, ip)),
    rule.perViewer && viewerId ? recent(eq(t.viewerId, viewerId)) : Promise.resolve(0),
    rule.global ? recent(eq(t.kind, kind)) : Promise.resolve(0),
  ]);
  if (!bypass) {
    if (byIp >= rule.perIp) return { ok: false, error: MESSAGES.busy, reason: "ip" };
    if (rule.perViewer && byViewer >= rule.perViewer) return { ok: false, error: MESSAGES.busy, reason: "viewer" };
    if (rule.global && all >= rule.global) return { ok: false, error: MESSAGES.busy, reason: "global" };
  }
  if (rule.minOpsSol) {
    const sol = await opsSol().catch(() => Number.POSITIVE_INFINITY); // RPC가 잠깐 안 되면 막지 않는다
    if (sol < rule.minOpsSol) {
      console.error(`[limits] ops 지갑 SOL ${sol.toFixed(3)} < ${rule.minOpsSol}: ${kind} 막음`);
      return { ok: false, error: MESSAGES.sol, reason: "sol" };
    }
  }
  await db.insert(t).values({ kind, ipHash: ip, viewerId: viewerId ?? null });
  return { ok: true };
}
