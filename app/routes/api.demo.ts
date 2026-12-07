// 시연 조작(S21)의 서버 쪽. GET: 지금 시연 상태(도는 동안 진행 상황 포함). POST intent=advance|reset.
import { redirect } from "react-router";

import { requireViewer } from "~/.server/viewer";

import type { Route } from "./+types/api.demo";

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const state = await service.getDemoState(viewer.id);
  return Response.json(state, { headers: { "Cache-Control": "no-store" } });
}

export async function action({ request }: Route.ActionArgs) {
  const { viewer, service } = await requireViewer(request);
  const form = await request.formData();
  const intent = form.get("intent");

  if (intent === "reset") {
    await service.resetDemo(viewer.id);
    return redirect("/wallet");
  }

  if (intent === "advance") {
    try {
      const state = await service.advanceDemo(viewer.id);
      return Response.json(state);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return Response.json({ error: `다음 단계로 넘어가지 못했어요. (${message})` }, { status: 500 });
    }
  }

  return Response.json({ error: "알 수 없는 요청이에요." }, { status: 400 });
}
