// 가게 화면(S10)의 지도 이미지. 카카오 정적 지도(REST)를 서버가 받아 넘긴다.
// 키는 헤더로만 보내고, CDN이 가게마다 캐시해서 하루 무료 한도(1,000건)에 닿지 않게 한다.
import { eq } from "drizzle-orm";

import { trackedFetch } from "~/.server/api-log";

import type { Route } from "./+types/api.map.$placeId";

export async function loader({ params }: Route.LoaderArgs) {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) return new Response("no map key", { status: 404 });

  const { getDb, schema } = await import("~/.server/real/db");
  const [place] = await getDb()
    .select({ lat: schema.places.lat, lng: schema.places.lng })
    .from(schema.places)
    .where(eq(schema.places.id, params.placeId));
  if (!place) return new Response("unknown place", { status: 404 });

  const url = new URL("https://dapi.kakao.com/v2/maps/staticmap");
  url.searchParams.set("center", `${place.lng},${place.lat}`);
  url.searchParams.set("size", "640x320");
  url.searchParams.set("scale", "2");
  url.searchParams.set("lv", "3");
  url.searchParams.set("format", "png");
  url.searchParams.set("markers", `location:${place.lng},${place.lat}`);

  const res = await trackedFetch(url, { headers: { Authorization: `KakaoAK ${key}` } }, {
    provider: "kakao",
    op: "maps.static",
    units: 1,
    detail: { placeId: params.placeId },
  });
  if (!res.ok) {
    console.error("[map]", res.status, await res.text());
    return new Response("map error", { status: 502 });
  }
  return new Response(res.body, {
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "image/png",
      "Cache-Control": "public, max-age=86400, s-maxage=2592000, stale-while-revalidate=86400",
    },
  });
}
