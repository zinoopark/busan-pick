// 서버에서 요청의 언어를 읽는다(쿠키 bp_lang). 없으면 브라우저 언어(Accept-Language)를 본다.
import { isLocale, LANG_COOKIE, type Locale } from "./core";

export function localeFromRequest(request: Request): Locale {
  const cookie = request.headers.get("Cookie") ?? "";
  const m = new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([^;]+)`).exec(cookie);
  if (m && isLocale(decodeURIComponent(m[1]))) return decodeURIComponent(m[1]) as Locale;
  const al = (request.headers.get("Accept-Language") ?? "").toLowerCase();
  for (const part of al.split(",")) {
    const tag = part.split(";")[0].trim();
    if (tag.startsWith("ko")) return "ko";
    if (tag.startsWith("ja")) return "ja";
    if (tag.startsWith("zh")) return "zh-TW";
    if (tag.startsWith("en")) return "en";
  }
  return "ko";
}
