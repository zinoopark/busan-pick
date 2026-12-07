# busan-pick (부산픽)

부산 블록체인 해커톤 2026 TRACK 01 제출용 프로토타입. 코드 멈춤 2026-12-09 12:00 KST.

- 무엇을 만드는지: 기획 저장소의 `PRD_프로토타입.md`, `와이어프레임.html` (로컬: `../planning/`). 읽기만 한다.
- 어떻게 만드는지: `docs/DECISIONS.md`. 스택이나 범위를 바꾸기 전에 읽는다.

## 구조
- `app/` — React Router 7.18 프레임워크 모드(Vite, SSR). 파일 기반 라우팅(`app/routes/`, flatRoutes).
  - `app/components/ui/` — shadcn(Radix, Maia). 손대지 않고 감싸서 쓴다.
  - `app/components/` — 부산픽 부품(디자인 시스템). `/design` 페이지에 모두 보인다.
  - `app/.server/` — 서버 전용 코드(DB, 솔라나, 카카오, 지갑 키). 클라이언트에서 import 금지.
- `anchor/` — Anchor 1.2.2 프로그램 `busan_pick`(ITO 에스크로, STO, AMM, 배당). IDL 사본은 `anchor/idl/`.
- `docs/` — 결정 기록.

## 규칙
- 화면 글은 한국어. 모든 화면 맨 위에 "해커톤 시연용 가상 시나리오입니다" 띠.
- 색과 간격은 `app/app.css`의 토큰만 쓴다(`bg-brand`, `text-up`, `text-down`, `bg-surface` …). 금액과 수량에는 `num` 유틸리티.
- 비밀값(지갑 키, API 키, DB 주소)은 `.env.local`과 Vercel 환경 변수에만. 깃에 넣지 않는다.
- 커밋은 `main`에 바로. 커밋 메시지는 한국어 가능.

## 명령
- `pnpm dev` / `pnpm typecheck` / `pnpm build`
