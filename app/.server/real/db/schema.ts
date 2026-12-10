// Neon Postgres 스키마 (Drizzle). docs/DECISIONS.md "데이터".
import {
  bigint,
  boolean,
  index,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type PlaceNameI18n = Partial<Record<"en" | "ja" | "zh-TW", { name: string; category: string }>>;

/** 흉내 로그인 참가자. id는 쿠키에 든다. */
export const viewers = pgTable("viewers", {
  id: text("id").primaryKey(),
  verified: boolean("verified").notNull().default(false),
  currentSessionId: text("current_session_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type RunningState = { label: string; done: number; total: number };
export type TxRecord = { signature: string; label: string };

/** 시연 회차: 관광객 지갑 하나 + 그 사람만의 이재모피자 ITO 회차 */
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  viewerId: text("viewer_id").notNull(),
  walletAddress: text("wallet_address").notNull(),
  walletSecretEnc: text("wallet_secret_enc").notNull(), // AES-256-GCM
  step: integer("step").notNull().default(0), // 0~4 (app/lib/types.ts DemoStep)
  running: jsonb("running").$type<RunningState | null>(),
  runningSince: timestamp("running_since", { withTimezone: true }),
  lastTxs: jsonb("last_txs").$type<TxRecord[]>().notNull().default([]),
  // 이재모피자 회차의 온체인 주소(5단계, 8단계에 채워진다)
  jaemoMint: text("jaemo_mint"),
  jaemoIto: text("jaemo_ito"),
  jaemoPool: text("jaemo_pool"),
  proposedAt: timestamp("proposed_at", { withTimezone: true }), // DB증권이 ITO를 제안한 때(첫 누름)
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** [다음 단계로]가 보내는 거래 하나하나. 실패하면 이어서 돌기 위해 적는다. */
export const stepJobs = pgTable(
  "step_jobs",
  {
    id: serial("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    step: integer("step").notNull(),
    key: text("key").notNull(), // 명령 단위 이름. 예: "sub:priority:<지갑>", "settle:general:<지갑>", "boost:3"
    status: text("status").notNull().default("pending"), // sent(보내기 전에 적음) | confirmed | failed | expired
    signature: text("signature"),
    lastValidBlockHeight: bigint("last_valid_block_height", { mode: "number" }), // sent의 만료 높이(다시 돌 때 결과를 가리려고)
    error: text("error"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("step_jobs_unique").on(t.sessionId, t.step, t.key)],
);

/**
 * 풀 값의 흐름(차트): 풀을 건드린 거래마다 거래 직후의 풀(체인 거래 기록에서 읽은 것).
 * 차트를 열 때 체인에서 새 거래만 더 읽어 쌓는다(app/.server/real/chart.ts).
 */
export const poolPrices = pgTable(
  "pool_prices",
  {
    signature: text("signature").primaryKey(),
    pool: text("pool").notNull(), // 풀 계정(PDA)
    slot: bigint("slot", { mode: "number" }).notNull(),
    blockTime: bigint("block_time", { mode: "number" }).notNull(), // 초
    share: bigint("share", { mode: "number" }).notNull(), // 거래 직후 풀의 토큰
    krw: bigint("krw", { mode: "number" }).notNull(), // 거래 직후 풀의 KRW
  },
  (t) => [index("pool_prices_pool_slot").on(t.pool, t.slot)],
);

/** 앱에 등록된 가게(카카오 장소). 처음 좋아요를 받거나 시드에서 등록된다. */
export const places = pgTable("places", {
  id: text("id").primaryKey(), // 카카오 장소 ID
  name: text("name").notNull(),
  category: text("category").notNull().default(""),
  address: text("address").notNull().default(""),
  roadAddress: text("road_address"),
  phone: text("phone"),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  placeUrl: text("place_url"),
  /** 카카오 검색으로 들어온 가게의 이름·분류 번역(AI). 사전(app/lib/i18n/dict)에 있는 가게는 비워 둔다 */
  nameI18n: jsonb("name_i18n").$type<PlaceNameI18n>(),
  imageUrl: text("image_url"), // 카카오 이미지 검색 썸네일. ""이면 찾아봤지만 없음, null이면 아직 안 찾음
  baseLikes: integer("base_likes").notNull().default(0), // 시드: 다른 관광객의 좋아요
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** 좋아요: 시연 회차(지갑)마다 가게당 한 번. 누른 때는 우선 청약 대상을 가린다(PRD 7.2). */
export const likes = pgTable(
  "likes",
  {
    placeId: text("place_id").notNull(),
    sessionId: text("session_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.placeId, t.sessionId] })],
);

/** 화면에 보일 거래 기록과 산 값 계산의 근거 */
export const txs = pgTable("txs", {
  id: serial("id").primaryKey(),
  sessionId: text("session_id"), // 공유 거래(시드)는 null
  kind: text("kind").notNull(), // topup | exchange | pay | subscribe | allocate | refund | trade | dividend | seed
  label: text("label").notNull(),
  signature: text("signature").notNull(),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** 남용 막기: 비용이 드는 동작의 기록(app/.server/limits.ts). IP는 해시로만 둔다. */
export const rateEvents = pgTable(
  "rate_events",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(), // signup | reset | advance | topup | ai | admin_fail(관리 화면 비밀번호 틀림)
    ipHash: text("ip_hash").notNull(),
    viewerId: text("viewer_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("rate_events_kind_time").on(t.kind, t.createdAt)],
);

/** 시드가 만든 온체인 주소와 시연용 지갑(비밀키는 암호화) */
export const registry = pgTable("registry", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** 바깥 API 사용 기록(app/.server/api-log.ts). 부를 때마다 한 줄. 보기: pnpm usage */
export const apiCalls = pgTable(
  "api_calls",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    provider: text("provider").notNull(), // openai | kakao | solana
    op: text("op").notNull(), // chat.completions, local.keyword, image.search, maps.static, rpc, tx
    viewerId: text("viewer_id"),
    route: text("route"), // 요청한 주소(POST /api/ai) 또는 script:seed
    requestId: text("request_id"),
    status: integer("status"),
    ok: boolean("ok").notNull(),
    ms: integer("ms"),
    model: text("model"),
    inputTokens: integer("input_tokens"),
    cachedTokens: integer("cached_tokens"),
    outputTokens: integer("output_tokens"),
    reasoningTokens: integer("reasoning_tokens"),
    totalTokens: integer("total_tokens"),
    units: integer("units"),
    lamports: bigint("lamports", { mode: "number" }),
    signature: text("signature"),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
  },
  (t) => [index("api_calls_at_idx").on(t.at), index("api_calls_viewer_idx").on(t.viewerId)],
);

/**
 * 방문 기록(app/.server/visit-log.ts): 화면 열기·화면 옮기기·버튼 동작·API 요청마다 한 줄. 보기: /admin
 * IP는 해시로만(limits.ts와 같은 해시라 rate_events와 맞춰 볼 수 있다).
 */
export const pageViews = pgTable(
  "page_views",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    viewerId: text("viewer_id"),
    kind: text("kind").notNull(), // page(주소로 열기) | nav(앱 안에서 옮기기) | action(폼 보내기) | api
    method: text("method").notNull(),
    path: text("path").notNull(),
    query: text("query"),
    status: integer("status"),
    ms: integer("ms"),
    ipHash: text("ip_hash"),
    country: text("country"),
    city: text("city"),
    device: text("device"), // mobile | desktop | bot
    browser: text("browser"),
    os: text("os"),
    lang: text("lang"),
    referrer: text("referrer"),
    ua: text("ua"),
    requestId: text("request_id"),
  },
  (t) => [index("page_views_at_idx").on(t.at), index("page_views_viewer_idx").on(t.viewerId)],
);
