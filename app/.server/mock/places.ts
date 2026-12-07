// 가짜 장소 검색 결과(카카오 로컬 API 흉내). 시연 가게는 docs/DECISIONS.md "시연 가게"의 이름과 주소를 쓴다.
// 장소 ID는 가짜다. 진짜 서비스는 카카오 장소 ID를 쓴다.

export type CatalogPlace = {
  id: string;
  name: string;
  category: string;
  address: string;
  lat: number;
  lng: number;
  /** 앱의 좋아요 수(시작 값). 0이면 아직 앱에 등록되지 않은 가게 */
  likes: number;
};

export const PLACES: CatalogPlace[] = [
  // 시연 가게
  { id: "17733090", name: "이재모피자 본점", category: "피자", address: "부산 중구 광복중앙로 31", lat: 35.10003, lng: 129.03134, likes: 820 },
  { id: "10332413", name: "본전돼지국밥", category: "돼지국밥", address: "부산 동구 중앙대로214번길 3-8", lat: 35.11551, lng: 129.04122, likes: 3_412 },
  { id: "11043209", name: "초량밀면", category: "밀면", address: "부산 동구 중앙대로 225", lat: 35.11689, lng: 129.04004, likes: 2_980 },
  { id: "26338954", name: "해운대31cm해물칼국수 본점", category: "칼국수", address: "부산 해운대구 좌동로91번길 10", lat: 35.17165, lng: 129.17672, likes: 2_105 },
  { id: "8098424", name: "남포삼계탕 남포동점", category: "삼계탕", address: "부산 중구 남포길 16", lat: 35.09757, lng: 129.02954, likes: 640 },
  { id: "1497582398", name: "승기씨앗호떡", category: "호떡", address: "부산 중구 남포동3가 16", lat: 35.09851, lng: 129.02802, likes: 388 },
  { id: "1838306257", name: "아저씨 씨앗호떡", category: "호떡", address: "부산 중구 비프광장로 36", lat: 35.09878, lng: 129.02751, likes: 296 },
  { id: "27411125", name: "남포동 원조 찹쌀호떡 본점", category: "호떡", address: "부산 중구 비프광장로 36", lat: 35.09881, lng: 129.02763, likes: 214 },
  // 그 밖의 부산 음식점(검색용)
  { id: "13492741", name: "개미집 남포본점", category: "낙곱새", address: "부산 중구 남포길 26", lat: 35.09771, lng: 129.03021, likes: 152 },
  { id: "8423717", name: "할매가야밀면", category: "밀면", address: "부산 중구 광복로 56-14", lat: 35.09912, lng: 129.03098, likes: 131 },
  { id: "11585320", name: "신발원", category: "만두", address: "부산 동구 대영로243번길 62", lat: 35.11493, lng: 129.03955, likes: 97 },
  { id: "16251933", name: "쌍둥이돼지국밥", category: "돼지국밥", address: "부산 남구 유엔평화로 35-1", lat: 35.13567, lng: 129.09118, likes: 88 },
  { id: "1903487311", name: "수변최고돼지국밥 민락본점", category: "돼지국밥", address: "부산 수영구 광안해변로 370", lat: 35.15462, lng: 129.13001, likes: 63 },
  { id: "8116532", name: "18번완당집", category: "완당", address: "부산 중구 구덕로 34-1", lat: 35.09829, lng: 129.02897, likes: 41 },
  { id: "10869417", name: "금수복국 해운대본점", category: "복국", address: "부산 해운대구 중동1로 43-6", lat: 35.16221, lng: 129.16385, likes: 0 },
  { id: "7994213", name: "해운대암소갈비집", category: "갈비", address: "부산 해운대구 중동2로10번길 32-10", lat: 35.16301, lng: 129.16597, likes: 0 },
  { id: "25001876", name: "해목 해운대점", category: "장어덮밥", address: "부산 해운대구 구남로24번길 8", lat: 35.16102, lng: 129.16302, likes: 0 },
  { id: "8505291", name: "원조할매낙지", category: "낙지볶음", address: "부산 동구 범일로 102", lat: 35.13996, lng: 129.05911, likes: 0 },
  { id: "10411234", name: "이가네떡볶이", category: "떡볶이", address: "부산 중구 부평1길 48", lat: 35.10107, lng: 129.02703, likes: 0 },
  { id: "9876123", name: "송정3대국밥", category: "돼지국밥", address: "부산 부산진구 서면로68번길 29", lat: 35.15701, lng: 129.05912, likes: 0 },
];

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** 이름·분류·주소에 검색어가 들어 있는 가게. 부산 음식점만 있다. */
export function searchCatalog(query: string): CatalogPlace[] {
  const q = norm(query);
  if (!q) return [];
  const hits = PLACES.filter(
    (p) => norm(p.name).includes(q) || norm(p.category).includes(q) || norm(p.address).includes(q),
  );
  // 이름에 걸린 것을 먼저
  hits.sort((a, b) => Number(norm(b.name).includes(q)) - Number(norm(a.name).includes(q)));
  return hits.slice(0, 15);
}

export function findPlace(id: string): CatalogPlace | undefined {
  return PLACES.find((p) => p.id === id);
}
