// 흉내 로그인의 참가자 쿠키. 브라우저마다 다른 참가자가 된다(docs/DECISIONS.md "계정, 지갑, 회차").
import { createCookie, redirect } from "react-router";

import { getService } from "./service";

const viewerCookie = createCookie("bp_viewer", {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
  secrets: [process.env.SESSION_SECRET ?? "busanpick-dev-secret"],
});

export async function readViewerId(request: Request): Promise<string | null> {
  const value = await viewerCookie.parse(request.headers.get("Cookie"));
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function serializeViewerId(viewerId: string): Promise<string> {
  return viewerCookie.serialize(viewerId);
}

/** 로그인과 본인확인을 마친 참가자. 아니면 시작 화면이나 본인확인으로 보낸다. */
export async function requireViewer(request: Request) {
  const viewerId = await readViewerId(request);
  if (!viewerId) throw redirect("/");
  const service = await getService();
  const viewer = await service.getViewer(viewerId);
  if (!viewer) throw redirect("/");
  if (!viewer.verified) throw redirect("/verify");
  return { viewer, service };
}
