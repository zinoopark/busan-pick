// AI 모드의 서버 쪽. 화면(routes/_app.ai.tsx)이 fetch로 부른다.
//  POST { history, input } → AiReply(말풍선 + A2UI 메시지). 실패하면 { error }.
import { AiError, runAi, type AiInput, type ChatTurn } from "~/.server/ai/agent";
import { checkLimit } from "~/.server/limits";
import { getService } from "~/.server/service";
import { readViewerId } from "~/.server/viewer";
import { translator } from "~/lib/i18n";
import { localeFromRequest } from "~/lib/i18n/server";

import type { Route } from "./+types/api.ai";

const noStore = { "Cache-Control": "no-store" };

export async function action({ request }: Route.ActionArgs) {
  const { t } = translator(localeFromRequest(request));
  const fail = (ko: string, status: number) => Response.json({ error: t(ko) }, { status, headers: noStore });

  const viewerId = await readViewerId(request);
  const service = await getService();
  const viewer = viewerId ? await service.getViewer(viewerId) : null;
  if (!viewer || !viewer.verified) return fail("다시 로그인해 주세요.", 401);

  const body = (await request.json().catch(() => null)) as { history?: unknown; input?: unknown } | null;
  const input = parseInput(body?.input);
  if (!input) return fail("알 수 없는 요청이에요.", 400);
  const history = parseHistory(body?.history);

  const limit = await checkLimit(request, "ai", viewer.id);
  if (!limit.ok) return Response.json({ error: t(limit.error) }, { status: 429, headers: noStore });

  try {
    const reply = await runAi({
      service,
      viewerId: viewer.id,
      locale: localeFromRequest(request),
      history,
      input,
      surfaceId: `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      // 시연용 충전은 화면의 버튼과 같은 한도·SOL 하한
      guard: async (name) => {
        if (name !== "topup") return null;
        const r = await checkLimit(request, "topup", viewer.id);
        return r.ok ? null : r.error;
      },
    });
    return Response.json(reply, { headers: noStore });
  } catch (error) {
    if (error instanceof AiError && error.code === "no-key") {
      return fail("AI 모드를 쓰려면 서버에 OpenAI API 키가 있어야 해요.", 503);
    }
    console.error("[ai]", error);
    return fail("AI가 답하지 못했어요. 잠시 뒤 다시 해 주세요.", 502);
  }
}

function parseInput(v: unknown): AiInput | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.type === "text" && typeof o.text === "string" && o.text.trim()) return { type: "text", text: o.text.trim() };
  if (o.type === "action" && typeof o.name === "string" && o.name) {
    const context = o.context && typeof o.context === "object" ? (o.context as Record<string, unknown>) : {};
    return { type: "action", name: o.name.slice(0, 60), context, surfaceId: typeof o.surfaceId === "string" ? o.surfaceId : undefined };
  }
  return null;
}

function parseHistory(v: unknown): ChatTurn[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(
      (h): h is ChatTurn =>
        !!h && typeof h === "object" && (h.role === "user" || h.role === "assistant") && typeof h.content === "string",
    )
    .slice(-12);
}
