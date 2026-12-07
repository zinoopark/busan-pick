// 단위 테스트 하네스: 앱의 서버 코드(app/.server/real)를 devnet·Neon 없이, SOL을 쓰지 않고 돌린다.
//  1) LiteSVM 체인: SPL Token·Token-2022·ATA(기본) + busan_pick + Metaplex Token Metadata
//     (tests/fixtures/*.so: devnet에 배포된 바이너리를 `pnpm fixtures`로 내려받은 것)
//  2) RPC 두 개(주·예비)를 connections()에 끼운다(useConnectionsForTests). 프로덕션의 SOLANA_RPC_URL + 공개 devnet 자리
//  3) PGlite에 앱 스키마를 만들어 getDb()에 끼운다(useDbForTests)
//  4) 시드를 앱 함수로: scripts/seed.ts base(KRW·USDC 토큰과 이름, 서버 보관 지갑, 처음 잔액)
//     + scripts/onchain-seed.ts shared의 앞부분(programId 기록, config 초기화, 시연용 지갑 KRW)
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
import { encryptSecret, opsKeypair } from "../../app/.server/real/chain/keys";
import { balances, createMintIxs, ensureAtaIx, mintToIxs } from "../../app/.server/real/chain/tokens";
import {
  BUNDLE,
  DEMO_WALLET_COUNT,
  JAEMO,
  KRW_DECIMALS,
  SHARED_SHOPS,
  TOKEN_META,
  USDC_DECIMALS,
} from "../../app/.server/real/config";
import { getDb, schema, useDbForTests } from "../../app/.server/real/db";
import * as P from "../../app/.server/real/program";
import { type ChainRegistry, loadRegistry, pk, saveRegistry, type StoredWallet } from "../../app/.server/real/registry";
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

const stored = (k: Keypair): StoredWallet => ({ address: k.publicKey.toBase58(), enc: encryptSecret(k) });

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

async function seedDbRows(reg: ChainRegistry) {
  await saveRegistry(reg);
  await getDb().insert(schema.places).values(placeRows()).onConflictDoNothing();
}

/** scripts/seed.ts base()와 같은 순서·같은 양 */
async function seedBase(wallets: SeedWallets): Promise<ChainRegistry> {
  const usdc = await createMintIxs({ ...TOKEN_META.usdc, decimals: USDC_DECIMALS });
  const krw = await createMintIxs({ ...TOKEN_META.krw, decimals: KRW_DECIMALS });
  await sendIxs(usdc.ixs, [usdc.mint]);
  await sendIxs(krw.ixs, [krw.mint]);
  const reg: ChainRegistry = {
    programId: "",
    usdcMint: usdc.mint.publicKey.toBase58(),
    krwMint: krw.mint.publicKey.toBase58(),
    wallets: {
      exchange: stored(wallets.exchange),
      dbsec: stored(wallets.dbsec),
      shops: Object.fromEntries(Object.entries(wallets.shops).map(([k, w]) => [k, stored(w)])),
      demo: wallets.demo.map(stored),
    },
    shared: {},
  };
  await seedDbRows(reg);

  const usdcMint = pk(reg.usdcMint);
  const krwMint = pk(reg.krwMint);
  const ex = wallets.exchange.publicKey;
  // 환전 지갑: KRW 10억, USDC 100만
  await sendIxs([...mintToIxs(krwMint, ex, 1_000_000_000n), ...mintToIxs(usdcMint, ex, 1_000_000n * 10n ** 6n)]);
  // KRW 계정: DB증권, 가게, 시연용 지갑
  const owners = [wallets.dbsec, ...Object.values(wallets.shops), ...wallets.demo].map((k) => k.publicKey);
  for (const group of chunk(owners, 6)) await sendIxs(group.map((o) => ensureAtaIx(krwMint, o)));
  return reg;
}

/** scripts/onchain-seed.ts shared()의 앞부분: programId 기록, config 초기화, 시연용 지갑 KRW(ensureDemoKrw) */
async function seedProgram(reg: ChainRegistry) {
  reg.programId = P.programId().toBase58();
  await saveRegistry(reg);
  if (await P.configExists()) {
    throw new Error("새 LiteSVM인데 config가 이미 있습니다. program.ts가 하네스보다 먼저 다른 연결로 만들어졌을 수 있습니다");
  }
  await sendIxs([await P.ixInitialize(pk(reg.krwMint))]);
  const krw = pk(reg.krwMint);
  const owners = reg.wallets.demo.map((w) => pk(w.address));
  const bals = await Promise.all(owners.map((o) => balances(o, [krw]).then((b) => b[0])));
  const short = owners.filter((_, i) => bals[i] < 1_000_000_000n);
  for (const group of chunk(short, 5)) await sendIxs(group.flatMap((o) => mintToIxs(krw, o, 10_000_000_000n)));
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
      { programId: P.programId(), path: fixture("busan_pick.so") },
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

  const wallets: SeedWallets = {
    exchange: Keypair.generate(),
    dbsec: Keypair.generate(),
    shops: Object.fromEntries(["jaemo", ...SHARED_SHOPS.map((s) => s.key)].map((k) => [k, Keypair.generate()])),
    demo: Array.from({ length: DEMO_WALLET_COUNT }, () => Keypair.generate()),
  };
  let reg = await seedBase(wallets);
  lap("seedBase");
  await seedProgram(reg);
  lap("seedProgram");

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
