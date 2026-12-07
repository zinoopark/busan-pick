# devnet 기록: PRD 1.4의 시나리오 밖 기능

2026-12-07T05:27:35.943Z 에 `pnpm prd-cases`로 남긴 거래. 프로그램 G7nRYF6PRog5pxZkNc8PtoKCMN9aWmFC1n3uPqqfSMNg

### 1. 다른 지갑에서 USDC 입금
- 외부 지갑이 목업 USDC 100을 얻음: [2AKaW5QdXuwL…](https://explorer.solana.com/tx/2AKaW5QdXuwLwScZBwoYRBqzpWCFNngAFQzc4FfxwP3JgaLDxJFpXDA7QYLvAw4BAfSo1o4s3jVoMaaiAYkV6U3d?cluster=devnet)
- 외부 지갑 → 관광객 지갑 주소로 USDC 100 전송: [5U2KQsqjrNke…](https://explorer.solana.com/tx/5U2KQsqjrNkeynAtakMu71c2xBFTPDaFtMwkqXtA3k5Cmoin3uNFdgsKqniQ47cMzM3UfRAsPi4uuDX58NpN9M3M?cluster=devnet)
- 관광객 지갑 USDC 잔액: 100

### 2. 모집 80% 미달 → 취소와 전액 반환
- ITO 공고: [5KnQH3QB8AMS…](https://explorer.solana.com/tx/5KnQH3QB8AMSZQbpxZoBH6ft9Tj5a17U3Y4Nb6gU9Xyg5ttHi9TzqewXZnATwCwcRiUBpbJJxj2DeeyvFdzbV9Sc?cluster=devnet)
- 우선 청약 마감(대상 없음): [4j4k2AkeJaRr…](https://explorer.solana.com/tx/4j4k2AkeJaRr9rCRLSEyyE8aZoJURcYfwZJCXqNFQRfBA2AK1sfwMfPDwmH3mGkNKqhJFHMP9N2mF4hL7jAdG49E?cluster=devnet)
- 일반 청약 3건 × 9,000: [5GffqXBoPSLm…](https://explorer.solana.com/tx/5GffqXBoPSLm2DXRRGEftxT9aoJrTKamuwcS89TZco69hEQ9asEpUm2j5dR1zuZNvfKRYTXkgGuPYCybCKjVsyFi?cluster=devnet)
- 일반 청약 3건 × 9,000: [3j7skJpHprLr…](https://explorer.solana.com/tx/3j7skJpHprLrt7oCK5L7q7u1XcPiQLChsiPvbWJBASo49XSzQT1Gq72o7rjCj7zYt8jVsbpgTyFjK1EX2H3y2quQ?cluster=devnet)
- 일반 청약 1건 × 9,000: [2HU7VHbPLdzt…](https://explorer.solana.com/tx/2HU7VHbPLdztkwUFWQYChGpLUAww7BBZw3pFdPRY7AEoyRfq7u5Hbbp9sorj6LJhmrezfHrSXZbHnCiRCsuX5KLv?cluster=devnet)
- 청약 마감 → 70%라 취소: [3enCexpnkzPH…](https://explorer.solana.com/tx/3enCexpnkzPHVaYwzih6WEry8D72BmZBvJBLker6ixbEC7W8Ef5uddxAh1qjXWfF83FrbwuqPvtHJYoCgM5BwKQs?cluster=devnet)
- 상태: 취소(Cancelled)
- 청약금 전액 반환: [5C48zbZcgPiX…](https://explorer.solana.com/tx/5C48zbZcgPiXPSHdwA4TTgWr4hJ7oKX5LW2L5AnkQqVW9gh61EVtyc5sat84z5rRpVRMCGZcSL3Uf1aQ5wph95Sm?cluster=devnet)
- 청약금 전액 반환: [5seRLkxANBNN…](https://explorer.solana.com/tx/5seRLkxANBNNTY3kWCd5QtZN6ZwY1p2vmVd1yzidsBsLYtQNUPhSnboTXnLV4pnQR6HTcRjUJ8zGQnd6F2jMHp1t?cluster=devnet)
- 청약금 전액 반환: [3aLQgRRMVGys…](https://explorer.solana.com/tx/3aLQgRRMVGysSngFHcuh3qZxu8cNgW9HSd5V4tuEGS45RCZrzA4MYUBP4NshTsq2kvDmqvr9AokUGgGK7FPME8xA?cluster=devnet)
- 발행된 토큰: 0개

### 3. 초과 청약 → 비례 배정
- ITO 공고: [4VvxVjWSJqfA…](https://explorer.solana.com/tx/4VvxVjWSJqfAQbPZ7XzQVUGWXozUN2JbsAxTv2pBvhs5SW6UMdg2gciD3YKQWg7GS1cE8iJWqVqyw3bqZbm3H2Z1?cluster=devnet)
- 우선 청약 대상 3명: [247AvCtrhMis…](https://explorer.solana.com/tx/247AvCtrhMisy7TxXovSsNekK6nzdhYErFxHb7mNXCRLf8qQw86Cdrf4HPNhB5Jy7x2LWMFCtvL5hxK2AuJxfkeN?cluster=devnet)
- 우선 청약 3건 × 12,000 (36,000 > 우선 몫 18,000): [3nxU9GZjrKPR…](https://explorer.solana.com/tx/3nxU9GZjrKPRpSAyNgccePsJCA6fgeWbfoCiHb2xZFfF1TGVo78S2fxqqXNWcksybmEsTQbPtLa4UVGPYVdQnnrZ?cluster=devnet)
- 우선 청약 마감: [VpRbQyewPP4x…](https://explorer.solana.com/tx/VpRbQyewPP4xoRMGT97yCt7VmBZHWohKzq6YaYcpBGzdYPYYw9UMUafbAry4hCAfVqfSzdrSZAxwVfUVASt8SLG?cluster=devnet)
- 일반 청약 3건 × 40,000 (120,000 > 남은 72,000): [MSKsWAagVfcH…](https://explorer.solana.com/tx/MSKsWAagVfcHqmScsVeSAnpMywBzPBxTJywwtGLofb31FVWv9Ba9PfZ3hERfB2WrkfbmjAe1jWNHMzc6eeiJ7AF?cluster=devnet)
- 청약 마감: [JnENdtzY1TUj…](https://explorer.solana.com/tx/JnENdtzY1TUjyQTMF6U8p1cCzz4hax2YJdWVLWrt5WcQyzVrJUoGd2Sk29zheNjVGridsagpS6hohMrPDpbLndS?cluster=devnet)
- 배정(발행 + 남은 청약금 반환): [4ALfQxunhtHp…](https://explorer.solana.com/tx/4ALfQxunhtHpmYASPswEybzTumivsstwirTKNzApkmGWwBboL91PG5r6Hoecpz71DxusKBRrTzRjjUDyaJndVcRd?cluster=devnet)
- 배정(발행 + 남은 청약금 반환): [2LTxxd9GsvsE…](https://explorer.solana.com/tx/2LTxxd9GsvsE1eScQL64EGmmtzbiMcYZZ3m2WtKFhdbQPSRCMbFTuLhRJbne9ztozBM5ehBZ1mC5rLVfh6K2Q8Dg?cluster=devnet)
- 지갑 1 (우선): 청약 12,000 → 배정 6,000
- 지갑 2 (우선): 청약 12,000 → 배정 6,000
- 지갑 3 (우선): 청약 12,000 → 배정 6,000
- 지갑 4 (일반): 청약 40,000 → 배정 24,000
- 지갑 5 (일반): 청약 40,000 → 배정 24,000
- 지갑 6 (일반): 청약 40,000 → 배정 24,000
