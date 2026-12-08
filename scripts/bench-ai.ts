// AI 모드 모델 비교: 같은 요청을 모델마다 보내 A2UI가 한 번에 맞는지, 토큰, 시간을 잰다(OpenAI 비용 조금, SOL 안 씀).
//   AI_BENCH=1 node --env-file=.env.local --import tsx scripts/bench-ai.ts gpt-4.1-mini gpt-5.4-mini
import { runAi, usage, type ChatTurn } from "../app/.server/ai/agent";
import { flushApiLog } from "../app/.server/api-log";
import { getService } from "../app/.server/service";

const models = process.argv.slice(2);
const service = await getService();
const viewer = await service.createViewer();
await service.verify(viewer.id);

const cases: { name: string; locale: "ko" | "en" | "ja" | "zh-TW"; input: Parameters<typeof runAi>[0]["input"] }[] = [
  { name: "home(en)", locale: "en", input: { type: "action", name: "home", context: {} } },
  { name: "menu_market(en)", locale: "en", input: { type: "action", name: "menu_market", context: {} } },
  { name: "exchange(ja)", locale: "ja", input: { type: "text", text: "100 USDCをウォンに両替したい" } },
  { name: "market(zh)", locale: "zh-TW", input: { type: "text", text: "市場上有哪些店家代幣？我想買本錢豬肉湯飯 5 枚" } },
  { name: "places(ko)", locale: "ko", input: { type: "text", text: "좋아요 많은 맛집 보여 줘" } },
];

for (const model of models) {
  process.env.OPENAI_MODEL = model;
  for (const c of cases) {
    usage.length = 0;
    const t0 = Date.now();
    try {
      const r = await runAi({ service, viewerId: viewer.id, locale: c.locale, history: [] as ChatTurn[], input: c.input, surfaceId: "bench" });
      const p = usage.reduce((a, u) => a + u.prompt_tokens, 0);
      const o = usage.reduce((a, u) => a + u.completion_tokens, 0);
      const comps = (r.a2ui[0] as { createSurface: { components: unknown[] } } | undefined)?.createSurface.components.length ?? 0;
      console.log(`${model}\t${c.name}\t${((Date.now() - t0) / 1000).toFixed(1)}s\tcalls ${usage.length}\tin ${p}\tout ${o}\tcomponents ${comps}\t${r.text.slice(0, 60)}`);
    } catch (e) {
      console.log(`${model}\t${c.name}\tFAIL ${e instanceof Error ? e.message : e}`);
    }
  }
}
await flushApiLog();
process.exit(0);
