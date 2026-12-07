// 서버가 보관하는 지갑 키. 비밀키는 AES-256-GCM으로 암호화해 DB에 둔다.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Keypair } from "@solana/web3.js";

function encKey(): Buffer {
  const raw = process.env.WALLET_ENC_KEY;
  if (!raw) throw new Error("WALLET_ENC_KEY가 없습니다");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("WALLET_ENC_KEY는 32바이트(base64)여야 합니다");
  return key;
}

export function encryptSecret(kp: Keypair): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encKey(), iv);
  const body = Buffer.concat([cipher.update(Buffer.from(kp.secretKey)), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

export function decryptSecret(enc: string): Keypair {
  const [iv, tag, body] = enc.split(".").map((s) => Buffer.from(s, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", encKey(), iv);
  decipher.setAuthTag(tag);
  return Keypair.fromSecretKey(Buffer.concat([decipher.update(body), decipher.final()]));
}

let ops: Keypair | null = null;

/** ops 지갑: 배포, 어드민(KRW·USDC 민트 권한), 모든 거래의 수수료 지급 */
export function opsKeypair(): Keypair {
  if (ops) return ops;
  const inline = process.env.OPS_SECRET_KEY; // Vercel: JSON 배열
  const path = process.env.OPS_KEYPAIR_PATH; // 로컬: 파일 경로
  const json = inline ?? (path ? readFileSync(path, "utf8") : null);
  if (!json) throw new Error("OPS_SECRET_KEY 또는 OPS_KEYPAIR_PATH가 없습니다");
  ops = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(json)));
  return ops;
}
