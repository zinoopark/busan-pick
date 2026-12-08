// AI 모드 쿠키(bp_mode=ai). 켜면 가입 뒤 화면이 /ai(대화 + A2UI)로 모인다.
export const MODE_COOKIE = "bp_mode";

export function aiModeFromRequest(request: Request): boolean {
  const cookie = request.headers.get("Cookie") ?? "";
  return new RegExp(`(?:^|;\\s*)${MODE_COOKIE}=ai(?:;|$)`).test(cookie);
}
