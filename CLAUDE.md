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
- `pnpm seed <base|places|shared>` — devnet과 DB에 미리 놓아 둘 것(다시 돌려도 있는 것은 건너뜀)
- `pnpm seed reset-prices` — 공유 가게·바스켓 값을 처음 값으로(데모데이 전)
- `pnpm health` — 상태 점검: SOL·RPC·DB·멈춘 단계·카카오·프로덕션·공유 가게 값·Vercel 오류(최근 1시간)
- `pnpm test`(SOL 안 씀) / `pnpm test:sol`(SOL 씀, 약 0.3) / `pnpm test:all` — docs/TESTING.md
- `pnpm e2e` — 시나리오 11단계를 진짜 서비스로 끝까지(20개, 약 13,000 KRW, 배당 2,000 확인)
- `pnpm prd-cases` — PRD 1.4의 시나리오 밖 세 경우를 devnet에서 → `docs/DEVNET_PRD_1_4.md`
- `bash scripts/deploy.sh` — Vercel 프로덕션 배포(busanpick.vercel.app). 깃 메타데이터 없이 올린다: 커밋 작성자 이메일을 Vercel이 팀원으로 못 알아보면 빌드가 거절되기 때문.

## 운영 메모
- 로컬 서버 코드는 `.env.local`을 `node --env-file`로 읽는다. `BUSANPICK_SERVICE=real`이면 진짜 서비스, 없으면 가짜.
- ops 지갑(배포·어드민·수수료): `D1abZzsPvFzPD9P41FRW6EJsxpHu26aFBfr2cggGaZX2`. 회차 하나에 0.1 SOL 안쪽.
- 프로그램 `G7nRYF6PRog5pxZkNc8PtoKCMN9aWmFC1n3uPqqfSMNg`(devnet). 업그레이드는 `anchor/`에서 `anchor program deploy --no-idl`, IDL 갱신은 program-metadata 0.11.0.
- 남용 막기(app/.server/limits.ts): 가입·[처음으로]·[다음 단계로]·시연용 충전을 IP 해시·참가자·전체 기준으로 시간 창 안에서 센다. ops 지갑이 1 SOL 아래면 거래가 드는 동작을 막는다. 테스트는 SESSION_SECRET에서 만든 토큰 헤더로 횟수 제한만 건너뛴다.
- 데모 영상 촬영 순서: docs/DEMO_SCRIPT.md
- Vercel 런타임이 ESM 전용 `uuid@14`를 require하지 못해 `pnpm.overrides`로 `rpc-websockets>uuid`를 11.1.1로 고정했다.
