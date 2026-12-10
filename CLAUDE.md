# busan-pick (부산픽)

부산 블록체인 해커톤 2026 TRACK 01 제출용 프로토타입. 코드 멈춤 2026-12-09 12:00 KST.

- 무엇을 만드는지: 기획 저장소의 `PRD_프로토타입.md`, `와이어프레임.html` (로컬: `../planning/`). 읽기만 한다.
- 어떻게 만드는지: `docs/DECISIONS.md`. 스택이나 범위를 바꾸기 전에 읽는다.

## 구조
- `app/` — React Router 7.18 프레임워크 모드(Vite, SSR). 파일 기반 라우팅(`app/routes/`, flatRoutes).
  - `app/components/ui/` — shadcn(Radix, Maia). 손대지 않고 감싸서 쓴다.
  - `app/components/` — 부산픽 부품(디자인 시스템). `/design` 페이지에 모두 보인다.
  - `app/.server/` — 서버 전용 코드(DB, 솔라나, 카카오, 지갑 키). 클라이언트에서 import 금지.
    - `real/chain/connection.ts` 거래 보내기(한 번 서명, 같은 바이트만 다시 보냄)·읽기 / `real/chain/units.ts` 명령 단위를 크기대로 묶어 보내기
    - `real/ito.ts` ITO 진행(공고~배당, 명령 단위를 돌려줌) / `real/demo.ts` [다음 단계로] 단계 실행기와 단계 1~4
    - `real/program.ts` 계약 셋의 명령·읽기(발행·명부·시장) / `real/chain/tokens.ts` 가게 토큰은 Token-2022(양도 제한 hook), KRW·USDC는 SPL Token
    - `real/plan.ts` 시연 계획(지갑 역할, 기대값, 화면 문구, 단계마다 이재모피자 보기) / `real/amm.ts` AMM 식 / `real/config.ts` 시연 숫자 원본
    - `real/onchain.ts` 화면 쪽 ITO·마켓·내 자산 / `real/service.ts` 화면이 부르는 서비스(`../service.ts`의 BusanPickService)
    - `api-log.ts` 바깥 API 사용 기록: OpenAI·카카오·솔라나를 부를 때마다 `api_calls` 표에 한 줄(참가자·주소는 root.tsx 미들웨어가 붙인다)
    - `ai/agent.ts` AI 모드: OpenAI 도구 호출 + A2UI 화면 검사 + 돈이 움직이는 버튼 실행(`routes/api.ai.ts`, 화면 `routes/_app.ai.tsx`)
  - `app/lib/i18n/` — 다국어(ko·en·ja·zh-TW). 한국어 원문이 열쇠: `const { t } = useT(); t("지갑")`. 사전은 `dict/`
- `anchor/` — Anchor 1.2.2 계약 셋(설계: `docs/CONTRACTS.md`). IDL 사본은 `anchor/idl/`.
  - `busan_ito` 발행: ITO 에스크로, 비례 배정, STO 발행, 상장. 관리 명령은 관리자 셋(ops·준법감시·비상용) 중 둘. 기한 환불(expire)
  - `busan_registry` 명부: KYC 투자자, 보유 계좌, Token-2022 transfer hook(KYC 투자자끼리만), 배당(누적 방식)
  - `busan_market` 시장: DB증권이 운영하는 허가형 상수곱 풀
- `docs/` — 결정 기록.

## 규칙
- 화면 글은 한국어로 쓰고 `t()`로 감싼 뒤 `app/lib/i18n/dict/`에 영어·일본어·번체 중국어를 넣는다(빠지면 `pnpm test:unit`이 실패한다). 모든 화면 맨 위에 "해커톤 시연용 가상 시나리오입니다" 띠(언어를 따른다).
- 색과 간격은 `app/app.css`의 토큰만 쓴다(`bg-brand`, `text-up`, `text-down`, `bg-surface` …). 금액과 수량에는 `num` 유틸리티.
- 비밀값(지갑 키, API 키, DB 주소)은 `.env.local`과 Vercel 환경 변수에만. 깃에 넣지 않는다.
- 커밋은 `main`에 바로. 커밋 메시지는 한국어 가능.

## 명령
- `pnpm dev` / `pnpm typecheck` / `pnpm build`
- `pnpm seed <base|places|shared>` — devnet과 DB에 미리 놓아 둘 것(다시 돌려도 있는 것은 건너뜀)
- `pnpm seed images` — 사진을 아직 안 찾은 맛집(`places.image_url`이 null)을 카카오 이미지 검색 썸네일로 채운다(새로 검색한 가게는 검색할 때 채운다)
- `pnpm i18n:check` — 번역 빠짐 점검: 코드의 t() 글, 사전의 세 언어, DB 맛집 이름·분류. DB에서 빠진 가게가 나오면 Claude가 옮겨 `app/lib/i18n/dict/places.ts`에 넣는다
- `pnpm seed names` — 사전에 없는 맛집의 임시 AI 번역(`places.name_i18n`)을 채운다(새로 검색한 가게는 검색할 때)
- `pnpm seed reset-prices` — 공유 가게·바스켓 값을 처음 값으로(데모데이 전)
- `pnpm seed cutover` — 계약 셋으로 넘어갈 때 한 번: 모든 회차의 시연 진행과 예전 계약 기록(청약·배정·거래·배당)을 지운다(지갑·잔액은 그대로)
- `pnpm usage [시간] [참가자 ID]` — 바깥 API 사용 보고(OpenAI 토큰, 카카오 호출, 솔라나 RPC·거래·수수료)를 제공자·주소·참가자별로. 참가자 ID를 주면 부름 하나하나
- CI(`.github/workflows/ci.yml`): 푸시마다 typecheck·test:unit·i18n:check·gitleaks. 빨갛게 되면 고치고 다시 푸시
- `/admin` — 관리 화면: 방문 통계(기간별 방문자·화면·가입·시연 진행·나라·기기·들어온 곳)와 참가자별 상세 기록(방문·거래·AI 한 줄 흐름). 관리 비밀번호 `ADMIN_TOKEN`(Vercel·.env.local)을 넣어 들어간다(틀린 시도는 IP당 1시간 10번까지). 방문 기록은 root.tsx 미들웨어가 `page_views` 표에(`app/.server/visit-log.ts`, IP는 해시로만)
- `GET /api/health` — 공개 상태(DB·RPC·ops SOL·배포 커밋 `BUSANPICK_COMMIT`, deploy.sh가 넘김). CDN에 30초
- `pnpm health` — 상태 점검: SOL·RPC·DB·멈춘 단계·카카오·프로덕션·공유 가게 값·Vercel 오류(최근 1시간)
- `pnpm test`(SOL 안 씀) / `pnpm test:unit`(서버 단위 테스트만: LiteSVM·PGlite, 네트워크·.env.local 없이 약 20초) / `pnpm test:sol`(SOL 씀, 약 0.3) / `pnpm test:all` — docs/TESTING.md
- `pnpm fixtures` — 단위 테스트가 쓰는 계약 바이너리(busan_ito·busan_registry·busan_market, Metaplex)를 devnet에서 다시 받는다(계약을 다시 배포한 뒤)
- `node --env-file=.env.local --import tsx scripts/bench-demo.ts [횟수]` — 프로덕션에서 [다음 단계로] 네 번의 시간을 잰다(SOL 씀)
- `AI_BENCH=1 node --env-file=.env.local --import tsx scripts/bench-ai.ts <모델…>` — AI 모드 모델 비교(OpenAI 비용 조금)
- `pnpm e2e` — 시나리오 11단계를 진짜 서비스로 끝까지(20개, 약 13,000 KRW, 배당 2,000 확인)
- `pnpm prd-cases` — PRD 1.4의 시나리오 밖 세 경우를 devnet에서 → `docs/DEVNET_PRD_1_4.md`
- `bash scripts/deploy.sh` — Vercel 프로덕션 배포(busanpick.vercel.app). 깃 메타데이터 없이 올린다: 커밋 작성자 이메일을 Vercel이 팀원으로 못 알아보면 빌드가 거절되기 때문.

## 운영 메모
- 링크 미리보기(Open Graph)는 `root.tsx`의 SharePreview와 `public/og.png`(1200×630). 응답 보안 헤더는 `vercel.json`(frame-ancestors 'none'이라 다른 사이트의 iframe에 넣을 수 없다).
- 로컬 서버 코드는 `.env.local`을 `node --env-file`로 읽는다. 서비스 구현은 진짜 하나(Neon + devnet + 카카오)다. SOL 없이 도는 테스트는 체인·DB 자리(`useConnectionsForTests`, `useDbForTests`)에서 바꿔 끼운다.
- [다음 단계로]의 거래는 명령 단위마다 보내기 전에 서명을 `step_jobs`에 적는다. 다시 누르면 앞선 시도의 서명 결과부터 정리하고 확인된 단위는 건너뛴다. 단위 이름은 `sub:priority:<지갑>`, `settle:general:<지갑>`, `boost:3`, `pay:1:<토큰 계정>`처럼 묶음과 상관없이 정해진다.
- ops 지갑(배포·어드민·수수료): `D1abZzsPvFzPD9P41FRW6EJsxpHu26aFBfr2cggGaZX2`. 회차 하나에 0.1 SOL 안쪽.
- 계약 셋(devnet): 발행 `Hh8b1UqbNRjtiWBLD88m3qEwAJ8fFtvcA8KWAXtCnSfb`, 명부 `H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv`, 시장 `EU8eC8Upq1NiUVMQ457GFqKp3js3iCF1epUSvDfUEYY3`. 업그레이드 권한은 ops.
  - 빌드 `cd anchor && anchor build`(Rust·Agave 4.1.2·Anchor CLI 1.2.2가 PATH에). 업그레이드 `solana program deploy -u $SOLANA_RPC_URL -k ~/.config/solana/busanpick-ops.json --program-id target/deploy/<이름>-keypair.json target/deploy/<이름>.so`(프로그램 키는 `~/.config/busanpick/programs/`), IDL 갱신 `npx @solana-program/program-metadata@0.11.0 write idl <주소> anchor/idl/<이름>.json`. 그 뒤 `pnpm fixtures`
  - 예전 단일 계약 `busan_pick`(`G7nRYF6PRog5pxZkNc8PtoKCMN9aWmFC1n3uPqqfSMNg`)은 devnet에 남아 있지만 앱은 쓰지 않는다. DB registry의 `chain` 키가 그 시절 기록, 지금은 `chain2`
- 준법감시 키(KYC 등록·관리 명령 두 번째 서명)와 비상용 관리자 키는 registry `chain2`의 wallets.compliance·wallets.cold에 암호화해 둔다.
- 남용 막기(app/.server/limits.ts): 가입·[처음으로]·[다음 단계로]·시연용 충전을 IP 해시·참가자·전체 기준으로 시간 창 안에서 센다. ops 지갑이 1 SOL 아래면 [다음 단계로]와 시연용 충전을 막는다(SOL을 가장 많이 쓰는 두 동작). 테스트는 SESSION_SECRET에서 만든 토큰 헤더로 횟수 제한만 건너뛴다.
- 데모 영상 촬영 순서: docs/DEMO_SCRIPT.md
- Vercel 런타임이 ESM 전용 `uuid@14`를 require하지 못해 `pnpm-workspace.yaml`의 overrides로 `rpc-websockets>uuid`를 11.1.1로 고정했다(pnpm 12는 package.json의 `pnpm` 칸을 읽지 않는다).
- 새로 받은 사본의 `.env.local`: `vercel link --yes --project busanpick` 뒤 `vercel env pull .env.local --environment=development`(Production 값은 Sensitive라 비어서 온다). `OPENAI_API_KEY`는 따로 넣는다.
