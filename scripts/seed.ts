// 어드민: 미리 놓아 둘 것을 devnet과 DB에 만든다(PRD 9장, docs/DECISIONS.md "시연 숫자").
// 다시 돌려도 이미 있는 것은 건너뛴다.
//   pnpm seed base    — KRW·USDC 토큰, 서버 보관 지갑, 처음 잔액
//   pnpm seed places  — 시연 가게를 카카오에서 찾아 places 표에 넣는다(KAKAO_REST_API_KEY 필요)
//   pnpm seed shared  — 공유 가게의 ITO·풀·값(계약 배포 뒤, onchain-seed.ts)
//   pnpm seed reset-prices — 공유 가게·바스켓 값을 처음 값으로(데모데이 전)
import { pathToFileURL } from "node:url";
import { Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { sql } from "drizzle-orm";

import { connection, explorerTxUrl, sendIxs } from "../app/.server/real/chain/connection";
import { encryptSecret, opsKeypair } from "../app/.server/real/chain/keys";
import { balances, createMintIxs, ensureAtaIx, mintToIxs } from "../app/.server/real/chain/tokens";
import {
  BUNDLE,
  DEMO_WALLET_COUNT,
  JAEMO,
  KRW_DECIMALS,
  SHARED_SHOPS,
  TOKEN_META,
  USDC_DECIMALS,
} from "../app/.server/real/config";
import { flushApiLog } from "../app/.server/api-log";
import { getDb, schema } from "../app/.server/real/db";
import { searchBusanEateries } from "../app/.server/real/kakao";
import {
  type ChainRegistry,
  loadLegacyRegistry,
  loadRegistry,
  pk,
  saveRegistry,
  type StoredWallet,
} from "../app/.server/real/registry";

const newWallet = (): StoredWallet => {
  const kp = Keypair.generate();
  return { address: kp.publicKey.toBase58(), enc: encryptSecret(kp) };
};

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

async function tryLoad(): Promise<ChainRegistry | null> {
  try {
    return await loadRegistry(true);
  } catch {
    return null;
  }
}

export async function base() {
  const ops = opsKeypair();
  const sol = (await connection().getBalance(ops.publicKey)) / LAMPORTS_PER_SOL;
  console.log(`ops ${ops.publicKey.toBase58()} : ${sol} SOL`);
  if (sol < 0.5) throw new Error("ops 지갑 SOL이 모자랍니다(0.5 이상). faucet.solana.com");

  let reg = await tryLoad();
  if (!reg) {
    // 예전 단일 계약 시절의 KRW·USDC·지갑을 그대로 이어 쓴다(관광객 지갑의 잔액이 그대로). 계약 주소와 공유 가게는 새로
    const legacy = await loadLegacyRegistry().catch(() => null);
    if (legacy) {
      reg = { ...legacy, programId: "", registryProgramId: undefined, marketProgramId: undefined, shared: {} };
      await saveRegistry(reg);
      console.log("registry: 예전 기록의 KRW·USDC·지갑을 이어 씀");
    }
  }
  if (!reg) {
    const usdc = await createMintIxs({ ...TOKEN_META.usdc, decimals: USDC_DECIMALS });
    const krw = await createMintIxs({ ...TOKEN_META.krw, decimals: KRW_DECIMALS });
    const s1 = await sendIxs(usdc.ixs, [usdc.mint]);
    console.log("USDC mint", usdc.mint.publicKey.toBase58(), explorerTxUrl(s1));
    const s2 = await sendIxs(krw.ixs, [krw.mint]);
    console.log("KRW mint", krw.mint.publicKey.toBase58(), explorerTxUrl(s2));
    reg = {
      programId: "",
      usdcMint: usdc.mint.publicKey.toBase58(),
      krwMint: krw.mint.publicKey.toBase58(),
      wallets: {
        exchange: newWallet(),
        dbsec: newWallet(),
        shops: Object.fromEntries(
          ["jaemo", ...SHARED_SHOPS.map((s) => s.key)].map((k) => [k, newWallet()]),
        ),
        demo: Array.from({ length: DEMO_WALLET_COUNT }, newWallet),
      },
      shared: {},
    };
    await saveRegistry(reg);
    console.log("registry 저장");
  } else {
    console.log("registry 있음: 토큰과 지갑은 그대로 둔다");
  }

  const usdcMint = pk(reg.usdcMint);
  const krwMint = pk(reg.krwMint);
  const ex = pk(reg.wallets.exchange.address);

  // 환전 지갑: KRW 10억, USDC 100만
  const [exUsdc, exKrw] = await balances(ex, [usdcMint, krwMint]);
  const fund = [
    ...(exKrw < 500_000_000n ? mintToIxs(krwMint, ex, 1_000_000_000n) : []),
    ...(exUsdc < 500_000n * 10n ** 6n ? mintToIxs(usdcMint, ex, 1_000_000n * 10n ** 6n) : []),
  ];
  if (fund.length) console.log("환전 지갑 충전", explorerTxUrl(await sendIxs(fund)));

  // KRW 계정: DB증권, 가게, 시연용 지갑
  const owners = [
    reg.wallets.dbsec.address,
    ...Object.values(reg.wallets.shops).map((w) => w.address),
    ...reg.wallets.demo.map((w) => w.address),
  ].map(pk);
  for (const group of chunk(owners, 6)) {
    await sendIxs(group.map((o) => ensureAtaIx(krwMint, o)));
  }
  console.log("KRW 계정", owners.length, "개 준비");
}

async function seedPlaces() {
  const want = [
    { placeId: JAEMO.placeId, name: JAEMO.name, baseLikes: 0 },
    ...SHARED_SHOPS.map((s) => ({ placeId: s.placeId, name: s.name, baseLikes: s.baseLikes })),
    ...BUNDLE.members.map((m, i) => ({ placeId: m.placeId, name: m.name, baseLikes: [980, 760, 530][i] })),
  ];
  const db = getDb();
  for (const w of want) {
    const found = await searchBusanEateries(w.name, 3);
    const hit = found.find((p) => p.id === w.placeId);
    if (!hit) {
      console.warn(`⚠ 카카오에서 못 찾음: ${w.name} (${w.placeId}) — 후보: ${found.slice(0, 3).map((p) => `${p.name}(${p.id})`).join(", ")}`);
      continue;
    }
    await db
      .insert(schema.places)
      .values({
        id: hit.id,
        name: hit.name,
        category: hit.category,
        address: hit.address,
        roadAddress: hit.roadAddress,
        phone: hit.phone,
        lat: hit.lat,
        lng: hit.lng,
        placeUrl: hit.placeUrl,
        baseLikes: w.baseLikes,
      })
      .onConflictDoUpdate({
        target: schema.places.id,
        set: { baseLikes: sql`excluded.base_likes`, name: sql`excluded.name` },
      });
    console.log(`✓ ${hit.name} · ${hit.category} · ${hit.roadAddress ?? hit.address}`);
  }
}

/** places 표의 가게 중 사진을 아직 안 찾은 곳(image_url이 null)을 카카오 이미지 검색으로 채운다. */
async function seedImages() {
  const { isNull } = await import("drizzle-orm");
  const { fillPlaceImages } = await import("../app/.server/real/service");
  const db = getDb();
  const rows = await db.select().from(schema.places).where(isNull(schema.places.imageUrl));
  console.log("사진 찾을 가게", rows.length, "곳");
  let ok = 0;
  for (const group of chunk(rows, 8)) {
    const done = await fillPlaceImages(group);
    for (const r of done) {
      if (r.imageUrl) ok++;
      console.log(r.imageUrl ? "✓" : r.imageUrl === "" ? "· 없음" : "⚠ 실패", r.name);
    }
  }
  console.log("사진", ok, "곳 채움");
}

/** 사전에 없는 가게의 이름·분류를 AI로 영어·일본어·번체 중국어로 옮겨 채운다(name_i18n이 null인 곳만). */
async function seedNames() {
  const { isNull } = await import("drizzle-orm");
  const { fillPlaceNames } = await import("../app/.server/real/service");
  const rows = await getDb().select().from(schema.places).where(isNull(schema.places.nameI18n));
  const done = await fillPlaceNames(rows);
  for (const r of done) if (r.nameI18n) console.log("✓", r.name, "→", r.nameI18n.en?.name, "/", r.nameI18n.ja?.name, "/", r.nameI18n["zh-TW"]?.name);
  console.log("번역", done.filter((r) => r.nameI18n).length, "/", rows.length, "곳 (나머지는 사전에 있는 시연 가게)");
}

/**
 * pnpm seed cutover — 계약 셋(발행·명부·시장)으로 넘어갈 때 한 번: 모든 참가자의 시연 진행(이재모피자 회차, [다음 단계로] 기록)과
 * 예전 계약에 묶인 기록(청약·배정·마켓 거래·배당)을 지운다. 지갑과 KRW·USDC 잔액, 충전·환전·결제 기록, 좋아요는 그대로.
 * 새 버전을 프로덕션에 올리기 직전에 돌린다.
 */
async function cutover() {
  const { inArray } = await import("drizzle-orm");
  const db = getDb();
  const reset = await db
    .update(schema.sessions)
    .set({ step: 0, running: null, runningSince: null, lastTxs: [], jaemoMint: null, jaemoIto: null, jaemoPool: null, proposedAt: null })
    .returning({ id: schema.sessions.id });
  await db.delete(schema.stepJobs);
  const gone = await db
    .delete(schema.txs)
    .where(inArray(schema.txs.kind, ["subscribe", "allocate", "refund", "trade", "dividend"]))
    .returning({ id: schema.txs.id });
  console.log(`회차 ${reset.length}개를 처음으로, 예전 계약 기록 ${gone.length}건 지움`);
}

// 테스트 하네스(tests/support/harness.ts)가 base()를 가져다 쓰므로, 명령은 이 파일을 직접 돌릴 때만
const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const cmd = isMain ? process.argv[2] : "";
const run = {
  base,
  places: seedPlaces,
  images: seedImages,
  names: seedNames,
  shared: async () => (await import("./onchain-seed")).shared(),
  "reset-prices": async () => (await import("./onchain-seed")).resetPrices(),
  cutover,
}[cmd ?? ""];
if (isMain && !run) {
  console.log("사용법: pnpm seed <base|places|images|names|shared|reset-prices|cutover>");
  process.exit(1);
}
if (isMain)
  run!()
    .then(flushApiLog)
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
