# devnet 기록: PRD 1.4의 시나리오 밖 기능

2026-12-08T08:21:44.821Z 에 `pnpm prd-cases`로 남긴 거래. 계약 셋: 발행 Hh8b1UqbNRjtiWBLD88m3qEwAJ8fFtvcA8KWAXtCnSfb, 명부 H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv, 시장 EU8eC8Upq1NiUVMQ457GFqKp3js3iCF1epUSvDfUEYY3

### 1. 다른 지갑에서 USDC 입금
- 외부 지갑이 목업 USDC 100을 얻음: [4Nat795tqdxn…](https://explorer.solana.com/tx/4Nat795tqdxnM85A8q8iGoUMhN54fuyRAZdVMGanL5B69CfKTEH6jYfp14UDdyVuwso4qak4PPGgfAbzt4LmPkfC?cluster=devnet)
- 외부 지갑 → 관광객 지갑 주소로 USDC 100 전송: [5W8RkVkFg3oC…](https://explorer.solana.com/tx/5W8RkVkFg3oCKdrnwWRAtY1FC1w6oaDES1kBXZQcmuar1u9ZsmoE8xzPnkpjkH7q532ZsLPcWFzrZBLkSbxfHjgC?cluster=devnet)
- 관광객 지갑 USDC 잔액: 100

### 2. 모집 80% 미달 → 취소와 전액 반환
- 토큰 만들기(Token-2022, 양도 제한)·ITO 공고(명부에 증권 등록): [2RoDJWgHVxXW…](https://explorer.solana.com/tx/2RoDJWgHVxXWVY9AjR3vC96vVuMjRYX8zREo8FReiD86qzjsRexH8Ph2XW9ubPRz8i4QnmodJAc7ZDpFJ2cwPCEV?cluster=devnet)
- 우선 청약 마감(대상 없음)·일반 청약 7건 × 9,000: [Mcq4YyYPfEQE…](https://explorer.solana.com/tx/Mcq4YyYPfEQETxRh1FSGPjXXuh2uvrBZYZJUd2YShKvhnjfMFhnuv4aqBPRfCnCCSPXUQJhudqe5WbHr4QN36YJ?cluster=devnet)
- 우선 청약 마감(대상 없음)·일반 청약 7건 × 9,000: [5df1nTCeK5TF…](https://explorer.solana.com/tx/5df1nTCeK5TFgQrirwrtzsgeQia2iWvDYXaTK76iRf9xgqXfNsFmMSq5cKfw3AxRPNJtdHmmNnN4PydmQYGP4hTE?cluster=devnet)
- 우선 청약 마감(대상 없음)·일반 청약 7건 × 9,000: [3A4iKtNnSDiE…](https://explorer.solana.com/tx/3A4iKtNnSDiEorumRrEXUQSZm2EuaDTBD3bQTuWwDPczhTjNvYZNectDrZ2RHdq3EVBwoFBsKHjeYpahPGc99HLN?cluster=devnet)
- 우선 청약 마감(대상 없음)·일반 청약 7건 × 9,000: [3hLD1zp3JvKp…](https://explorer.solana.com/tx/3hLD1zp3JvKpdCH5R3cmXVbmySu49U2PW8wbqS3sZznbDwR76B3TsevCx3rhJ32V5Pgted6qdJRzu5brX885dCC5?cluster=devnet)
- 청약 마감 → 미달이라 취소, 청약금 전액 반환: [4sGQZdRA6HAC…](https://explorer.solana.com/tx/4sGQZdRA6HACUv4mkvW9jm48bkqWd2vLmsCtxk8UZRrattLY4SbdTsEpuDyfPUAdRe5W4TqVcDesyK24dtvzVdEy?cluster=devnet)
- 청약 마감 → 미달이라 취소, 청약금 전액 반환: [2x5hdUouKJUT…](https://explorer.solana.com/tx/2x5hdUouKJUTVSdkWsoZjtDnmi1wteroyyrCpp35EXJUC3DURFmic9tgcT29hKtitEyunn8xaPosCSJsBgasdT6V?cluster=devnet)
- 상태: 취소(Cancelled)
- 돌려받은 뒤 KRW가 청약 전과 같은 지갑: 7/7
- 발행된 토큰: 0개

### 3. 초과 청약 → 비례 배정
- 토큰 만들기(Token-2022, 양도 제한)·ITO 공고(명부에 증권 등록): [bbeWs5mDix5Q…](https://explorer.solana.com/tx/bbeWs5mDix5QVNxFGC7q8YawWXV4Q3MJwx7mjSXQCcCTFvXeQYwe63Wypi2P9JBMUsT41bWq13M76fPWDBbhvLg?cluster=devnet)
- 우선 청약 대상 3명·우선 청약 3건 × 12,000 (36,000 > 우선 몫 18,000): [2zfZCcc9kbcE…](https://explorer.solana.com/tx/2zfZCcc9kbcExBzxb5Ue6BrFpq7apyd6T62VbgTAji2JzScfGWQ84W9UsN41pS2zRaaAyaeZvpGN1QQHRZpdmF3b?cluster=devnet)
- 우선 청약 대상 3명·우선 청약 3건 × 12,000 (36,000 > 우선 몫 18,000): [3XbuPpVajgsg…](https://explorer.solana.com/tx/3XbuPpVajgsgjmCQLQ4Tq65xRsdw2ZTeegVDJxRWyqsGN9YRjqesakFN56ZWmn6jTeLUNM6Y7V8yW65uy3Zc8W1t?cluster=devnet)
- 우선 청약 대상 3명·우선 청약 3건 × 12,000 (36,000 > 우선 몫 18,000): [4AisEoXP7unE…](https://explorer.solana.com/tx/4AisEoXP7unEEhTKdtntXzj7SJxBjLgGnMvffG2VKJVZgwjSyerCBiJsoNe61KABYSrVFogq2sAVRAiUYcJ7zrJW?cluster=devnet)
- 우선 청약 마감·일반 청약 3건 × 40,000 (120,000 > 남은 72,000): [3YzHAZfyiuEJ…](https://explorer.solana.com/tx/3YzHAZfyiuEJxd1CHhEkFr317vhJZL8XaCx4dF1h4Wdr473grZvG4hapGcNgweUFuZgECX9fYxonAyyc5j6BkZof?cluster=devnet)
- 우선 청약 마감·일반 청약 3건 × 40,000 (120,000 > 남은 72,000): [2qcMcMk1oNMg…](https://explorer.solana.com/tx/2qcMcMk1oNMg5Uh8n3Fb5VrVo3EgV43JGGDW7HkN2KqM4TjztB21gfnQ6xmgZmJYrq9BqjA52CURbUHzEdzZr7e4?cluster=devnet)
- 청약 마감·배정(발행 + 남은 청약금 반환): [5F4Gw2gMcqy5…](https://explorer.solana.com/tx/5F4Gw2gMcqy5uuQh4uxMKmxw2Xp2ngDVDy5EPCc4JyHy1WEmvc8CRcF3b5BgeL9hMTapKGV5GkfJ6UXEDRDC9FRh?cluster=devnet)
- 청약 마감·배정(발행 + 남은 청약금 반환): [36jaGfFQAoGB…](https://explorer.solana.com/tx/36jaGfFQAoGB96B9gg1onv2gL22FGwLpqr4JzxwVC9syuVyHUW56uCxYsgVSHjkZVRH6cg8MFC9VuMVa6Mah5cuS?cluster=devnet)
- 지갑 1 (우선): 청약 12,000 → 배정 6,000
- 지갑 2 (우선): 청약 12,000 → 배정 6,000
- 지갑 3 (우선): 청약 12,000 → 배정 6,000
- 지갑 4 (일반): 청약 40,000 → 배정 24,000
- 지갑 5 (일반): 청약 40,000 → 배정 24,000
- 지갑 6 (일반): 청약 40,000 → 배정 24,000
