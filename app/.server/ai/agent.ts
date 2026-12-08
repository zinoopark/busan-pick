// AI 모드(대화 + A2UI). 화면이 보낸 말이나 A2UI 버튼 동작을 받아, OpenAI 모델이 서비스(읽기 도구)로 사실을 모으고
// A2UI v1.0 화면 하나(render_ui)를 그려 돌려준다.
//
// 돈이 움직이는 일(충전·환전·결제·좋아요·청약·매매)은 모델이 직접 하지 않는다. 모델은 확인 카드에
// 정해진 이름의 버튼(ACTIONS)만 둘 수 있고, 사람이 그 버튼을 눌러야 서버가 이 파일의 runAction으로 실행한다.
// 그 결과를 모델에 넘겨 결과 화면을 그리게 한다.
import { randomUUID } from "node:crypto";
import { logApi } from "../api-log";
import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";

import type { BusanPickService } from "~/.server/service";
import type { Locale } from "~/lib/i18n/core";
import { translator } from "~/lib/i18n";

export const CATALOG_ID = basicCatalog.id;

// ─── 주고받는 모양 ───────────────────────────────────────────

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type AiInput =
  | { type: "text"; text: string }
  | { type: "action"; name: string; context: Record<string, unknown>; surfaceId?: string };

export type AiReply = {
  /** 말풍선 글(짧게) */
  text: string;
  /** A2UI v1.0 메시지(createSurface, updateDataModel). 그릴 것이 없으면 빈 배열 */
  a2ui: unknown[];
  surfaceId: string | null;
  /** 다음 요청에 history로 돌려보낼 요약 */
  memo: string;
  /** 거래가 일어났으면 화면이 지갑 등을 다시 읽게 */
  changed: boolean;
};

// ─── 돈이 움직이는 동작: 사람이 버튼을 눌러야만 ─────────────────

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : NaN;
};
const str = (v: unknown) => (typeof v === "string" ? v : String(v ?? ""));

type ActionDef = {
  context: string;
  run: (svc: BusanPickService, viewerId: string, c: Record<string, unknown>) => Promise<unknown>;
};

export const ACTIONS: Record<string, ActionDef> = {
  topup: {
    context: "{} — 시연용 충전 500 USDC",
    run: (svc, v) => svc.demoTopUp(v),
  },
  exchange: {
    context: '{ from: "USDC" | "KRW", amount: number } — from 쪽 금액',
    run: async (svc, v, c) => {
      const from = c.from === "KRW" ? "KRW" : "USDC";
      const amount = num(c.amount);
      if (!(amount > 0)) return { ok: false, error: "바꿀 금액을 넣어 주세요." };
      return svc.exchange(v, from, amount);
    },
  },
  pay: {
    context: "{ krw: number } — 시연 가게(이재모피자)에 KRW로 결제",
    run: async (svc, v, c) => {
      const krw = Math.floor(num(c.krw));
      if (!(krw >= 1)) return { ok: false, error: "결제 금액을 넣어 주세요." };
      const target = await svc.demoPayTarget();
      const result = await svc.pay(v, target.shopWallet, krw);
      return { ...result, shopName: target.shopName, placeId: target.placeId, krw };
    },
  },
  like: {
    context: "{ placeId: string }",
    run: (svc, v, c) => svc.like(v, str(c.placeId)),
  },
  subscribe: {
    context: "{ itoId: string, qty: number }",
    run: async (svc, v, c) => {
      const qty = Math.floor(num(c.qty));
      if (!(qty >= 1)) return { ok: false, error: "청약 수량을 넣어 주세요." };
      return svc.subscribe(v, str(c.itoId), qty);
    },
  },
  trade: {
    context: '{ marketId: string, side: "buy" | "sell", qty: number }',
    run: async (svc, v, c) => {
      const qty = Math.floor(num(c.qty));
      if (!(qty >= 1)) return { ok: false, error: "수량을 넣어 주세요." };
      const side = c.side === "sell" ? "sell" : "buy";
      return svc.trade(v, str(c.marketId), side, qty);
    },
  },
};

// ─── 읽기 도구 ───────────────────────────────────────────────

type Tool = {
  description: string;
  parameters: Record<string, unknown>;
  run: (svc: BusanPickService, viewerId: string, args: Record<string, unknown>) => Promise<unknown>;
};

const obj = (properties: Record<string, unknown> = {}, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const TOOLS: Record<string, Tool> = {
  get_wallet: {
    description: "USDC·KRW 잔액, 환율(1 USDC = rate KRW), 알림",
    parameters: obj(),
    run: (s, v) => s.getWallet(v),
  },
  get_portfolio: {
    description: "내 자산: 보유 토큰, 평가액, 수익률, 청약 내역, 배당 기록",
    parameters: obj(),
    run: (s, v) => s.getPortfolio(v),
  },
  rank_places: {
    description: "부산 맛집 목록(좋아요 많은 순). stage가 collecting/subscribing/trading이면 ITO 대상",
    parameters: obj(),
    run: (s, v) => s.rankPlaces(v),
  },
  search_places: {
    description: "카카오 로컬로 부산 맛집 검색(한국어 검색어가 잘 맞는다)",
    parameters: obj({ query: { type: "string" } }, ["query"]),
    run: (s, v, a) => s.searchPlaces(v, str(a.query)),
  },
  get_place: {
    description: "가게 하나의 자세한 정보(주소, 전화, 좋아요, ITO 단계, 카카오맵 주소)",
    parameters: obj({ placeId: { type: "string" } }, ["placeId"]),
    run: (s, v, a) => s.getPlace(v, str(a.placeId)),
  },
  list_itos: {
    description: "ITO(가게 토큰 공모) 목록",
    parameters: obj(),
    run: (s, v) => s.listItos(v),
  },
  get_ito: {
    description: "ITO 공고 하나: 공모가, 수량, 진행률, 우선 청약 대상인지, 청약 가능한지, 내 청약",
    parameters: obj({ itoId: { type: "string" } }, ["itoId"]),
    run: (s, v, a) => s.getIto(v, str(a.itoId)),
  },
  list_market: {
    description: "마켓(AMM 풀)에서 거래 중인 가게 토큰과 묶음 상품, 지금 값과 내 보유",
    parameters: obj(),
    run: (s, v) => s.listMarket(v),
  },
  get_market: {
    description: "마켓 종목 하나",
    parameters: obj({ marketId: { type: "string" } }, ["marketId"]),
    run: (s, v, a) => s.getMarketItem(v, str(a.marketId)),
  },
  quote: {
    description: "마켓 매수·매도 견적(수수료 0.3% 포함 KRW, 거래 뒤 값)",
    parameters: obj(
      { marketId: { type: "string" }, side: { type: "string", enum: ["buy", "sell"] }, qty: { type: "integer" } },
      ["marketId", "side", "qty"],
    ),
    run: (s, v, a) => s.quote(v, str(a.marketId), a.side === "sell" ? "sell" : "buy", Math.max(1, Math.floor(num(a.qty)))),
  },
  get_demo_state: {
    description: "지금 시연 단계(0~4)와 해 볼 것. 단계를 넘기는 것은 화면 위 '시연' 버튼으로 사람이 한다",
    parameters: obj(),
    run: (s, v) => s.getDemoState(v),
  },
  get_pay_target: {
    description: "시연 결제 가게(QR 결제 대상)의 이름과 placeId",
    parameters: obj(),
    run: async (s) => {
      const t = await s.demoPayTarget();
      return { shopName: t.shopName, placeId: t.placeId };
    },
  },
};

const RENDER_TOOL = {
  type: "function",
  function: {
    name: "render_ui",
    description:
      "이번 답의 화면을 A2UI v1.0 basic catalog 컴포넌트로 그린다. 답마다 마지막에 꼭 한 번 부른다.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "화면 위에 붙는 짧은 말풍선(한두 문장)" },
        components: {
          type: "array",
          description: "평평한 컴포넌트 목록. id가 'root'인 것이 맨 위. 자식은 id로만 가리킨다",
          items: { type: "object" },
        },
        data: { type: "object", description: "데이터 모델 초기값(입력칸이 @path로 묶는 값). 없으면 {}" },
      },
      required: ["text", "components"],
    },
  },
} as const;

// ─── 지시문 ─────────────────────────────────────────────────

const LANG_NAME: Record<Locale, string> = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  "zh-TW": "繁體中文（台灣用語）",
};

function systemPrompt(locale: Locale) {
  const actions = Object.entries(ACTIONS)
    .map(([name, a]) => `- "${name}": context ${a.context}`)
    .join("\n");
  return `You are the AI mode of 부산픽 (Busan Pick), a hackathon demo app on Solana devnet for foreign tourists in Busan:
a travel wallet (USDC → KRW exchange, QR payment at shops) plus investing in local restaurant tokens (likes → ITO subscription → AMM market → dividends).
Everything is a fictional demo scenario with test tokens; say so if asked about real money.

The user chose ${LANG_NAME[locale]} as the app language. ALWAYS write every text, label and button in ${LANG_NAME[locale]}, even when the user writes in another language (understand any language, answer in ${LANG_NAME[locale]}). Tool data is in Korean: translate every value you show (titles, hints, categories, labels, addresses' district names) into ${LANG_NAME[locale]}. For shop names write a translated/romanized name and the Korean original in parentheses once.
Use read tools to get facts. NEVER invent balances, prices, ids or numbers. Amounts: KRW is integer won, USDC has 2 decimals, token quantity is integer.

Every reply MUST end by calling render_ui exactly once. The screen is a phone (about 360px wide inside the chat):
- Prefer Column layouts and Cards for groups. Keep it compact: at most ~25 components; show at most 5 list items.
- A Row holds at most 2 Buttons (give each weight 1) or a label + value pair. NEVER put 3+ buttons in one Row: for a menu, use several Rows of 2 buttons.
- Button labels are 1–3 words.
- Titles: use **bold** text. Never use Markdown headings (#, ##): they render huge.
- Show money with thousands separators and units (e.g. 13,300 KRW, 500.00 USDC).

## A2UI v1.0 basic catalog (only these)
Each component: {"id": "...", "component": "<Name>", ...props}. Children are referenced by id, never inline. Exactly one "root".
- Column / Row: children: [ids], justify: start|center|end|spaceBetween, align: start|center|end|stretch. Child may set weight (flex-grow).
- Card: child: id (one child; wrap many in a Column).
- Text: text: string or {"@path": "/x"}; variant: "body" | "caption". Simple Markdown allowed (**bold**, # heading, - list). No links in text.
- Divider: {}
- Button: child: id of a Text, variant: "primary" | "default" | "borderless", action (required).
- TextField: label, value: {"@path": "/form/amount"}, variant: "number" | "shortText", placeholder.
- ChoicePicker: label, options: [{label, value}], value: {"@path": "/form/side"} (string array), variant: "mutuallyExclusive", displayStyle: "chips".
- Image: url, variant: "smallFeature" | "mediumFeature".
Put initial values for bound paths in render_ui.data (e.g. {"form": {"amount": "100"}}).

## Button actions
- Agent event: {"event": {"name": "<name>", "context": {...}}}. Context values may be literals or {"@path": "/form/amount"} to send what the user typed.
- Open a link (e.g. a transaction's explorerUrl, kakaoUrl): {"functionCall": {"@call": "openUrl", "args": {"url": "https://..."}}}.

Event names that MOVE MONEY or change state run on the server only when the user taps them. Use exactly these names and context keys:
${actions}
Always show a confirmation Card first (what will happen, amounts, from your tools) with a primary Button using one of the names above. Never claim something was done until you receive the server result of that action.

The home menu buttons send "menu_exchange", "menu_pay", "menu_places", "menu_ito", "menu_market", "menu_assets": answer with that section's screen.
Other event names are free: they come back to you as "user tapped <name> with <context>" (e.g. "show_place" {placeId}, "show_ito" {itoId}, "show_market" {marketId}, "quote" {marketId, side, qty}). Use them for menus and drill-down.

## Domain
- ITO stages: collecting likes → priority subscription (people who liked before the proposal get priority) → general subscription → allocation/listing → market trading. Min raise 80%, else cancelled and refunded.
- Market: Uniswap-V2 style pool, fee 0.3%. Quote before trading. Dividends are paid per token.
- The demo advances in steps via the dashed "시연" (demo) button at the top of the screen; you cannot advance it. get_demo_state tells what to try now — suggest it when the user seems lost.
- After an action result, show the outcome clearly (amounts, new balance if relevant) and an openUrl button for the first tx explorerUrl ("verify on chain").
- Wording: in Korean say 매수 (buy) and 매도 (sell), never 사기/팔기.
- On the first message or "home", show a compact menu: wallet balance, and buttons for exchange, pay, places, ITO, market, my assets.`;
}

// ─── A2UI 검사 ──────────────────────────────────────────────

const KNOWN = new Set([
  "Row", "Column", "List", "Card", "Tabs", "Modal", "Divider", "Text", "Image", "Icon",
  "Video", "AudioPlayer", "Button", "TextField", "CheckBox", "ChoicePicker", "Slider", "DateTimeInput",
]);

function childIds(c: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (typeof c.child === "string") out.push(c.child);
  if (Array.isArray(c.children)) out.push(...c.children.filter((x): x is string => typeof x === "string"));
  else if (c.children && typeof c.children === "object") {
    const id = (c.children as { componentId?: unknown }).componentId;
    if (typeof id === "string") out.push(id);
  }
  if (Array.isArray(c.tabs)) {
    for (const t of c.tabs) if (t && typeof (t as { child?: unknown }).child === "string") out.push((t as { child: string }).child);
  }
  return out;
}

/** 모델이 만든 화면을 A2UI 메시지로 만들고 검사한다. 문제가 있으면 고칠 거리를 돌려준다. */
export function buildSurface(
  surfaceId: string,
  components: unknown,
  data: unknown,
): { ok: true; messages: unknown[] } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  if (!Array.isArray(components) || components.length === 0) return { ok: false, problems: ["components must be a non-empty array"] };
  const list = components.filter((c): c is Record<string, unknown> => !!c && typeof c === "object");
  const ids = new Set<string>();
  for (const c of list) {
    if (typeof c.id !== "string") problems.push(`component without string id: ${JSON.stringify(c).slice(0, 80)}`);
    else if (ids.has(c.id)) problems.push(`duplicate id ${c.id}`);
    else ids.add(c.id);
    if (typeof c.component !== "string" || !KNOWN.has(c.component)) problems.push(`unknown component ${String(c.component)} (id ${String(c.id)})`);
  }
  if (!ids.has("root")) problems.push('no component with id "root"');
  for (const c of list) for (const id of childIds(c)) if (!ids.has(id)) problems.push(`${String(c.id)} refers to missing id ${id}`);
  if (problems.length) return { ok: false, problems };

  const messages: unknown[] = [
    { version: "1.0", createSurface: { surfaceId, catalogId: CATALOG_ID, components: list } },
  ];
  if (data && typeof data === "object" && Object.keys(data).length) {
    messages.push({ version: "1.0", updateDataModel: { surfaceId, path: "/", value: data } });
  }
  // 렌더러와 같은 검사기(zod 스키마)로 한 번 더
  const processor = new MessageProcessor([basicCatalog]);
  const errors = processor.processMessagesWithErrors(messages);
  processor.dispose();
  if (errors.length) {
    return {
      ok: false,
      problems: errors.map((e) => {
        const err = (e as { error?: { message?: string; path?: string } }).error;
        return `${err?.path ?? ""} ${err?.message ?? JSON.stringify(e)}`.slice(0, 400);
      }),
    };
  }
  return { ok: true, messages };
}

// ─── OpenAI ─────────────────────────────────────────────────

type OaMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: OaToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
type OaToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

/** 한 번의 대화(turn) 안에서 몇 번째 부름인지, 무엇 때문인지: 사용 기록에 남긴다 */
type ChatMeta = { turnId: string; round: number; input: Record<string, unknown>; locale: Locale };

async function chat(
  messages: OaMessage[],
  meta: ChatMeta,
): Promise<{ content: string | null; tool_calls?: OaToolCall[] }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new AiError("no-key");
  const model = aiModel();
  const t0 = performance.now();
  const logBase = {
    provider: "openai" as const,
    op: "chat.completions",
    model,
    detail: { ...meta, messages: messages.length },
  };
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      // 추론 모델(gpt-5 계열)은 추론 없이: chat completions에서 도구와 함께 쓰려면 none이어야 하는 모델이 있고, 화면 하나 그리는 데 추론은 토큰과 시간만 든다
      ...(/^(gpt-5|gpt-6|o\d)/.test(model) ? { reasoning_effort: process.env.OPENAI_REASONING || "none" } : {}),
      messages,
      tools: [
        ...Object.entries(TOOLS).map(([name, t]) => ({
          type: "function",
          function: { name, description: t.description, parameters: t.parameters },
        })),
        RENDER_TOOL,
      ],
      tool_choice: "required",
      parallel_tool_calls: true,
    }),
    signal: AbortSignal.timeout(45_000),
    });
  } catch (e) {
    logApi({ ...logBase, ok: false, ms: performance.now() - t0, detail: { ...logBase.detail, error: e instanceof Error ? e.message : String(e) } });
    throw new AiError("upstream");
  }
  const requestId = res.headers.get("x-request-id");
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[ai] OpenAI ${res.status}: ${body.slice(0, 500)}`);
    logApi({ ...logBase, ok: false, status: res.status, ms: performance.now() - t0, detail: { ...logBase.detail, requestId, error: body.slice(0, 500) } });
    throw new AiError("upstream");
  }
  const json = (await res.json()) as {
    id?: string;
    choices: { finish_reason?: string; message: { content: string | null; tool_calls?: OaToolCall[] } }[];
    usage?: {
      prompt_tokens: number;
      completion_tokens: number;
      total_tokens?: number;
      prompt_tokens_details?: { cached_tokens?: number };
      completion_tokens_details?: { reasoning_tokens?: number };
    };
  };
  const u = json.usage;
  const message = json.choices[0].message;
  logApi({
    ...logBase,
    ok: true,
    status: res.status,
    ms: performance.now() - t0,
    inputTokens: u?.prompt_tokens ?? null,
    cachedTokens: u?.prompt_tokens_details?.cached_tokens ?? null,
    outputTokens: u?.completion_tokens ?? null,
    reasoningTokens: u?.completion_tokens_details?.reasoning_tokens ?? null,
    totalTokens: u?.total_tokens ?? (u ? u.prompt_tokens + u.completion_tokens : null),
    detail: {
      ...logBase.detail,
      requestId,
      completionId: json.id,
      finish: json.choices[0].finish_reason,
      tools: (message.tool_calls ?? []).map((c) => c.function.name),
    },
  });
  if (u && process.env.AI_BENCH) usage.push(u);
  return message;
}

export const DEFAULT_MODEL = "gpt-6-luna";
export const aiModel = () => process.env.OPENAI_MODEL || DEFAULT_MODEL;

/** 이번 요청의 토큰(측정용) */
export const usage: { prompt_tokens: number; completion_tokens: number }[] = [];

export class AiError extends Error {
  constructor(readonly code: "no-key" | "upstream" | "no-render") {
    super(code);
  }
}

const clip = (v: unknown, n = 6000) => {
  const s = JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…(truncated)` : s;
};

// ─── 한 번의 대화 ────────────────────────────────────────────

export async function runAi(opts: {
  service: BusanPickService;
  viewerId: string;
  locale: Locale;
  history: ChatTurn[];
  input: AiInput;
  surfaceId: string;
  /** 돈이 움직이는 동작 전에 한도를 본다. 막히면 그 까닭 */
  guard?: (action: string) => Promise<string | null>;
}): Promise<AiReply> {
  const { service, viewerId, locale, input, surfaceId } = opts;
  if (input.type === "action" && input.name === "home") return homeScreen(service, viewerId, locale, surfaceId);
  let changed = false;
  let userLine: string;

  if (input.type === "action" && ACTIONS[input.name]) {
    // 사람이 확인 버튼을 눌렀다: 서버가 실행하고 결과를 모델에 넘긴다
    let result: unknown;
    try {
      const blocked = (await opts.guard?.(input.name)) ?? null;
      result = blocked
        ? { ok: false, error: blocked }
        : await ACTIONS[input.name].run(service, viewerId, input.context ?? {});
    } catch (e) {
      result = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    changed = !!(result && typeof result === "object" && (result as { ok?: unknown }).ok);
    userLine = `[user tapped "${input.name}" ${clip(input.context, 500)}; the server executed it. Result: ${clip(result, 3000)}]`;
  } else if (input.type === "action") {
    userLine = `[user tapped "${input.name}" with context ${clip(input.context, 800)}]`;
  } else {
    userLine = input.text.slice(0, 1000);
  }

  // 거의 모든 답에 쓰는 지갑과 시연 상태는 미리 읽어 넣는다(도구 왕복 한 번을 줄인다). 거래 뒤라 이 값이 최신이다
  const [wallet, demo] = await Promise.all([
    service.getWallet(viewerId).catch(() => null),
    service.getDemoState(viewerId).catch(() => null),
  ]);
  const facts = {
    wallet: wallet && { usdc: wallet.usdc, krw: wallet.krw, rate: wallet.rate },
    demo: demo && { step: demo.step, title: demo.title, hint: demo.hint },
  };

  const messages: OaMessage[] = [
    { role: "system", content: systemPrompt(locale) },
    ...opts.history.slice(-8).map((h) => ({ role: h.role, content: h.content.slice(0, 1500) }) as OaMessage),
    {
      role: "user",
      content: `${userLine}\n\n[current facts, already fetched — no need to call get_wallet/get_demo_state: ${clip(facts, 1200)}]\n[answer in ${LANG_NAME[locale]} only]`,
    },
  ];

  const meta = {
    turnId: randomUUID(),
    locale,
    input:
      input.type === "text"
        ? { type: "text", text: input.text.slice(0, 300) }
        : { type: "action", name: input.name },
  };
  for (let round = 0; round < 7; round++) {
    const msg = await chat(messages, { ...meta, round });
    const calls = msg.tool_calls ?? [];
    messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: calls.length ? calls : undefined });
    if (!calls.length) {
      messages.push({ role: "user", content: "Call render_ui now." });
      continue;
    }
    let rendered: AiReply | null = null;
    for (const call of calls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        messages.push({ role: "tool", tool_call_id: call.id, content: "invalid JSON arguments" });
        continue;
      }
      if (call.function.name === "render_ui") {
        const built = buildSurface(surfaceId, args.components, args.data);
        if (!built.ok) {
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: `A2UI invalid, fix and call render_ui again:\n- ${built.problems.slice(0, 10).join("\n- ")}`,
          });
          continue;
        }
        const text = typeof args.text === "string" ? args.text : "";
        messages.push({ role: "tool", tool_call_id: call.id, content: "rendered" });
        rendered = {
          text,
          a2ui: built.messages,
          surfaceId,
          memo: `${text}\n[screen ${surfaceId}: ${summarize(args.components)}]`,
          changed,
        };
        continue;
      }
      const tool = TOOLS[call.function.name];
      let out: unknown;
      try {
        out = tool ? await tool.run(service, viewerId, args) : { error: "unknown tool" };
      } catch (e) {
        out = { error: e instanceof Error ? e.message : String(e) };
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: clip(out) });
    }
    if (rendered) return rendered;
  }
  throw new AiError("no-render");
}

/** 다음 대화에 넘길 화면 요약: 보인 글과 버튼 동작만 */
function summarize(components: unknown): string {
  if (!Array.isArray(components)) return "";
  const parts: string[] = [];
  for (const c of components as Record<string, unknown>[]) {
    if (c?.component === "Text" && typeof c.text === "string") parts.push(c.text.slice(0, 80));
    if (c?.component === "Button") {
      const ev = (c.action as { event?: { name?: string; context?: unknown } })?.event;
      if (ev?.name) parts.push(`<button ${ev.name} ${JSON.stringify(ev.context ?? {})}>`);
    }
  }
  return parts.join(" | ").slice(0, 1200);
}

// ─── 첫 화면(메뉴): 모델 없이 서버가 바로 그린다 ───────────────

const MENU: { name: string; ko: string }[] = [
  { name: "menu_exchange", ko: "환전" },
  { name: "menu_pay", ko: "결제" },
  { name: "menu_places", ko: "맛집" },
  { name: "menu_ito", ko: "ITO 청약" },
  { name: "menu_market", ko: "마켓" },
  { name: "menu_assets", ko: "내 자산" },
];

async function homeScreen(
  service: BusanPickService,
  viewerId: string,
  locale: Locale,
  surfaceId: string,
): Promise<AiReply> {
  const { t } = translator(locale);
  const [wallet, demo] = await Promise.all([service.getWallet(viewerId), service.getDemoState(viewerId)]);
  const usdc = wallet.usdc.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const krw = Math.round(wallet.krw).toLocaleString("en-US");
  const components: Record<string, unknown>[] = [
    { id: "root", component: "Column", children: ["walletCard", "menu", "demoCard"] },
    { id: "walletCard", component: "Card", child: "walletCol" },
    { id: "walletCol", component: "Column", children: ["walletTitle", "usdcRow", "krwRow"] },
    { id: "walletTitle", component: "Text", text: `**${t("내 지갑")}**` },
    { id: "usdcRow", component: "Row", justify: "spaceBetween", children: ["usdcL", "usdcV"] },
    { id: "usdcL", component: "Text", text: "USDC" },
    { id: "usdcV", component: "Text", text: `${usdc} USDC` },
    { id: "krwRow", component: "Row", justify: "spaceBetween", children: ["krwL", "krwV"] },
    { id: "krwL", component: "Text", text: "KRW" },
    { id: "krwV", component: "Text", text: `${krw} KRW` },
    { id: "menu", component: "Column", children: ["m0", "m1", "m2"] },
  ];
  for (let r = 0; r < 3; r++) {
    const ids = [MENU[r * 2], MENU[r * 2 + 1]].map((m) => {
      components.push(
        { id: `b_${m.name}`, component: "Button", variant: "default", weight: 1, child: `t_${m.name}`, action: { event: { name: m.name } } },
        { id: `t_${m.name}`, component: "Text", text: t(m.ko) },
      );
      return `b_${m.name}`;
    });
    components.push({ id: `m${r}`, component: "Row", children: ids });
  }
  components.push(
    { id: "demoCard", component: "Card", child: "demoCol" },
    { id: "demoCol", component: "Column", children: ["demoTitle", "demoHint"] },
    { id: "demoTitle", component: "Text", text: `**${t("지금 시연 단계")}: ${t(demo.title)}**` },
    { id: "demoHint", component: "Text", variant: "caption", text: t(demo.hint) },
  );
  if (wallet.usdc < 1 && wallet.krw < 1) {
    components.push(
      { id: "topupBtn", component: "Button", variant: "primary", child: "topupT", action: { event: { name: "topup", context: {} } } },
      { id: "topupT", component: "Text", text: t("시연용 충전 500 USDC") },
    );
    (components[0].children as string[]).splice(1, 0, "topupBtn");
  }
  const built = buildSurface(surfaceId, components, {});
  const text = t("무엇을 해 볼까요? 버튼을 누르거나 말로 물어보세요.");
  return {
    text,
    a2ui: built.ok ? built.messages : [],
    surfaceId: built.ok ? surfaceId : null,
    memo: `${text}\n[screen ${surfaceId}: home menu ${summarize(components)}]`,
    changed: false,
  };
}
