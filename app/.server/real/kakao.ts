// 카카오 로컬 키워드 검색. 부산 사각형 + 주소 "부산" 접두로 거른다(docs/DECISIONS.md "데이터").
// 카카오에는 장소 ID로 한 곳을 읽는 API가 없어서, 검색 결과를 places 표에 넣어 두고 가게 화면은 거기서 읽는다.

import { trackedFetch } from "../api-log";

const BUSAN_RECT = "128.75,34.95,129.32,35.40";

export type KakaoPlace = {
  id: string;
  name: string;
  category: string; // 마지막 분류. 예: "피자"
  categoryPath: string;
  address: string;
  roadAddress: string | null;
  phone: string | null;
  lat: number;
  lng: number;
  placeUrl: string;
};

type KakaoDoc = {
  id: string;
  place_name: string;
  category_name: string;
  category_group_code: string;
  phone: string;
  address_name: string;
  road_address_name: string;
  x: string;
  y: string;
  place_url: string;
};

function apiKey() {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) throw new Error("KAKAO_REST_API_KEY가 없습니다");
  return key;
}

function toPlace(d: KakaoDoc): KakaoPlace {
  const parts = d.category_name.split(">").map((s) => s.trim());
  return {
    id: d.id,
    name: d.place_name,
    category: parts[parts.length - 1] ?? "",
    categoryPath: d.category_name,
    address: d.address_name,
    roadAddress: d.road_address_name || null,
    phone: d.phone || null,
    lat: Number(d.y),
    lng: Number(d.x),
    placeUrl: d.place_url,
  };
}

const isEatery = (d: KakaoDoc) =>
  d.category_group_code === "FD6" ||
  d.category_group_code === "CE7" ||
  d.category_name.startsWith("음식점");

/** 부산의 음식점을 키워드로 찾는다(최대 45건). 노점(간식)도 잡히게 분류 코드 없이 찾고 걸러 낸다. */
export async function searchBusanEateries(query: string, maxPages = 2): Promise<KakaoPlace[]> {
  const q = query.trim();
  if (!q) return [];
  const out: KakaoPlace[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
    url.searchParams.set("query", q);
    url.searchParams.set("rect", BUSAN_RECT);
    url.searchParams.set("page", String(page));
    url.searchParams.set("size", "15");
    const res = await trackedFetch(url, { headers: { Authorization: `KakaoAK ${apiKey()}` } }, {
      provider: "kakao",
      op: "local.keyword",
      units: 1,
      detail: { query: q, page },
    });
    if (!res.ok) throw new Error(`카카오 검색 실패 ${res.status}: ${await res.text()}`);
    const body = (await res.json()) as { documents: KakaoDoc[]; meta: { is_end: boolean } };
    for (const d of body.documents) {
      if (isEatery(d) && d.address_name.startsWith("부산")) out.push(toPlace(d));
    }
    if (body.meta.is_end) break;
  }
  return out;
}

export function kakaoPlaceUrl(placeId: string) {
  return `https://place.map.kakao.com/${placeId}`;
}

/**
 * 가게 사진 하나: 카카오(다음) 이미지 검색의 첫 결과 썸네일(130×130, 카카오 CDN).
 * 없으면 "". 실패하면 null(다음에 다시 찾는다).
 */
export async function findPlaceImage(name: string, category: string, timeoutMs = 2500): Promise<string | null> {
  const url = new URL("https://dapi.kakao.com/v2/search/image");
  // 분류를 붙이면 가게 앞 거리·전단지보다 음식 사진이 먼저 나온다
  url.searchParams.set("query", name.includes(category) ? name : `${name} ${category}`.trim());
  url.searchParams.set("size", "3");
  try {
    const res = await trackedFetch(
      url,
      { headers: { Authorization: `KakaoAK ${apiKey()}` }, signal: AbortSignal.timeout(timeoutMs) },
      { provider: "kakao", op: "image.search", units: 1, detail: { query: url.searchParams.get("query") } },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { documents: { thumbnail_url: string }[] };
    const hit = body.documents.find((d) => d.thumbnail_url?.startsWith("https://"));
    return hit?.thumbnail_url ?? "";
  } catch {
    return null;
  }
}
