// 시드 스크립트가 만든 온체인 주소와 서버 보관 지갑. registry 표의 REGISTRY_KEY 키 하나에 든다.
// "chain2": 계약 셋(발행·명부·시장). 예전 단일 계약(busan_pick)의 기록은 "chain"에 남아 있다(KRW·USDC·지갑은 같은 것을 쓴다).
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

export const REGISTRY_KEY = "chain2";
export const LEGACY_REGISTRY_KEY = "chain";

export type ChainRegistry = {
  /** 발행(busan_ito) */
  programId: string;
  registryProgramId?: string;
  marketProgramId?: string;
  usdcMint: string;
  krwMint: string;
  wallets: {
    exchange: StoredWallet; // 앱의 환전 지갑
    dbsec: StoredWallet; // DB증권(대여 방식 LP, 묶음 상품 발행)
    shops: Record<string, StoredWallet>; // jaemo, bonjeon, choryang, kalguksu, samgyetang
    demo: StoredWallet[]; // 시연용 지갑 10개
    /** 준법감시(KYC 등록, 관리 명령의 두 번째 서명) */
    compliance?: StoredWallet;
    /** 비상용 관리자(평소에는 쓰지 않는다. ops나 준법감시 키를 잃으면 이 키와 남은 하나로 관리자를 바꾼다) */
    cold?: StoredWallet;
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
    .where(eq(schema.registry.key, REGISTRY_KEY));
  if (!rows[0]) throw new Error("registry가 비어 있습니다. `pnpm seed`를 먼저 돌리세요.");
  cache = { at: Date.now(), value: rows[0].value as ChainRegistry };
  return cache.value;
}

export async function saveRegistry(value: ChainRegistry) {
  await getDb()
    .insert(schema.registry)
    .values({ key: REGISTRY_KEY, value })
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

/** 준법감시 키(관리 명령의 두 번째 서명, 명부의 KYC 등록) */
export function complianceKeypair(reg: ChainRegistry): Keypair {
  if (!reg.wallets.compliance) throw new Error("준법감시 키가 없습니다. `pnpm seed shared`(prepareProgram)를 먼저 돌리세요.");
  return walletKeypair(reg.wallets.compliance);
}

/** 예전 단일 계약 시절의 기록(KRW·USDC·지갑을 이어 쓰려고) */
export async function loadLegacyRegistry(): Promise<ChainRegistry | null> {
  const rows = await getDb().select().from(schema.registry).where(eq(schema.registry.key, LEGACY_REGISTRY_KEY));
  return (rows[0]?.value as ChainRegistry | undefined) ?? null;
}
