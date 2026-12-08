// 단위 테스트 하네스: 앱의 서버 코드(app/.server/real)를 devnet·Neon 없이, SOL을 쓰지 않고 돌린다.
//  1) LiteSVM 체인: SPL Token·Token-2022·ATA(기본) + 계약 셋(busan_ito·busan_registry·busan_market) + Metaplex Token Metadata
//     (tests/fixtures/*.so: devnet에 배포된 바이너리를 `pnpm fixtures`로 내려받은 것)
//  2) RPC 두 개(주·예비)를 connections()에 끼운다(useConnectionsForTests). 프로덕션의 SOLANA_RPC_URL + 공개 devnet 자리
//  3) PGlite에 앱 스키마를 만들어 getDb()에 끼운다(useDbForTests)
//  4) 시드는 진짜 스크립트 함수로: scripts/seed.ts base()(KRW·USDC 토큰과 이름, 서버 보관 지갑, 처음 잔액)
//     + scripts/onchain-seed.ts prepareProgram()(programId 기록, config 초기화, 시연용 지갑 KRW)
//     + 시연 가게 places 행(카카오 대신 고정값). seedSharedShops()는 onchain-seed.ts의 shared()를 그대로 돌린다.
//
// 앱 모듈이 모듈 안에 캐시를 둔다(program.ts의 Program·KRW 민트, keys.ts의 ops 키, registry.ts의 registry).
// 그래서 하네스는 프로세스(Playwright 워커)마다 하나이고, 테스트 사이를 떼려면 reset()을 쓴다:
// 시드 직후 스냅숏으로 체인을 되돌리고 DB를 비운 뒤 시드 행을 다시 넣는다(주소가 같아 앱의 캐시도 맞다).
//
// spec에서는 이 파일을 가장 먼저 import한다(./test-env가 환경 변수를 테스트 값으로 바꾼다).
import { testOps } from "./test-env";

import { PROGRAM_ID as METADATA_PROGRAM_ID } from "@metaplex-foundation/mpl-token-metadata";
import { type Connection, Keypair, LAMPORTS_PER_SOL, type PublicKey } from "@solana/web3.js";
import { fileURLToPath } from "node:url";

import { sendIxs, useConnectionsForTests } from "../../app/.server/real/chain/connection";
import { opsKeypair } from "../../app/.server/real/chain/keys";
import { mintToIxs } from "../../app/.server/real/chain/tokens";
import {
  BUNDLE,
  DEMO_WALLET_COUNT,
  JAEMO,
  SHARED_SHOPS,
} from "../../app/.server/real/config";
import { getDb, schema, useDbForTests } from "../../app/.server/real/db";
import * as P from "../../app/.server/real/program";
import { type ChainRegistry, loadRegistry, pk, saveRegistry, walletKeypair } from "../../app/.server/real/registry";
import { prepareProgram } from "../../scripts/onchain-seed";
import { base } from "../../scripts/seed";
import { type ChainSnapshot, LiteSvmChain, LiteSvmConnection } from "./litesvm-connection";
import { createPgliteDb, type TestDb } from "./pglite-db";

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

export type SeedWallets = {
  exchange: Keypair;
  dbsec: Keypair;
  shops: Record<string, Keypair>; // jaemo, bonjeon, choryang, kalguksu, samgyetang
  demo: Keypair[];
};

export type Harness = {
  chain: LiteSvmChain;
  /** connections()[0]: 주 RPC */
  rpc: LiteSvmConnection;
  /** connections()[1]: 예비 RPC(프로덕션의 공개 devnet 자리). withRpc가 주 RPC를 포기하면 여기로 온다 */
  fallback: LiteSvmConnection;
  db: TestDb;
  ops: Keypair;
  reg: ChainRegistry;
  wallets: SeedWallets;
  krwMint: PublicKey;
  usdcMint: PublicKey;
  /** 단계별 걸린 시간(ms) */
  timings: Record<string, number>;
  /** 시드 직후 상태로(체인 스냅숏 + DB 비우고 시드 행 다시). 오류 주입과 호출 수도 지운다 */
  reset(): Promise<void>;
  /**
   * 공유 가게(본전·초량 상장, 칼국수 청약 중, 호떡 바스켓)를 onchain-seed.ts의 shared()로 만든다. 한 번만 돈다.
   * 부른 때의 상태가 이후 reset()의 기준이 되므로 reset() 직후나 beforeAll에서 부른다.
   */
  seedSharedShops(): Promise<void>;
  /** waitUntil(응답 뒤 작업, 예: prepareJaemo)로 넘긴 일이 모두 끝날 때까지 기다린다 */
  drainBackground(): Promise<void>;
  /** ops가 KRW를 찍어 준다(ATA도 만든다) */
  fundKrw(owner: PublicKey, amount: bigint): Promise<string>;
};

export type HarnessOptions = {
  /** 블록 하나의 길이(ms, 기본 400). 처음 부팅 때만 쓴다 */
  slotMs?: number;
  /** 공유 가게까지 시드한다(onchain-seed.ts shared()) */
  sharedShops?: boolean;
};

let booted: Promise<Harness> | null = null;

/** 프로세스에 하나. 두 번째부터는 같은 하네스를 준다(옵션은 더하는 것만: sharedShops). */
export async function bootHarness(opts: HarnessOptions = {}): Promise<Harness> {
  booted ??= boot(opts);
  const h = await booted;
  if (opts.sharedShops) await h.seedSharedShops();
  return h;
}

// ─── waitUntil 잡기 ────────────────────────────────────────────
// @vercel/functions의 waitUntil은 Vercel 밖에서 아무것도 안 한다. 요청 컨텍스트를 흉내 내 약속을 모아 둔다.
const background = new Set<Promise<unknown>>();
function captureWaitUntil() {
  (globalThis as unknown as Record<symbol, unknown>)[Symbol.for("@vercel/request-context")] = {
    get: () => ({
      waitUntil: (p: Promise<unknown>) => {
        background.add(p);
        p.catch(() => {}).finally(() => background.delete(p));
      },
    }),
  };
}

// ─── 시드 ────────────────────────────────────────────────────

/** 시연 가게(scripts/seed.ts places). 카카오 대신 고정값: 주소·좌표는 가짜다 */
function placeRows() {
  return [
    { id: JAEMO.placeId, name: JAEMO.name, category: JAEMO.category, baseLikes: 0 },
    ...SHARED_SHOPS.map((s) => ({ id: s.placeId, name: s.name, category: s.category, baseLikes: s.baseLikes })),
    ...BUNDLE.members.map((m, i) => ({ id: m.placeId, name: m.name, category: "호떡", baseLikes: [980, 760, 530][i] ?? 0 })),
  ].map((p, i) => ({ ...p, address: "부산광역시(테스트 고정값)", lat: 35.1 + i * 0.001, lng: 129.03 + i * 0.001 }));
}

async function seedDbRows(reg: ChainRegistry) {
  await saveRegistry(reg);
  await getDb().insert(schema.places).values(placeRows()).onConflictDoNothing();
}

// ─── 부팅 ────────────────────────────────────────────────────

async function boot(opts: HarnessOptions): Promise<Harness> {
  const timings: Record<string, number> = {};
  let last = performance.now();
  const lap = (label: string) => {
    const now = performance.now();
    timings[label] = Math.round(now - last);
    last = now;
  };

  const chain = LiteSvmChain.create({
    slotMs: opts.slotMs,
    programs: [
      { programId: P.programId(), path: fixture("busan_ito.so") },
      { programId: P.registryProgramId(), path: fixture("busan_registry.so") },
      { programId: P.marketProgramId(), path: fixture("busan_market.so") },
      { programId: METADATA_PROGRAM_ID, path: fixture("mpl_token_metadata.so") },
    ],
  });
  const rpc = new LiteSvmConnection(chain, "primary");
  const fallback = new LiteSvmConnection(chain, "fallback");
  useConnectionsForTests([rpc, fallback] as unknown as Connection[]);
  lap("chain");

  const db = await createPgliteDb();
  useDbForTests(db.db);
  lap("db");

  const ops = opsKeypair();
  if (!ops.publicKey.equals(testOps.publicKey)) {
    throw new Error("ops 키가 하네스보다 먼저 읽혔습니다(진짜 키일 수 있음). spec에서 tests/support/harness를 가장 먼저 import하세요");
  }
  chain.airdrop(ops.publicKey, 10_000n * BigInt(LAMPORTS_PER_SOL)); // LiteSVM 금고는 100만 SOL
  captureWaitUntil();

  // 시드는 진짜 스크립트의 함수로: scripts/seed.ts base()(KRW·USDC 토큰과 이름, 서버 보관 지갑, 처음 잔액)
  // + scripts/onchain-seed.ts prepareProgram()(programId, config 초기화, 시연용 지갑 KRW)
  if (await P.configExists()) {
    throw new Error("새 LiteSVM인데 config가 이미 있습니다. program.ts가 하네스보다 먼저 다른 연결로 만들어졌을 수 있습니다");
  }
  await base();
  let reg = await loadRegistry(true);
  await seedDbRows(reg);
  lap("seedBase");
  await prepareProgram(reg);
  reg = await loadRegistry(true);
  lap("seedProgram");
  const wallets: SeedWallets = {
    exchange: walletKeypair(reg.wallets.exchange),
    dbsec: walletKeypair(reg.wallets.dbsec),
    shops: Object.fromEntries(Object.entries(reg.wallets.shops).map(([k, w]) => [k, walletKeypair(w)])),
    demo: reg.wallets.demo.map(walletKeypair),
  };

  let snap: { chain: ChainSnapshot; reg: ChainRegistry } = { chain: chain.snapshot(), reg: structuredClone(reg) };
  let sharedSeeded = false;

  const h: Harness = {
    chain,
    rpc,
    fallback,
    db,
    ops,
    reg,
    wallets,
    krwMint: pk(reg.krwMint),
    usdcMint: pk(reg.usdcMint),
    timings,
    async reset() {
      await h.drainBackground();
      chain.restore(snap.chain);
      rpc.reset();
      fallback.reset();
      const tables = await db.client.query<{ tablename: string }>("select tablename from pg_tables where schemaname = 'public'");
      await db.client.exec(`truncate ${tables.rows.map((r) => `"${r.tablename}"`).join(", ")} restart identity`);
      reg = structuredClone(snap.reg);
      h.reg = reg;
      await seedDbRows(reg);
    },
    async seedSharedShops() {
      if (sharedSeeded) return;
      const t = performance.now();
      const { shared } = await import("../../scripts/onchain-seed");
      await shared();
      reg = await loadRegistry(true);
      h.reg = reg;
      snap = { chain: chain.snapshot(), reg: structuredClone(reg) };
      sharedSeeded = true;
      timings.seedSharedShops = Math.round(performance.now() - t);
    },
    async drainBackground() {
      while (background.size) await Promise.allSettled([...background]);
    },
    fundKrw: (owner, amount) => sendIxs(mintToIxs(pk(reg.krwMint), owner, amount)),
  };
  return h;
}
