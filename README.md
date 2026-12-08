# 부산픽 (Busan Pick)

[![CI](https://github.com/zinoopark/busan-pick/actions/workflows/ci.yml/badge.svg)](https://github.com/zinoopark/busan-pick/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-8433f2.svg)](LICENSE)
[![Solana devnet](https://img.shields.io/badge/Solana-devnet-14F195.svg)](https://explorer.solana.com/address/Hh8b1UqbNRjtiWBLD88m3qEwAJ8fFtvcA8KWAXtCnSfb?cluster=devnet)
[![Live](https://img.shields.io/badge/demo-busanpick.vercel.app-000.svg)](https://busanpick.vercel.app)

> **관광도시 부산의 자산은 관광객과 로컬 맛집이다.**

부산 블록체인 해커톤 2026 · **TRACK 01 Busan RWA** 제출작

부산에 온 관광객이 쓰는 모바일 웹앱입니다. 홈은 스테이블코인 지갑이고, 그 위에 맛집 좋아요, 가게 토큰증권의 공모(ITO)와 발행(STO), 거래(AMM 마켓), 배당이 얹힙니다. 관광객이 좋아요를 먼저 누른 가게는 ITO에서 먼저 청약할 수 있습니다. 온체인 부분은 **솔라나 시험망(devnet)에서 실제로 돕니다.**

*Busan Pick is a mobile web app for tourists in Busan: a stablecoin wallet with restaurant "likes", priority access to restaurant security-token offerings (ITO → STO), a Uniswap-V2-style AMM market and on-chain dividends — all running on Solana devnet.*

| | |
|---|---|
| 라이브 데모 | **https://busanpick.vercel.app** (폰 브라우저 권장. PC로 열면 가운데에 폰 화면, 옆에 "폰으로 열기" QR) |
| 데모 영상 | (제출 때 링크) |
| 상태 | [`/api/health`](https://busanpick.vercel.app/api/health) — DB·RPC·수수료 지갑 SOL·배포된 커밋 (JSON) |
| 언어 | 한국어 · English · 日本語 · 繁體中文 (오른쪽 위에서 바꿈) |
| 네트워크 | Solana **devnet**. 실제 돈과 실제 증권은 오가지 않습니다 |
| 계약 셋 (Anchor 1.2.2) | 발행 [`busan_ito`](https://explorer.solana.com/address/Hh8b1UqbNRjtiWBLD88m3qEwAJ8fFtvcA8KWAXtCnSfb?cluster=devnet) · 명부 [`busan_registry`](https://explorer.solana.com/address/H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv?cluster=devnet) · 시장 [`busan_market`](https://explorer.solana.com/address/EU8eC8Upq1NiUVMQ457GFqKp3js3iCF1epUSvDfUEYY3?cluster=devnet) — 설계: [`docs/CONTRACTS.md`](docs/CONTRACTS.md) |

> ⚠️ **해커톤 시연용 가상 시나리오입니다.** 시연을 재미있게 하려고 실제로 인기 있는 부산 가게의 이름을 썼지만, 가게들과 관계없는 가상의 시나리오입니다. 앱의 모든 화면 맨 위에도 같은 안내가 있습니다.

---

## 무엇을 하나

1. 여행 전이나 여행 중에 달러 스테이블코인(USDC)을 앱 지갑에 넣고 원화 스테이블코인(KRW)으로 바꿉니다.
2. 부산의 가게에서 QR을 찍어 KRW로 결제합니다(솔라나 페이 형식 QR).
3. 다녀온 가게나 검색한 맛집에 좋아요를 누릅니다. 부산의 아무 음식점이나 검색됩니다(카카오 로컬).
4. 좋아요를 많이 받은 가게에 DB증권이 **ITO**(Initial Traveler Offering: 가게의 토큰증권을 관광객에게 공모)를 제안합니다. **제안 전에 좋아요를 누른 관광객은 청약 물량의 20%를 먼저 청약**합니다(우선 청약). 청약금은 스마트 계약(에스크로)에 맡겨집니다.
5. 모집이 80% 이상이면 **STO**: 계약이 토큰을 발행해 청약자 지갑에 넣고, 바로 앱의 **마켓**(Uniswap V2 방식 AMM, 수수료 0.3%)에 상장합니다. 80%에 못 미치면 발행을 취소하고 청약금을 모두 돌려줍니다.
6. 떠날 때 남은 KRW로 좋았던 가게의 토큰이나 묶음 상품을 사거나, USDC로 다시 바꿉니다.
7. 떠난 뒤에도 토큰을 가지고 있으며 **배당**을 받고, 값이 오르면 팝니다. 배당은 계약이 보유 수량에 비례해 나눠 보냅니다.

관광객은 두 자리에 섭니다. 자산 쪽에서는 관광객의 관심(좋아요)과 소비(결제)가 맛집의 값을 만들고, 투자자 쪽에서는 관광객의 구매력이 그 맛집의 증권을 삽니다.

| 이해관계자 | 얻는 것 |
|---|---|
| 관광객(외국인 방문객이 메인) | 부산에서 돈을 편하게 쓰는 길, 좋아한 부산의 것을 떠난 뒤에도 갖는 길 |
| 부산의 사업자 | 자금을 얻는 새 길, 떠난 뒤에도 이어지는 해외의 손님 |
| DB증권 | 부산 관광이라는 새 자산의 영역, 해외에서 오는 개인 투자자, 관광객의 돈이 드나드는 결제와 예치 |
| 부산시 | 관광객이 떠난 뒤에도 부산과 이어져 있는 것, 다시 올 까닭 |
| 해외의 투자자 | 부산의 것에 투자하는 길 |
| 솔라나 생태계 | 관광 결제와 토큰증권이라는 쓰임새 |

## 혼자 해 보기 (약 3분)

앱 안의 **시연** 버튼(오른쪽 위, 점선)이 단계를 넘깁니다. 참여자마다 시연이 따로 돌아서, 여러 사람이 동시에 해도 서로 섞이지 않습니다.

1. **가입**: "Google로 계속하기"(시연용 흉내 로그인) → 더미 본인확인 → 지갑이 만들어집니다.
2. **충전·환전**: 받기 → 시연용 충전(500 USDC) → 환전(1 USDC = 1,330원, 수수료 없음).
3. **결제·좋아요**: 맛집에서 "이재모피자" 검색 → 지갑의 QR 결제(카메라로 찍거나, 폰이 하나뿐이면 "시연용 QR로 결제") → 결제 뒤 좋아요.
4. **시연 → [다음 단계로]** (네 번, 한 번에 7~15초. 그동안 진행 상황이 보입니다)
   - 첫째: 좋아요가 모이고 ITO가 열림 → 알림의 우선 청약에서 **20개** 청약
   - 둘째: 일반 청약 기간 → 시연용 지갑들이 남은 물량을 채움
   - 셋째: 배정, STO, 마켓 상장(공모가 10,000원) → 떠나기 전에 씨앗호떡 바스켓을 사고, 남은 KRW를 USDC로
   - 넷째: 한 달 뒤 → 값이 약 13,000원으로 오르고 첫 달 배당
5. **내 자산**: 이재모피자 20개(▲ +30%), 받은 배당 2,000원.
6. 충전, 환전, 결제, 청약, 배정, 마켓 거래, 배당 화면마다 **"검증 기록 보기"**를 누르면 솔라나 탐색기(devnet)에서 그 거래가 열립니다.
7. **[처음으로]**를 누르면 새 지갑으로 몇 번이든 다시 할 수 있습니다.

## 온체인 구성 (Solana devnet)

| 무엇 | 주소 | 비고 |
|---|---|---|
| 발행 `busan_ito` | [`Hh8b1Uqb…nSfb`](https://explorer.solana.com/address/Hh8b1UqbNRjtiWBLD88m3qEwAJ8fFtvcA8KWAXtCnSfb?cluster=devnet) | ITO 에스크로, 비례 배정, STO 발행, 상장 때 대금 나누기, 기한 환불. 관리 명령은 관리자 셋 중 둘 |
| 명부 `busan_registry` | [`H6rymgrm…HPUv`](https://explorer.solana.com/address/H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv?cluster=devnet) | KYC 투자자, 보유 명부, 양도 제한(Token-2022 transfer hook), 배당(누적 방식) |
| 시장 `busan_market` | [`EU8eC8Up…EYY3`](https://explorer.solana.com/address/EU8eC8Upq1NiUVMQ457GFqKp3js3iCF1epUSvDfUEYY3?cluster=devnet) | DB증권이 운영하는 허가형 장외 시장: 상수곱 풀(Uniswap V2 식, 0.3%) |
| USDC (목업) | [`6KrPQzky…aNNh`](https://explorer.solana.com/address/6KrPQzkyRLT6FSavA9JwM2mHCBUXLReEmjKSkJxYaNNh?cluster=devnet) | 시험용 토큰. 실제 USDC가 아님. 소수 6자리 |
| KRW | [`HQ5gY3Km…7XG`](https://explorer.solana.com/address/HQ5gY3KmAjqqek9BC8EgjDB3tw3LhrQFTyDjcsmMj7XG?cluster=devnet) | 이 프로토타입이 발행한 원화 스테이블코인(시험용). 1원 단위 |
| 본전돼지국밥 | [`GVtEHBvw…Bi7h`](https://explorer.solana.com/address/GVtEHBvwHpg7uvXBGpi6FVudjZFcqQ584EmzBHaVBi7h?cluster=devnet) | 마켓 거래 중, 가게가 직접 유동성 공급 |
| 초량밀면 | [`BDnJsJPV…NomG`](https://explorer.solana.com/address/BDnJsJPVvP3DBgUEWrXUniQwscq2MCivGSJSGJQ2NomG?cluster=devnet) | 마켓 거래 중, DB증권이 유동성 공급(가게가 물량 대여) |
| 해운대31cm해물칼국수 | [`2pD2NWR8…Ag8X`](https://explorer.solana.com/address/2pD2NWR89RvLKguoHNj29T9GBv8D9fM3yW1D84PCAg8X?cluster=devnet) | 일반 청약 중(진행률 64%) |
| 씨앗호떡 바스켓 | [`EkeSMy4q…C98g`](https://explorer.solana.com/address/EkeSMy4qcuadp177hUWkkrWE7kD3MQN7ijzWqLFbC98g?cluster=devnet) | 같은 메뉴로 이름난 가게 셋을 묶은 상품. DB증권 풀, 기준가 10,000원 |
| 이재모피자 | 참여자마다 새로 발행 | 시연 회차마다 토큰, 청약 계약, 풀을 새로 만듭니다 |

가게 토큰(증권)은 **Token-2022** 민트입니다: 양도 제한 hook(= 명부 계약, 바꿀 수 없음)과 민트 안의 이름·심볼("JAEMO", "BONJEON" 등). KRW·USDC는 SPL Token + Metaplex 이름. 탐색기의 토큰 페이지에 이름이 보이고, 계약 셋의 IDL을 체인에 올려 두어 거래 페이지에서 계약 호출과 이벤트가 이름으로 풀려 보입니다(예: `Busan Ito: Settle` — requested 20, allocated 20, refund 0).

### 계약 셋이 하는 일

실서비스처럼 **발행·명부·시장**을 다른 프로그램으로 나눴습니다. 청약금, 배당금, 시장 유동성이 서로 다른 프로그램의 금고에 있어 한 곳의 버그나 키 분실이 다른 곳에 닿지 않습니다. 자세한 설계와 이유는 [`docs/CONTRACTS.md`](docs/CONTRACTS.md).

| 계약 | 명령 | 하는 일 |
|---|---|---|
| 발행 | `create_ito` | 공모 조건 등록(공모가, 청약 수량, 우선 몫 20%, 유동성 몫, 발행 조건 80%, 마감 예정). 가게 토큰의 발행 권한은 ITO PDA만. 명부에 증권 등록 |
| 발행 | `grant_priority` | DB증권이 제안하기 전에 좋아요를 누른 지갑을 우선 청약 대상으로 |
| 발행 | `subscribe` | **KYC 투자자만**: 청약 수량 × 공모가의 KRW를 에스크로에. 지갑마다 기간마다 한 번, 취소 없음 |
| 발행 | `advance` | 우선 → 일반(남은 우선 몫은 일반으로) → 마감(80% 이상이면 배정, 아니면 취소) |
| 발행 | `expire` | **누구나**: 마감 예정 + 7일이 지나도 열려 있으면 취소(관리자가 사라져도 청약금이 묶이지 않음) |
| 발행 | `settle` | 넘치면 청약 수량에 비례해 배정하고 토큰 발행(STO) + 명부 기록, 남은 청약금 환불. 취소면 전액 환불 |
| 발행 | `list` | 유동성 몫 발행과 대금(공급자)을 유동성 공급자(대여 방식이면 DB증권)에게, 나머지 대금을 가게에게 |
| 명부 | `approve_investor` · `open_holding` | 준법감시 키가 KYC를 마친 지갑을 투자자로. 투자자의 빈 토큰 계좌만 보유 계좌로 |
| 명부 | `execute`(transfer hook) | Token-2022가 가게 토큰을 옮길 때마다: **KYC 투자자끼리만**, 동결 확인, 배당 몫 확정, 명부 옮기기 |
| 명부 | `declare_dividend` · `claim` | 가게가 토큰 1개당 배당 × 발행량의 KRW를 넣고, **선언한 때의 보유량대로** 받음(풀에 든 몫은 유동성 공급자에게) |
| 시장 | `create_pool` · `seed_liquidity` · `swap` | 운영자가 풀을 열고 공급자가 공모가로 첫 유동성. x·y=k, 수수료 0.3%는 풀에 쌓여 공급자 몫. 매수(exact out)·매도(exact in), 슬리피지 한도 |

관리 명령(공고, 우선 청약 대상, 기간 마감, 상장, 설정)은 **관리자 셋(DB증권 운영, 준법감시, 비상용) 중 둘**이 함께 서명해야 합니다.

## 구조

```mermaid
flowchart LR
  P[관광객 폰 브라우저] --> A[웹앱: React Router 7 SSR<br/>Vercel]
  A --> D[(Neon Postgres<br/>참가자·회차·좋아요·거래 기록)]
  A --> K[카카오 로컬 검색<br/>이미지 검색·정적 지도]
  A --> O[OpenAI<br/>AI 모드·A2UI]
  A -. 부를 때마다 한 줄 .-> L[(api_calls<br/>API 사용 기록)]
  A --> R[Solana devnet RPC<br/>Chainstack]
  R --> C1[발행 busan_ito<br/>ITO·STO·에스크로]
  R --> C2[명부 busan_registry<br/>KYC·양도 제한 hook·배당]
  R --> C3[시장 busan_market<br/>허가형 AMM]
  R --> T[가게 토큰: Token-2022<br/>KRW·USDC: SPL Token]
```

- **지갑**: 앱이 관광객의 솔라나 지갑을 만들고 키를 암호화(AES-256-GCM)해 보관합니다. 관광객은 비밀키를 다루지 않고, 시험망 수수료는 서버 지갑이 냅니다.
- **환전·결제**: 계약 없이 SPL 전송으로 합니다. 환전은 관광객과 앱 환전 지갑의 두 전송을 한 거래에 묶습니다.
- **값의 흐름(캔들 차트)**: 마켓 종목마다 유니스왑처럼 풀을 건드린 거래의 거래 직후 값(풀 KRW ÷ 토큰)을 체인 거래 기록에서 읽어 캔들로 보입니다. 시각은 체인의 블록 시각 그대로입니다.
- **남용 막기**: 심사 기간에 누구나 쓰므로, 비용이 드는 동작(가입, [처음으로], [다음 단계로], 충전)의 횟수를 IP·참여자·전체 기준으로 제한하고, 서버 지갑의 시험용 SOL이 1개 아래면 거래가 드는 동작을 멈춥니다.
- **시연 회차**: 참여자(브라우저)마다 지갑과 이재모피자 ITO 회차가 따로 있습니다. [다음 단계로]는 그 단계의 거래(시연용 지갑 10개의 청약, 배정, 상장, 매수, 배당)를 서버가 병렬로 보내고, 진행 상황을 화면에 보입니다. 중간에 실패하면 다시 눌러 이어서 돌고, 두 번 눌러도 한 번만 돕니다.
- **같은 거래를 두 번 실행하지 않기**: 거래는 한 번 서명한 바이트만 보냅니다(같은 바이트는 체인이 한 번만 실행). RPC가 막히면 같은 바이트를 다른 RPC로 보내고, 새로 서명하는 것은 블록해시가 만료돼 그 거래가 들어갈 수 없다는 것을 확인한 뒤뿐입니다. [다음 단계로]는 보내기 전에 서명을 적어 두어, 다시 누르면 앞선 시도의 결과부터 확인합니다.

## 엔지니어링

| | 무엇 | 어디 |
|---|---|---|
| **AI 모드** | 오른쪽 위 [AI]. 말로 "이재모피자 20개 매수해 줘"라고 하면 OpenAI가 앱의 도구(검색·시세·청약·매수·환전…)를 불러 답하고, 화면은 [A2UI](https://github.com/google/A2UI) 카드로 그린다. 서버가 A2UI를 검사한 뒤 내보내고, 돈이 움직이는 버튼은 사람이 눌러야 실행된다 | `app/.server/ai/agent.ts`, `app/routes/_app.ai.tsx` |
| **4개 언어** | 한국어 원문이 열쇠(`t("지갑")`), 사전에 영어·일본어·번체 중국어. 검색한 맛집 이름도 옮겨 둔다. 서버가 만드는 글(오류·AI 답)도 고른 언어로 | `app/lib/i18n/` |
| **번역 빠짐 점검** | 코드의 `t()` 글이 사전에 없거나, 언어 하나가 비었거나, `{변수}`가 어긋나면 단위 테스트와 CI가 실패한다. `pnpm i18n:check`는 DB의 맛집 이름까지 본다 | `scripts/lib/i18n-check.ts` |
| **API 사용 기록** | OpenAI(입력·캐시·출력·추론 토큰), 카카오, 솔라나 RPC·거래(수수료 lamports)를 부를 때마다 `api_calls`에 한 줄. 요청 미들웨어가 참가자·화면 주소·요청 ID를 붙여 "어느 참가자의 어느 화면이 토큰을 얼마나 썼나"를 끝까지 따라간다. `pnpm usage` | `app/.server/api-log.ts` |
| **계약 셋** | 발행·명부·시장을 나눈 프로그램 셋, 가게 토큰은 Token-2022 양도 제한(KYC 투자자끼리만), 관리자 2-of-3, 기한 환불, 선언 때 보유량대로 배당 | [`docs/CONTRACTS.md`](docs/CONTRACTS.md) |
| **같은 거래 두 번 막기** | 거래는 한 번 서명한 바이트만 다시 보낸다. [다음 단계로]는 서명을 먼저 적어 두고, 다시 누르면 앞선 시도부터 확인한다 | `app/.server/real/chain/` |
| **중복 동작 막기** | 무언가 보내는 동안 앱 전체의 누름·보내기를 막고 0.35초 뒤 "처리 중이에요" | `app/components/busy-guard.tsx` |
| **남용 막기** | 비용이 드는 동작을 IP 해시·참가자·전체 기준으로 세고, 수수료 지갑 SOL이 1 아래면 멈춘다 | `app/.server/limits.ts` |
| **CI** | 푸시마다 타입 검사, 서버 단위 테스트(LiteSVM·PGlite — 네트워크·비밀값 없이), 번역 점검, gitleaks 비밀값 검사 | `.github/workflows/ci.yml` |
| **보안** | 비밀값은 `.env.local`과 Vercel 환경 변수에만(깃 기록 전체 gitleaks 검사 통과). 관광객 지갑 키는 AES-256-GCM으로 암호화. HSTS·CSP(frame-ancestors)·nosniff 등 응답 헤더. RPC 주소의 키는 기록에 남기지 않는다 | `vercel.json` |
| **운영** | `/api/health`(공개)와 `pnpm health`(SOL·RPC·DB·멈춘 단계·카카오·값 흔들림·최근 오류) | `app/routes/api.health.ts` |

## 기술 스택

React Router 7(Vite 8, SSR) · TypeScript · Tailwind CSS 4 · shadcn/ui(Radix) · Vercel · Neon Postgres + Drizzle · Solana devnet · Anchor 1.2.2(Rust, 프로그램 셋) · Token-2022(transfer hook, 민트 메타데이터) · `@solana/web3.js` · `@solana/spl-token` · Metaplex Token Metadata(KRW·USDC) · 카카오 로컬·이미지 검색 API · OpenAI(AI 모드) · A2UI · [TradingView Lightweight Charts™](https://www.tradingview.com/)(마켓의 캔들 차트, Apache-2.0) · Playwright · LiteSVM·PGlite(SOL 없는 서버 테스트)

## 저장소 구조

```
app/                 웹앱 (화면 S01~S21, 서버 코드는 app/.server/)
  .server/real/      서비스: DB, 솔라나(계약 호출), 카카오
    chain/           거래 보내기(한 번 서명)·명령 단위 묶어 보내기·토큰
    ito.ts           ITO 진행(공고 → 청약 → 마감 → 배정 → 상장 → 배당)
    demo.ts          [다음 단계로] 단계 실행기와 시연 단계 1~4
    plan.ts          시연 계획(숫자에서 나오는 기대값·문구) · config.ts 시연 숫자
anchor/              계약 셋 busan_ito·busan_registry·busan_market (Rust), IDL(anchor/idl/)
scripts/             시드(미리 놓아 둘 것), 통합 실행, 배포
tests/               시나리오별 테스트 (e2e: 화면, chain: devnet 읽기, unit: LiteSVM·PGlite로 SOL 없이)
docs/                결정 기록, 테스트 문서, devnet 거래 기록
```

## 직접 돌리기

```bash
pnpm install
cp .env.example .env.local   # 아래 값을 채운다
pnpm db:push                 # DB 표 만들기
pnpm seed base               # KRW·USDC 토큰, 서버 지갑
pnpm seed places             # 시연 가게(카카오)
pnpm seed shared             # 공유 가게의 ITO·풀·값 (계약 배포 뒤)
pnpm dev

pnpm health                  # 상태 점검(SOL·RPC·DB·카카오·프로덕션·값·오류)
pnpm seed reset-prices       # 공유 가게·바스켓 값을 처음 값으로
```

필요한 환경 변수: `DATABASE_URL`, `SOLANA_RPC_URL`, `KAKAO_REST_API_KEY`(카카오맵 사용 설정 ON), `WALLET_ENC_KEY`(32바이트 base64), `SESSION_SECRET`, `OPS_SECRET_KEY` 또는 `OPS_KEYPAIR_PATH`(배포·어드민·수수료 지갑), `OPENAI_API_KEY`(AI 모드, 없으면 AI 모드만 꺼짐).

계약: `cd anchor && anchor build`, 배포는 프로그램마다 `solana program deploy --program-id target/deploy/<이름>-keypair.json target/deploy/<이름>.so`, IDL은 `npx @solana-program/program-metadata@0.11.0 write idl <주소> anchor/idl/<이름>.json`. 그 뒤 `pnpm seed shared`(설정 초기화, KYC, 공유 가게)

## 테스트와 검증

PRD 항목마다 테스트가 있습니다. 표는 [`docs/TESTING.md`](docs/TESTING.md)에 있습니다. 모든 테스트는 진짜 서비스(DB + devnet + 카카오)에 대고 돌고, 화면 글만이 아니라 **체인 잔액과 거래 확정**까지 확인합니다.

| 명령 | 시험용 SOL | 내용 |
|---|---|---|
| `pnpm test` | 안 씀 | 계약 단위 테스트(LiteSVM) + 읽기만 하는 화면·체인 테스트 + 서버 단위 테스트(LiteSVM·PGlite: [다음 단계로] 시나리오, 다시 돌기, 같은 거래 두 번 막기, PRD 1.4의 시나리오 밖 기능) |
| `pnpm test:unit` | 안 씀 | 서버 단위 테스트만(네트워크·비밀값 없이, 약 30초): 계약 셋을 LiteSVM에 올려 앱 코드로 끝까지 + 양도 제한·관리자 정족수·기한 환불·배당 기준 |
| `pnpm test:sol` | 씀(한 번에 약 0.3 SOL) | 화면으로 시나리오 11단계 전체, 청약 규칙, 마켓 거래, [처음으로], 참여자별 회차 |
| `pnpm test:all` | 씀 | 위 둘 모두 |
| `pnpm i18n:check` | 안 씀 | 번역 빠짐(코드 ↔ 사전, DB 맛집 이름) |
| CI (GitHub Actions) | 안 씀 | 푸시마다 `typecheck` · `test:unit` · `i18n:check` · gitleaks |

- 시나리오 밖 기능(외부 지갑 입금, 80% 미달 취소와 전액 반환, 초과 청약 비례 배정)을 devnet에서 돌린 기록: [`docs/DEVNET_PRD_1_4.md`](docs/DEVNET_PRD_1_4.md)
- devnet에 배포된 계약 셋은 테스트를 통과한 빌드와 바이트 단위로 같습니다(`pnpm fixtures`로 내려받아 비교, 단위 테스트가 그 바이너리를 쓴다).

## 프로토타입의 한계

- 해커톤 시연용입니다. 실제 돈, 실제 증권 발행, 실제 본인확인이 없고 지금의 법과 제도에 맞추는 기능을 넣지 않았습니다.
- 구글 로그인은 흉내 로그인입니다. 브라우저 쿠키로 참여자를 가립니다.
- USDC는 이름만 붙인 시험용 토큰이고, KRW도 시험용으로 발행한 토큰입니다.
- 관광객 지갑의 키를 서버가 보관합니다. KYC는 흉내 본인확인 뒤 준법감시 키가 명부에 등록합니다.
- 시장은 풀마다 유동성 공급자 하나(LP 토큰 없음). 관리자 정족수는 같은 거래 안의 공동 서명입니다(Squads 같은 멀티시그 지갑은 다음 단계).
- 가게 주소는 한국어로만 보입니다(이름·분류는 4개 언어).
- 공유 가게와 묶음 상품의 풀은 모든 참여자가 같이 쓰므로, 시연이 쌓이면 값이 조금씩 움직입니다.
- DB증권의 ITO 제안과 가게의 수락, 대여 계약의 조건, 가게 쪽·증권사 쪽 화면은 시연에서 말로 설명합니다.

## 라이선스

[MIT](LICENSE). 가게 이름은 시연을 위해 빌려 썼을 뿐 각 가게와 관계가 없습니다.
