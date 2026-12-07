# 부산픽 (Busan Pick)

부산 블록체인 해커톤 2026 · TRACK 01 Busan RWA 제출용 프로토타입.

부산에 온 관광객이 쓰는 모바일 웹앱. 홈은 스테이블코인 지갑이고, 그 위에 맛집 검색·좋아요, ITO(가게 토큰증권 공모: 우선/일반 청약, 에스크로), STO 발행, AMM 마켓(Uniswap V2 방식), 배당이 얹힌다. 온체인 부분은 솔라나 devnet에서 실제로 돈다.

## 기준 문서

기획 저장소(비공개): https://github.com/youngjinkim-beep/busan_hacker

- `PRD_프로토타입.md` — 무엇을 만들지, 규칙, 시연 시나리오(11장), 숫자(10장)
- `와이어프레임.html` — 화면 S01~S21

## 일정

| 시각 | 할 일 |
|---|---|
| 12/9(수) 12:00 | 코드 멈춤 |
| 12/9(수) 18:00 | 제출 마감 (이 저장소는 제출 시 공개 전환) |
| 12/10~14 | 심사위원이 라이브 데모 URL로 직접 시연 |
| 12/15 | 데모데이 라이브 시연 |

## 구조 (계획)

```
src/app/            Next.js App Router — 관광객 화면(S01~S21), API 라우트
programs/busan_pick Anchor 프로그램 — ITO 에스크로, AMM(x*y=k, 0.3%), 배당
scripts/            어드민 시드 스크립트 — 토큰 발행, 미리 놓아 둘 가게·풀·거래
```

- 프런트/서버: Next.js 16 (App Router) on Vercel
- 체인: Solana devnet, SPL Token(Token-2022 metadata로 탐색기에 이름 표시)
- 지갑: 서버가 관광객 키를 관리(커스터디얼), 수수료는 서버 fee payer가 냄
- 시연 회차: 참여자마다 지갑 + 이재모피자 민트/에스크로/풀을 새로 만든다(PRD 5.8)

## 개발

```bash
pnpm install
pnpm dev
```
