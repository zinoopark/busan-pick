// 관리 화면의 기간 고르기(서버 조회와 화면이 같이 쓴다)
export type Period = { hours: number; label: string };
export const PERIODS: Record<string, Period> = {
  "1": { hours: 1, label: "1시간" },
  "24": { hours: 24, label: "24시간" },
  "168": { hours: 168, label: "7일" },
  all: { hours: 24 * 365 * 5, label: "전체" },
};
