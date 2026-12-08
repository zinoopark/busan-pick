# 계약 설계 (Solana devnet, Anchor 1.2.2)

부산픽의 온체인 부분은 **계약 셋**으로 나뉜다. 계약마다 맡는 일, 권한, 돈이 머무는 곳이 다르다.
그래서 한 계약에 버그가 있거나 키를 잃어도 피해가 그 계약 안에서 멈추고, 감사와 업그레이드를 따로 할 수 있다.

| 계약 | 주소 (devnet) | 맡는 일 | 돈·토큰이 머무는 곳 | 권한 |
|---|---|---|---|---|
| **발행** `busan_ito` | [`Hh8b1Uqb…nSfb`](https://explorer.solana.com/address/Hh8b1UqbNRjtiWBLD88m3qEwAJ8fFtvcA8KWAXtCnSfb?cluster=devnet) | ITO 공고, 우선·일반 청약, 기간 마감, 비례 배정, **STO 발행**, 상장 때 대금 나누기, 기한 환불 | 청약금 에스크로(ITO PDA 소유) | 관리 명령은 **관리자 셋 중 둘**(DB증권 운영, 준법감시, 비상용) |
| **명부** `busan_registry` | [`H6rymgrm…HPUv`](https://explorer.solana.com/address/H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv?cluster=devnet) | KYC 투자자 등록, 보유 명부, **양도 제한(Token-2022 transfer hook)**, 배당 | 배당 금고(증권 PDA 소유) | 준법감시 키(KYC·동결), 발행사(배당 선언) |
| **시장** `busan_market` | [`EU8eC8Up…EYY3`](https://explorer.solana.com/address/EU8eC8Upq1NiUVMQ457GFqKp3js3iCF1epUSvDfUEYY3?cluster=devnet) | DB증권이 운영하는 **허가형 장외 시장**: 가게 토큰/KRW 상수곱 풀(Uniswap V2 식, 수수료 0.3%) | 풀 금고 둘(풀 PDA 소유) | 시장 운영자(풀 열기), 유동성 공급자 |

토큰:

- **가게 토큰(증권)**: **Token-2022** 민트. 확장 둘: `TransferHook`(= 명부 프로그램, 권한 없음 → 아무도 바꿀 수 없다), `MetadataPointer` + 민트 안의 `TokenMetadata`(이름·심볼). 소수 0자리. 민트 권한은 ITO PDA(묶음 상품은 DB증권 운영 키).
- **KRW·USDC**: SPL Token + Metaplex 이름. 결제·환전은 계약 없이 SPL 전송.

```mermaid
flowchart LR
  T[관광객 지갑<br/>KYC 투자자] -- 청약금 KRW --> E[(에스크로<br/>busan_ito)]
  E -- 배정분 발행 STO --> S[가게 토큰 Token-2022]
  S -. 옮길 때마다 hook .-> R[명부 busan_registry<br/>KYC·보유 명부·배당 몫]
  E -- 대금 --> SH[가게]
  E -- 유동성 몫 --> LP[DB증권]
  LP --> M[(풀 busan_market)]
  T <-- 매수·매도 --> M
  SH -- 배당 KRW --> R
  R -- 보유량대로 --> T
```

## 왜 이렇게 나눴나

1. **피해 범위**: 청약금(발행), 배당금(명부), 시장 유동성(시장)이 서로 다른 프로그램의 PDA에 있다. 한 프로그램의 업그레이드 키나 버그가 다른 금고에 닿지 않는다.
2. **증권다운 양도 제한**: 가게 토큰은 증권이므로 KYC를 마친 투자자끼리만 오가야 한다. Token-2022 transfer hook으로 **모든 이동**(지갑 앱으로 직접 보내기 포함)을 명부가 검사한다. 앱 서버를 거치지 않아도 규칙이 지켜진다.
3. **허가형 시장**: 2026-12 기준 Raydium CPMM과 Orca Whirlpools는 transfer hook 토큰을 누구나 올릴 수 없다(소스로 확인: Raydium `is_supported_mint`는 TransferHook을 관리자 허용 목록에서만 받고 스왑 CPI가 hook 계정을 넘기지 않는다. Orca는 TokenBadge가 필요하고 그 발급은 Orca 팀 권한). 한국 STO 제도도 유통은 인가받은 장외거래소에서 하도록 한다. 그래서 시장은 DB증권이 운영하는 별도 프로그램으로 두고, Orca TokenBadge를 받으면 같은 토큰을 Orca에도 올릴 수 있다(코드 변경 없이).
4. **배당의 공정성**: 예전 단일 계약은 "지급하는 순간의 잔고"로 줬다(받고 옮기면 다른 계좌가 또 받을 수 있었다). 명부는 누적 방식이라 **선언한 순간의 보유량**대로 나뉜다.

## 발행 `busan_ito`

ITO 한 건의 단계: `Priority(우선) → General(일반) → Settling(배정) → Listed(상장)`, 또는 모집 80% 미만·기한 초과면 `Cancelled(취소, 전액 환불)`.

| 명령 | 누가 | 하는 일 |
|---|---|---|
| `initialize(admins[3], threshold, krw_mint)` | 배포 키(한 번) | 관리자 셋과 필요한 서명 수(2) |
| `update_config` | **관리자 둘** | 관리자 교체(키를 잃으면 남은 둘로 바꾼다) |
| `create_ito(params)` | **관리자 둘** | 공고. 가게 토큰 민트의 권한이 ITO PDA인지, 발행량 0·소수 0인지 확인. **명부에 증권 등록(CPI)**. 마감 예정 시각 `close_at` 기록 |
| `grant_priority` | **관리자 둘** | 우선 청약 대상(공고 전에 좋아요를 누른 관광객) |
| `subscribe(qty)` | 청약자(+ 수수료 내는 서버) | **명부의 KYC 투자자이고 이 토큰의 보유 계좌가 열려 있어야** 청약. 수량 × 공모가 KRW를 에스크로에. 지갑마다 기간마다 한 번(PDA 씨앗에 기간), 취소 없음 |
| `advance` | **관리자 둘** | 우선 → 일반(남은 우선 몫은 일반으로, 비례로 깎인 몫은 넘기지 않음) → 80% 이상이면 배정, 아니면 취소 |
| `expire` | **누구나** | 마감 예정 + 7일이 지나도 기간이 열려 있으면 취소. 관리자가 사라져도 청약금이 묶이지 않는다 |
| `settle` | 누구나(청약 하나씩) | 넘치면 `floor(요청 × 한도 ÷ 요청 합계)`로 비례 배정, **배정분 발행 + 명부 기록(CPI)**, 나머지 환불. 취소면 전액 환불 |
| `list` | **관리자 둘** | 모두 배정한 뒤: 유동성 몫 발행(공급자에게, 명부 기록), 유동성 몫 KRW는 공급자에게, 나머지 대금은 가게에게 |

관리자 정족수: 관리 명령은 서명한 관리자를 remaining accounts로 받아, 설정의 관리자 셋 중 서로 다른 둘 이상이 서명했는지 센다(`Config::require_quorum`).
시연에서는 서버가 DB증권 운영 키와 준법감시 키로 함께 서명하고, 비상용 키는 쓰지 않는다.

## 명부 `busan_registry`

| 계정 | 씨앗 | 내용 |
|---|---|---|
| `RegistryConfig` | `["registry"]` | 준법감시 키, KRW 민트 |
| `Investor` | `["investor", 지갑]` | KYC 등록(활성 여부, 거래 장소 여부) |
| `Security` | `["security", 민트]` | 발행사(배당을 내는 가게), 명부 발행량, 토큰 1개당 누적 배당 `acc_per_token` |
| `Holding` | `["holding", 토큰 계좌]` | 명부의 한 줄: 주인, 배당 받을 사람, 보유량, `debt`, 확정된 배당 `owed`, 동결 |
| 추가 계정 목록 | `["extra-account-metas", 민트]` | transfer hook 표준. Token-2022가 hook을 부를 때 넘길 계정 셋(증권, 보내는·받는 보유 계좌) |

| 명령 | 누가 | 하는 일 |
|---|---|---|
| `approve_investor(venue)` | 준법감시 | KYC를 마친 지갑(또는 풀 PDA = 거래 장소)을 투자자로 |
| `set_investor_active`, `set_frozen` | 준법감시 | 투자자 정지, 보유 계좌 동결(보내지도 받지도 못함) |
| `register_security(issuer)` | 민트 권한자(ITO PDA가 CPI로) | 민트가 Token-2022·소수 0·발행량 0이고 **hook이 이 프로그램인지** 확인. 배당 금고와 추가 계정 목록을 만든다 |
| `open_holding` | 누구나(수수료) | **등록된 투자자의 빈** 토큰 계좌만 보유 계좌로 |
| `set_beneficiary` | 준법감시 | 거래 장소(풀 금고)의 배당을 받을 사람 = 유동성 공급자 |
| `record_mint(amount)` | 민트 권한자 | 발행은 hook을 거치지 않으므로 발행 직후 명부에 적는다. **민트의 실제 발행량 = 명부 발행량 + amount**여야 한다(가짜 기록 불가) |
| `execute(amount)` | **Token-2022만** | transfer hook. 보내는 계좌의 `transferring` 표시를 확인해 Token-2022의 옮기기 안에서만 돈다. 두 보유 계좌가 있고 동결이 아니어야 하며, 배당 몫을 확정하고 명부 보유량을 옮긴다 |
| `declare_dividend(per_token)` | 발행사(가게) | `per_token × 발행량` KRW를 배당 금고에, `acc_per_token += per_token` |
| `claim` | 누구나 | 보유 계좌의 몫(`owed` + 쌓인 몫)을 배당 받을 사람의 KRW 계좌로 |

배당 몫(누적 방식): 보유 계좌마다 `몫 = 보유량 × acc_per_token − debt + owed`. 보유량이 바뀔 때(옮기기·발행) 먼저 몫을 `owed`로 확정하고 `debt = 새 보유량 × acc_per_token`.
그래서 선언 뒤에 토큰을 옮겨도 선언 때의 보유자가 받고, 같은 몫을 두 번 받을 수 없다.

## 시장 `busan_market`

| 명령 | 누가 | 하는 일 |
|---|---|---|
| `initialize(authority)` | 배포 키(한 번) | 시장 운영자(DB증권) |
| `create_pool` | 운영자 | 가게 토큰/KRW 풀과 금고 둘(풀 PDA의 ATA). 풀은 명부에 거래 장소로 등록하고, 풀 금고 몫의 배당은 유동성 공급자에게 |
| `seed_liquidity(share, krw)` | 유동성 공급자 | 빈 풀에 첫 유동성(시작 가격 = krw ÷ share = 공모가) |
| `swap(krw_to_share, exact_out, amount, limit)` | 사용자 | `x·y=k`, 수수료 0.3%는 풀에 남음. 정한 수량 매수(exact out)·정한 수량 매도(exact in), 슬리피지 한도, k가 줄지 않는지 다시 확인. 가게 토큰은 hook 계정을 remaining accounts로 받아 Token-2022 `transfer_checked`에 넘긴다 |

식(Uniswap V2): exact in `out = in·997·R_out ÷ (R_in·1000 + in·997)`, exact out `in = R_in·out·1000 ÷ ((R_out−out)·997) + 1`. 계산은 모두 u128, 넘치면 오류.

## 안전 장치 요약

- **아무 키도 가게 토큰을 마음대로 찍을 수 없다**: 민트 권한은 ITO PDA(코드 경로는 배정·상장뿐), 명부는 발행량이 실제와 맞는지 확인한다.
- **청약금은 관리자도 꺼낼 수 없다**: 에스크로의 주인은 ITO PDA, 받는 곳은 청약자 본인·가게·유동성 공급자로 계약이 고정(계정 주인 확인).
- **양도 제한은 바꿀 수 없다**: 가게 토큰의 hook 권한이 없다(None). KYC 안 된 지갑으로는 어떤 경로로도 옮겨지지 않는다.
- **관리자 키 하나로는 아무것도 못 한다**: 관리 명령은 둘이 서명. 하나를 잃어도 남은 둘로 교체.
- **관리자가 사라져도 돈이 묶이지 않는다**: 마감 예정 + 7일이 지나면 누구나 취소 → 전액 환불.
- **같은 일을 두 번 하지 않는다**: 청약(지갑·기간마다 PDA), 배정(`settled`), 배당(누적 방식), 공고·풀·명부 계정(PDA `init`).

## 시험

`pnpm test:unit`(LiteSVM, SOL·네트워크 없이)이 앱의 서버 코드로 세 계약을 끝까지 돈다(`tests/unit/litesvm-smoke.spec.ts`, `demo.spec.ts`, `prd-1-4.spec.ts`):
ITO 한 바퀴(Token-2022 토큰·공고·우선/일반 청약·비례 배정·상장·매수·배당), 시연 네 번 누르기와 이어서 돌기, 80% 경계와 미달 취소, 비례 배정,
**양도 제한**(KYC 안 된 지갑으로 못 보냄, 동결), **hook 직접 호출 막기**, **관리자 정족수**(한 명 서명 거절), **기한 환불**(시계를 37일 앞으로), **배당 기준**(선언 뒤 옮겨도 선언 때 보유자가 받음).
`cargo test`(anchor/)는 배정·AMM 식의 정수 계산(무작위 2만 번 포함)을 시험한다.

## 아직 하지 않은 것

- 유동성 공급자는 풀마다 하나(LP 토큰, 유동성 추가·회수 없음).
- 관리자 정족수는 같은 거래 안의 공동 서명이다(제안·승인을 시간에 걸쳐 모으는 Squads 같은 멀티시그 지갑과 연결하면 운영 키 관리가 더 낫다).
- 관광객 지갑의 키는 서버가 보관한다(시연용). 실서비스는 관광객이 서명하는 지갑(임베디드 지갑·패스키).
- KYC는 시연용 흉내(본인확인 화면) 뒤에 준법감시 키가 등록한다. 실서비스는 본인확인 기관 결과와 연결.
