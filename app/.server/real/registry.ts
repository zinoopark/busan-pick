// 시드 스크립트가 만든 온체인 주소와 서버 보관 지갑. registry 표의 "chain" 키 하나에 든다.
import { Keypair, PublicKey } from "@solana/web3.js";
import { eq } from "drizzle-orm";

import { decryptSecret } from "./chain/keys";
import { getDb, schema } from "./db";

export type StoredWallet = { address: string; enc: string };

export type SharedMarket = {
  mint: string;
  pool: string;
  ito?: string; // 가게 토큰이면 ITO 주소, 묶음 상품이면 없음
};

export type ChainRegistry = {
  programId: string;
  usdcMint: string;
  krwMint: string;
  wallets: {
    exchange: StoredWallet; // 앱의 환전 지갑
    dbsec: StoredWallet; // DB증권(대여 방식 LP, 묶음 상품 발행)
    shops: Record<string, StoredWallet>; // jaemo, bonjeon, choryang, kalguksu, samgyetang
    demo: StoredWallet[]; // 시연용 지갑 10개
  };
  shared: {
    bonjeon?: SharedMarket;
    choryang?: SharedMarket;
    hotteok?: SharedMarket;
    kalguksu?: { mint: string; ito: string };
  };
};

let cache: { at: number; value: ChainRegistry } | null = null;

export async function loadRegistry(fresh = false): Promise<ChainRegistry> {
  if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.value;
  const rows = await getDb()
    .select()
    .from(schema.registry)
    .where(eq(schema.registry.key, "chain"));
  if (!rows[0]) throw new Error("registry가 비어 있습니다. `pnpm seed`를 먼저 돌리세요.");
  cache = { at: Date.now(), value: rows[0].value as ChainRegistry };
  return cache.value;
}

export async function saveRegistry(value: ChainRegistry) {
  await getDb()
    .insert(schema.registry)
    .values({ key: "chain", value })
    .onConflictDoUpdate({ target: schema.registry.key, set: { value, updatedAt: new Date() } });
  cache = { at: Date.now(), value };
}

const kpCache = new Map<string, Keypair>();
export function walletKeypair(w: StoredWallet): Keypair {
  let kp = kpCache.get(w.address);
  if (!kp) {
    kp = decryptSecret(w.enc);
    kpCache.set(w.address, kp);
  }
  return kp;
}

export const pk = (s: string) => new PublicKey(s);
