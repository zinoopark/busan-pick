// 시연 조작(S21)의 서버 쪽. 화면(components/demo.tsx)이 fetch로 부른다.
//  GET  → 지금 시연 상태(DemoState). 단계가 도는 동안 running에 진행 상황.
//  POST intent=advance → [다음 단계로]. 끝난 DemoState, 실패하면 { error }.
//  POST intent=reset   → [처음으로]. 새 회차의 DemoState.
import { checkLimit } from "~/.server/limits";
import { readViewerId } from "~/.server/viewer";
import { getService } from "~/.server/service";

import type { Route } from "./+types/api.demo";

const noStore = { "Cache-Control": "no-store" };

/** 로그인 전이면 리다이렉트 대신 JSON 오류(fetch로 부르므로) */
async function viewerOrError(request: Request) {
  const viewerId = await readViewerId(request);
  const service = await getService();
  const viewer = viewerId ? await service.getViewer(viewerId) : null;
  if (!viewer || !viewer.verified) return { error: Response.json({ error: "다시 로그인해 주세요." }, { status: 401 }) };
  return { viewer, service };
}

export async function loader({ request }: Route.LoaderArgs) {
  const v = await viewerOrError(request);
  if ("error" in v) return v.error;
  return Response.json(await v.service.getDemoState(v.viewer.id), { headers: noStore });
}

export async function action({ request }: Route.ActionArgs) {
  const v = await viewerOrError(request);
  if ("error" in v) return v.error;
  const intent = (await request.formData()).get("intent");
  if (intent === "reset" || intent === "advance") {
    const limit = await checkLimit(request, intent, v.viewer.id);
    if (!limit.ok) return Response.json({ error: limit.error }, { status: 429, headers: noStore });
  }
  try {
    if (intent === "reset") {
      await v.service.resetDemo(v.viewer.id);
      return Response.json(await v.service.getDemoState(v.viewer.id), { headers: noStore });
    }
    if (intent === "advance") {
      return Response.json(await v.service.advanceDemo(v.viewer.id), { headers: noStore });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `처리하지 못했어요. (${message})` }, { status: 500 });
  }
  return Response.json({ error: "알 수 없는 요청이에요." }, { status: 400 });
}
