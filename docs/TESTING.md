# 테스트: PRD 항목별 검증

PRD(기획 저장소 `PRD_프로토타입.md`)의 항목마다 어떤 테스트가 무엇을 확인하는지 적는다. 모든 테스트는 **진짜 서비스**(Neon DB + 솔라나 devnet + 카카오)에 대고 돈다. 가짜 데이터로 통과시키는 테스트는 없다.

## 돌리는 법

```bash
pnpm install
npx playwright install chromium webkit   # 처음 한 번
# .env.local 에 DATABASE_URL, SOLANA_RPC_URL, KAKAO_REST_API_KEY, WALLET_ENC_KEY, OPS_KEYPAIR_PATH 가 있어야 한다

pnpm test:contract   # 계약 단위 테스트(Rust, LiteSVM) — 14개, 1초
pnpm test:chain      # devnet 체인 테스트 — 7개, 약 1분
pnpm test:e2e        # 화면 테스트(iPhone 15 WebKit + Pixel 7 Chromium) — 약 10분
pnpm test            # 위 셋 모두
pnpm test:report     # 마지막 화면 테스트의 HTML 보고서(실패하면 스크린샷·트레이스 포함)
BASE_URL=http://localhost:5173 pnpm test:e2e   # 로컬 서버에 대고
```

- 화면 테스트는 기본으로 프로덕션 `https://busanpick.vercel.app`에 대고 돈다. 테스트마다 새 참가자(새 지갑, 새 시연 회차)를 만든다.
- 비용: devnet SOL이 든다. `pnpm test:e2e` 한 번에 약 0.5 SOL, `pnpm test:chain` 약 0.05 SOL. ops 지갑 잔액은 `solana balance D1abZzsPvFzPD9P41FRW6EJsxpHu26aFBfr2cggGaZX2 -u devnet`.
- 화면 테스트는 화면 글만 보지 않고 **체인 잔액과 거래 확정**까지 확인한다. 화면에 나온 "검증 기록 보기" 링크의 거래 서명을 devnet에서 조회해 성공으로 확정됐는지 본다.

## PRD 항목 → 테스트

| PRD | 확인하는 것 | 테스트 |
|---|---|---|
| **11장 시나리오 1~11단계** | 가입부터 내 자산까지 한 참가자로 끝까지. 단계마다 화면 글 + 체인 잔액. 마지막에 20개, 약 13,000원, +30.0%, 배당 2,000원 | `tests/e2e/01-scenario.spec.ts` (iPhone·Pixel 둘 다) |
| 1.4 / 10장 숫자 | 관광객 20개, 배당 2,000원(체인 KRW +2,000), 값 13,0xx원 | `01-scenario` 8·10·11단계 |
| 5.1 가입 | 본인확인을 건너뛸 수 없음, 로그인 없이 들어오면 시작 화면 | `02-signup-wallet` |
| 5.2 받기 | 주소, 주소 QR, 복사 | `02-signup-wallet` |
| 5.2 시연용 충전 | 500 USDC가 체인에 들어옴 | `01-scenario` 2단계 |
| 5.2 환전 | USDC→KRW, KRW→USDC 둘 다, 1 USDC = 1,330원, 수수료 없음(체인 잔액으로) | `02-signup-wallet` |
| 5.2 QR 결제 | 시연용 QR / **카메라로 QR 찍기**(Pixel, 가짜 카메라 영상) / 모자란 KRW를 그 자리에서 환전 / 결제 뒤 좋아요 묻기와 "나중에" | `01-scenario` 4단계, `07-camera`, `02-signup-wallet` |
| 5.3 맛집 검색 | 부산의 아무 음식점(돼지국밥·밀면·횟집·카페 검색 결과가 모두 부산 주소) | `03-places` |
| 5.3 좋아요 많은 순 | 시연 가게들이 있고 좋아요 순서 | `03-places` |
| 5.3 가게 화면 | 이름·주소·**카카오 지도 이미지(실제 응답)**·카카오맵 링크·ITO 단계 셋 | `03-places` |
| 5.3 좋아요 | 가게마다 한 번(새로 불러도 유지, +1), 처음 보는 가게도 좋아요로 등록 | `03-places` |
| 5.4 ITO 공고 | 공고 항목, 달력 날짜 없음, 발행 조건 80%, 유동성 공급 방식, 진행률 | `01-scenario` 5·7단계, `04-ito-rules` |
| 5.4 / 7.2 우선 청약 | 제안 전 좋아요 → 우선 청약 대상(알림 띠), 제안 뒤 좋아요는 대상 아님, 대상 아니면 우선 청약 버튼 없음 | `01-scenario`, `04-ito-rules` |
| 7.2 기간마다 한 번 | 같은 기간 두 번째 청약 막힘, 우선 청약한 사람도 일반 청약 기간에 한 번 더 | `04-ito-rules` |
| 7.2 비례 배정 | 일반 청약이 넘치면 비례 배정(10개 → 9개, 1개분 10,000원 환불, 체인 잔액으로) | `04-ito-rules` |
| 5.4 막아 둔 공고 | 해운대31cm해물칼국수: 공고와 진행률 64%만, 청약 버튼 없음 | `04-ito-rules` |
| 5.5 마켓 | 목록(공모가·기준가 대비, ▲), 가게 토큰 화면, 묶음 상품 화면(묶인 가게 셋) | `05-market` |
| 5.5 사기·팔기 | 예상 금액에 수수료 0.3% 포함, **체인 KRW가 예상 금액만큼 정확히** 바뀜, 토큰 수량, 가진 것보다 많이 못 팖 | `05-market` |
| 5.6 내 자산 | 보유 수량, 산 값, 지금 값, 평가액, 수익률, "첫 달 배당" | `01-scenario` 11단계 |
| **5.7 검증 기록 보기** | 충전·환전·결제·청약·배정·마켓 거래·배당 화면의 링크가 모두 devnet에서 확정된 거래 | `01-scenario` 마지막 단계, 각 테스트의 `expectConfirmedOnChain` |
| 5.8 시연 조작 | 모든 화면의 시연 버튼과 띠, 시트 내용, 넷째 뒤 [다음 단계로] 없음 | `06-demo-control`, `01-scenario` 10단계 |
| 5.8 [처음으로] | 로그인·본인확인 그대로, 새 지갑(잔액 0), 좋아요 없음, 이재모피자 다시 "좋아요 모으는 중" | `06-demo-control` |
| 5.8 참여자별 회차 | 두 참가자가 동시에: A가 단계를 넘겨도 B는 그대로, B의 [처음으로]가 A를 건드리지 않음 | `06-demo-control` |
| 6 토큰 이름 | USDC·KRW·가게 토큰·묶음 상품의 Metaplex 이름과 심볼(탐색기에 이름이 보이게), 소수 자리 | `tests/chain/tokens.spec.ts` |
| 6 / 7.1 STO | 가게 토큰의 발행 권한은 계약(ITO PDA)만 | `tests/chain/tokens.spec.ts` |
| **1.4 시나리오 밖 기능** | 다른 지갑에서 USDC 입금 / 70% 모집 → 취소·전액 반환·발행 0·상장 불가 / 초과 청약 비례 배정(우선 12,000→6,000, 일반 40,000→24,000), 깎인 우선 몫은 일반으로 안 넘어감 / 정확히 80%면 발행 | `tests/chain/prd-1-4.spec.ts` |
| 7장 규칙 전체(계약) | 데모 숫자 그대로의 전 과정, 비례 배정, 80% 경계, AMM 식(Uniswap V2), 배당(풀 몫은 LP에게), 이중 지급 거절, 권한 | `anchor/programs/busan_pick/tests/test_busan_pick.rs` (`pnpm test:contract`) |

## 마지막 실행 결과 (2026-12-07, 프로덕션 busanpick.vercel.app · devnet)

| 묶음 | 결과 | 걸린 시간 |
|---|---|---|
| `pnpm test:e2e` | **25개 통과**, 실패 0 (iPhone 23 + Pixel 2: 시나리오, 카메라) | 2분 30초 |
| `pnpm test:chain` | **7개 통과**, 실패 0 | 53초 |
| `pnpm test:contract` | **14개 통과**, 실패 0 (LiteSVM 9 + 계산 5) | 빌드 뒤 1초 |

테스트를 만들며 찾아 고친 것: 같은 풀(공유 가게·바스켓)을 여러 사람이 동시에 거래하면 실제 낸 금액이 견적과 조금 달라질 수 있었다. 거래 완료 화면과 내 자산의 산 값이 견적이 아니라 **체인에 기록된 실제 금액**을 쓰도록 바꿨다(`app/.server/real/onchain.ts`의 `trade`). 테스트는 화면 금액 = 체인 변화량, 실제 금액이 견적의 2% 안인지 본다.

`pnpm test:contract`는 Rust·Solana·Anchor 도구가 PATH에 있어야 한다(`anchor build`로 프로그램을 빌드한 뒤 LiteSVM으로 시험).

## 그 밖의 확인 도구

- `pnpm e2e` — 화면 없이 서비스 함수로 시나리오 전체(가장 빠른 확인, 약 70초)
- `pnpm mobile` — 화면마다 캡처를 남기는 모바일 점검(가로 넘침·콘솔 오류·실패 요청 자동 수집)
- `pnpm prd-cases` — PRD 1.4 경우를 돌리고 거래 링크를 `docs/DEVNET_PRD_1_4.md`에 남긴다(제출용 기록)

## 테스트가 못 하는 것

- 실제 아이폰 사파리의 카메라 권한 창과 진짜 카메라(에뮬레이션에는 카메라가 없다. 안드로이드 크롬 경로는 가짜 카메라 영상으로 확인)
- 실제 폰의 속도와 모바일 네트워크, 카카오톡 안의 브라우저
- 탐색기 웹페이지의 그림(테스트는 탐색기가 읽는 온체인 이름 정보를 확인한다)
