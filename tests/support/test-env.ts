// 단위 테스트의 환경 변수. import하는 순간 적용된다(spec에서 harness를 가장 먼저 import하면 앱 모듈보다 먼저 돈다).
// .env.local이 읽혀 있어도 진짜 비밀값(ops 키 파일, DB 주소, RPC, 카카오 키)은 쓰지 않게 덮거나 지운다.
// 만든 키는 이 프로세스에서만 쓰는 버리는 값이다.
import { randomBytes } from "node:crypto";
import { Keypair } from "@solana/web3.js";

/** 테스트용 ops 지갑(app/.server/real/chain/keys.ts의 opsKeypair()가 이 키를 읽는다) */
export const testOps = Keypair.generate();

process.env.OPS_SECRET_KEY = JSON.stringify(Array.from(testOps.secretKey));
process.env.WALLET_ENC_KEY = randomBytes(32).toString("base64");
process.env.SESSION_SECRET = randomBytes(32).toString("base64");
process.env.BUSANPICK_SERVICE = "real";
for (const key of ["OPS_KEYPAIR_PATH", "DATABASE_URL", "DATABASE_URL_UNPOOLED", "SOLANA_RPC_URL", "KAKAO_REST_API_KEY"]) {
  delete process.env[key];
}
