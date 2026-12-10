// 방문 기록: 요청마다 page_views 표에 한 줄(root.tsx 미들웨어가 부른다). 보기: /admin
// 기록이 실패해도 응답은 막지 않는다. IP는 해시로만 둔다.
import { waitUntil } from "@vercel/functions";

import { clientIp, ipHash } from "./limits";

export type VisitKind = "page" | "nav" | "action" | "api";

/** 남기지 않는 요청: 상태 점검, 관리 화면, 지도 그림, 브라우저가 알아서 부르는 것 */
const SKIP = [/^\/api\/health/, /^\/admin/, /^\/api\/map\//, /^\/(favicon|apple-touch-icon|robots|og\.png|assets\/)/, /^\/\.well-known\//];

export function visitKind(method: string, path: string, isData: boolean): VisitKind {
  if (path.startsWith("/api/")) return "api";
  if (method !== "GET" && method !== "HEAD") return "action";
  return isData ? "nav" : "page";
}

export function parseUa(ua: string): { device: string; browser: string; os: string } {
  const bot = /bot|crawl|spider|slurp|facebookexternalhit|kakaotalk-scrap|preview|headless|playwright|curl|wget|python|node-fetch/i.test(ua);
  const mobile = /Mobi|Android|iPhone|iPad|iPod/i.test(ua);
  const os = /iPhone|iPad|iPod/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "기타";
  const browser = /KAKAOTALK/i.test(ua)
    ? "카카오톡"
    : /NAVER/i.test(ua)
      ? "네이버"
      : /Edg\//.test(ua)
        ? "Edge"
        : /SamsungBrowser/.test(ua)
          ? "삼성 인터넷"
          : /CriOS|Chrome\//.test(ua)
            ? "Chrome"
            : /FxiOS|Firefox\//.test(ua)
              ? "Firefox"
              : /Safari\//.test(ua)
                ? "Safari"
                : "기타";
  return { device: bot ? "bot" : mobile ? "mobile" : "desktop", browser, os };
}

function header(request: Request, name: string): string | null {
  const v = request.headers.get(name);
  if (!v) return null;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/** 요청 하나를 남긴다. status·ms는 응답이 나온 뒤에 */
export function logVisit(request: Request, viewerId: string | null, status: number | null, ms: number) {
  if (process.env.BUSANPICK_VISIT_LOG === "off") return;
  const url = new URL(request.url);
  // React Router는 화면 이동의 데이터 요청(/x.data)에서 .data를 떼고 넘긴다. 주소를 쳐서 연 화면만 브라우저가 document로 표시한다
  const dest = request.headers.get("sec-fetch-dest");
  const accept = request.headers.get("accept") ?? "";
  const isData = url.pathname.endsWith(".data") || (dest ? dest !== "document" : !accept.includes("text/html"));
  let path = url.pathname.replace(/\.data$/, "");
  if (path === "/_root") path = "/";
  if (SKIP.some((r) => r.test(path))) return;
  url.searchParams.delete("_routes");
  url.searchParams.delete("index");
  const query = url.searchParams.toString();
  const ua = request.headers.get("user-agent") ?? "";
  const { device, browser, os } = parseUa(ua);
  const referrer = request.headers.get("referer");
  const row = {
    viewerId,
    kind: visitKind(request.method, path, isData),
    method: request.method,
    path,
    query: query || null,
    status,
    ms: Math.round(ms),
    ipHash: ipHash(clientIp(request)),
    country: header(request, "x-vercel-ip-country"),
    city: header(request, "x-vercel-ip-city"),
    device,
    browser,
    os,
    lang: request.headers.get("accept-language")?.split(",")[0]?.trim() ?? null,
    // 앱 안의 주소는 path로 충분하다: 바깥에서 들어온 곳만 남긴다
    referrer: referrer && !referrer.startsWith(url.origin) ? referrer.slice(0, 300) : null,
    ua: ua.slice(0, 300) || null,
    requestId: request.headers.get("x-vercel-id"),
  };
  const p = (async () => {
    const { getDb, schema } = await import("./real/db");
    await getDb().insert(schema.pageViews).values(row);
  })().catch((e) => console.error("[visit-log]", e instanceof Error ? e.message : e));
  try {
    waitUntil(p);
  } catch {
    // Vercel 밖
  }
}
