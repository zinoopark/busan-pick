// 바깥 API 사용 기록: OpenAI, 카카오(검색·사진·지도), 솔라나(RPC·거래). 부를 때마다 api_calls 표에 한 줄.
// 누가(참가자), 어디서(화면 주소), 무엇을(제공자·동작), 얼마나(토큰·건수·수수료·시간) 썼는지 남긴다.
// 보기: `pnpm usage [시간]` (scripts/usage.ts)
import { waitUntil } from "@vercel/functions";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";

export type ApiProvider = "openai" | "kakao" | "solana";

export type ApiCtx = {
  viewerId?: string | null;
  /** 요청한 화면·API 주소(예: POST /api/ai), 스크립트면 script:seed */
  route?: string;
  /** 같은 요청에서 나온 호출을 묶는다(Vercel 요청 ID) */
  requestId?: string;
  /** 이 요청의 화면 언어(ko·en·ja·zh-TW). 서버가 만드는 글이 따른다 */
  locale?: string;
};

export type ApiLogEntry = {
  provider: ApiProvider;
  /** 동작: chat.completions, local.keyword, image.search, maps.static, rpc, tx … */
  op: string;
  status?: number | null; // HTTP 상태
  ok: boolean;
  ms?: number | null;
  model?: string | null;
  inputTokens?: number | null;
  cachedTokens?: number | null;
  outputTokens?: number | null;
  reasoningTokens?: number | null;
  totalTokens?: number | null;
  /** 건수(검색 결과 수, RPC 묶음 크기, 거래 서명 수) */
  units?: number | null;
  /** 솔라나 수수료(lamports) */
  lamports?: number | null;
  signature?: string | null;
  detail?: Record<string, unknown>;
};

const store = new AsyncLocalStorage<ApiCtx>();

const defaultRoute = () =>
  process.env.VERCEL || /react-router|vite/.test(process.argv[1] ?? "") ? "server" : `script:${basename(process.argv[1] ?? "node").replace(/\.[cm]?[jt]s$/, "")}`;

export function apiCtx(): ApiCtx {
  return store.getStore() ?? {};
}

/** 요청의 주소와 요청 ID(Vercel 요청 ID, 없으면 새로) */
export function apiCtxFromRequest(request: Request, viewerId: string | null): ApiCtx {
  const url = new URL(request.url);
  return {
    viewerId,
    route: `${request.method} ${url.pathname.replace(/\.data$/, "")}`,
    requestId: request.headers.get("x-vercel-id") ?? randomUUID(),
  };
}

/** fn 안에서(그 안의 비동기 흐름 전부) 부른 API에 ctx를 붙인다. root.tsx의 미들웨어가 요청마다 쓴다. */
export function runWithApiCtx<T>(ctx: ApiCtx, fn: () => T): T {
  return store.run({ ...store.getStore(), ...ctx }, fn);
}

const pending = new Set<Promise<unknown>>();

/** 한 줄 남긴다. 기록이 실패해도 원래 일은 막지 않는다(그때는 Vercel 로그에 같은 내용을 찍는다). */
export function logApi(entry: ApiLogEntry): void {
  if (process.env.BUSANPICK_API_LOG === "off") return;
  const ctx = apiCtx();
  const row = {
    provider: entry.provider,
    op: entry.op,
    viewerId: ctx.viewerId ?? null,
    route: ctx.route ?? defaultRoute(),
    requestId: ctx.requestId ?? null,
    status: entry.status ?? null,
    ok: entry.ok,
    ms: entry.ms != null ? Math.round(entry.ms) : null,
    model: entry.model ?? null,
    inputTokens: entry.inputTokens ?? null,
    cachedTokens: entry.cachedTokens ?? null,
    outputTokens: entry.outputTokens ?? null,
    reasoningTokens: entry.reasoningTokens ?? null,
    totalTokens: entry.totalTokens ?? null,
    units: entry.units ?? null,
    lamports: entry.lamports ?? null,
    signature: entry.signature ?? null,
    detail: entry.detail ?? null,
  };
  const p = (async () => {
    const { getDb, schema } = await import("./real/db");
    await getDb().insert(schema.apiCalls).values(row);
  })()
    .catch((e) => console.error("[api-log]", e instanceof Error ? e.message : e, JSON.stringify(row)))
    .finally(() => pending.delete(p));
  pending.add(p);
  try {
    waitUntil(p);
  } catch {
    // Vercel 밖: 프로세스가 살아 있으니 그대로 둔다
  }
}

/** 남은 기록을 다 쓸 때까지 기다린다(스크립트가 끝나기 전에). */
export async function flushApiLog() {
  while (pending.size > 0) await Promise.allSettled([...pending]);
}

/** 기록하며 fetch. 응답 본문은 부른 쪽이 읽는다(토큰 같은 본문 정보는 부른 쪽이 logApi로). */
export async function trackedFetch(
  input: string | URL,
  init: RequestInit | undefined,
  entry: Omit<ApiLogEntry, "ok" | "status" | "ms">,
): Promise<Response> {
  const t0 = performance.now();
  try {
    const res = await fetch(input, init);
    logApi({ ...entry, ok: res.ok, status: res.status, ms: performance.now() - t0 });
    return res;
  } catch (e) {
    logApi({
      ...entry,
      ok: false,
      ms: performance.now() - t0,
      detail: { ...entry.detail, error: e instanceof Error ? e.message.slice(0, 300) : String(e) },
    });
    throw e;
  }
}

/** 솔라나 Connection에 끼우는 fetch: JSON-RPC 메서드 이름과 어느 RPC인지(주소의 키는 빼고 호스트만)를 남긴다. */
export function rpcFetch(rpcUrl: string): typeof fetch {
  const host = (() => {
    try {
      return new URL(rpcUrl).host;
    } catch {
      return "unknown";
    }
  })();
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    let methods: string[] = [];
    try {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      methods = (Array.isArray(body) ? body : body ? [body] : []).map((b: { method?: string }) => b.method ?? "?");
    } catch {
      // 본문을 못 읽어도 호출은 남긴다
    }
    const t0 = performance.now();
    try {
      const res = await fetch(input, init);
      logApi({
        provider: "solana",
        op: "rpc",
        ok: res.ok,
        status: res.status,
        ms: performance.now() - t0,
        units: Math.max(1, methods.length),
        detail: { host, method: methods.length === 1 ? methods[0] : methods },
      });
      return res;
    } catch (e) {
      logApi({
        provider: "solana",
        op: "rpc",
        ok: false,
        ms: performance.now() - t0,
        units: Math.max(1, methods.length),
        detail: { host, method: methods.length === 1 ? methods[0] : methods, error: e instanceof Error ? e.message.slice(0, 300) : String(e) },
      });
      throw e;
    }
  }) as typeof fetch;
}
