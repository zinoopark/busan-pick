// 카카오 검색으로 들어온 가게 이름·분류를 영어·일본어·번체 중국어로 옮긴다(한 번 옮겨 places.name_i18n에 둔다).
// 사전(app/lib/i18n/dict)에 있는 시연 가게는 사전이 맡으므로 옮기지 않는다.
import { logApi } from "../api-log";
import type { PlaceNameI18n } from "../real/db/schema";
import { aiModel } from "./model";

const LANGS = ["en", "ja", "zh-TW"] as const;

/** 가게 여럿을 한 번에. 실패하면 null(다음에 다시). */
export async function translatePlaceNames(
  rows: { id: string; name: string; category: string }[],
): Promise<Map<string, PlaceNameI18n> | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key || rows.length === 0) return null;
  const model = aiModel();
  const t0 = performance.now();
  const input = rows.map((r) => ({ id: r.id, name: r.name, category: r.category }));
  const base = { provider: "openai" as const, op: "translate.places", model, units: rows.length };
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        ...(/^(gpt-5|gpt-6|o\d)/.test(model) ? { reasoning_effort: process.env.OPENAI_REASONING || "none" } : {}),
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `Translate Korean restaurant names and food categories in Busan for a travel app.
- Names: keep the brand recognisable. Use the brand's official name in that language if it has one (e.g. 파리바게뜨 → "Paris Baguette" / "パリバゲット" / "巴黎貝甜"), otherwise romanize/transliterate the brand and translate generic words. Branch names: "서면점" → en "Seomyeon", ja "西面店", zh-TW "西面店". 본점 → en "(Main)", ja "本店", zh-TW "總店".
- Categories: short common words (e.g. 햄버거 → "Burgers" / "ハンバーガー" / "漢堡"). If the category is a brand name, translate it like a name.
- Answer JSON only: {"items":[{"id":"…","en":{"name":"…","category":"…"},"ja":{…},"zh-TW":{…}}]} with every id.`,
          },
          { role: "user", content: JSON.stringify(input) },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      logApi({ ...base, ok: false, status: res.status, ms: performance.now() - t0, detail: { error: body.slice(0, 300), ids: rows.map((r) => r.id) } });
      return null;
    }
    const json = (await res.json()) as {
      choices: { message: { content: string | null } }[];
      usage?: { prompt_tokens: number; completion_tokens: number; total_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
    };
    const u = json.usage;
    logApi({
      ...base,
      ok: true,
      status: res.status,
      ms: performance.now() - t0,
      inputTokens: u?.prompt_tokens ?? null,
      cachedTokens: u?.prompt_tokens_details?.cached_tokens ?? null,
      outputTokens: u?.completion_tokens ?? null,
      totalTokens: u?.total_tokens ?? null,
      detail: { names: rows.map((r) => r.name).slice(0, 50) },
    });
    const parsed = JSON.parse(json.choices[0].message.content ?? "{}") as {
      items?: ({ id?: string } & Record<string, { name?: string; category?: string } | string | undefined>)[];
    };
    const out = new Map<string, PlaceNameI18n>();
    for (const item of parsed.items ?? []) {
      if (typeof item.id !== "string") continue;
      const v: PlaceNameI18n = {};
      for (const l of LANGS) {
        const e = item[l];
        if (e && typeof e === "object" && typeof e.name === "string" && e.name.trim()) {
          v[l] = { name: e.name.trim().slice(0, 120), category: (e.category ?? "").trim().slice(0, 60) };
        }
      }
      if (Object.keys(v).length) out.set(item.id, v);
    }
    return out;
  } catch (e) {
    logApi({ ...base, ok: false, ms: performance.now() - t0, detail: { error: e instanceof Error ? e.message : String(e) } });
    return null;
  }
}
