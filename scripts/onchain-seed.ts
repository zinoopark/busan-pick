// pnpm seed shared — 계약으로 공유 가게를 미리 놓아 둔다(PRD 9장).
//  - 본전돼지국밥(가게 직접), 초량밀면(DB증권 대여): ITO 한 바퀴 → 상장 → 값 만들기
//  - 해운대31cm해물칼국수: 일반 청약 64%에서 멈춤(청약 버튼은 화면에서 막음)
//  - 씨앗호떡 바스켓: DB증권이 만든 묶음 상품, 기준가 10,000 풀 → 값 만들기
import { Keypair, type PublicKey } from "@solana/web3.js";

import { explorerTxUrl, pool, sendIxs } from "../app/.server/real/chain/connection";
import { opsKeypair } from "../app/.server/real/chain/keys";
import { balances, createMintIxs, ensureAtaIx, mintToIxs } from "../app/.server/real/chain/tokens";
import { BUNDLE, SHARED_ITO, SHARED_SHOPS, SHARE_DECIMALS } from "../app/.server/real/config";
import * as P from "../app/.server/real/program";
import { loadRegistry, pk, saveRegistry, walletKeypair, type ChainRegistry } from "../app/.server/real/registry";

const log = (...a: unknown[]) => console.log(...a);

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** 풀 값을 target으로: 공급 토큰 수 x' = sqrt(k / target) 이 되도록 산다 */
function buyToReach(share: number, krw: number, target: number) {
  return Math.max(0, Math.round(share - Math.sqrt((share * krw) / target)));
}

async function ensureDemoKrw(reg: ChainRegistry) {
  const krw = pk(reg.krwMint);
  const owners = reg.wallets.demo.map((w) => pk(w.address));
  const bals = await Promise.all(owners.map((o) => balances(o, [krw]).then((b) => b[0])));
  const short = owners.filter((_, i) => bals[i] < 1_000_000_000n);
  for (const group of chunk(short, 5)) await sendIxs(group.flatMap((o) => mintToIxs(krw, o, 10_000_000_000n)));
  log(`시연용 지갑 KRW: ${short.length}개 채움`);
}

async function newShareMint(name: string, symbol: string) {
  const mintKp = Keypair.generate();
  const { ixs } = await createMintIxs({ name, symbol, decimals: SHARE_DECIMALS, mint: mintKp, handOverTo: P.itoPda(mintKp.publicKey) });
  log(`  토큰 ${symbol}`, explorerTxUrl(await sendIxs(ixs, [mintKp])));
  return mintKp.publicKey;
}

async function subscribeAll(mint: PublicKey, reg: ChainRegistry, total: number, phase: P.PhaseNum) {
  const demo = reg.wallets.demo.map(walletKeypair);
  const base = Math.floor(total / demo.length);
  const plan = demo.map((k, i) => ({ k, qty: i === demo.length - 1 ? total - base * (demo.length - 1) : base }));
  await pool(chunk(plan, 3), 3, async (group) =>
    sendIxs(await Promise.all(group.map((g) => P.ixSubscribe(mint, g.k.publicKey, g.qty, phase))), group.map((g) => g.k)),
  );
}

async function fullIto(reg: ChainRegistry, key: "bonjeon" | "choryang") {
  const shop = SHARED_SHOPS.find((s) => s.key === key)!;
  log(`■ ${shop.name}`);
  const shopKp = walletKeypair(reg.wallets.shops[key]);
  const lpKp = shop.liquidity === "lending" ? walletKeypair(reg.wallets.dbsec) : shopKp;
  const mint = await newShareMint(shop.tokenName, shop.symbol);
  await sendIxs([await P.ixCreateIto({ shareMint: mint, shop: shopKp.publicKey, lpProvider: lpKp.publicKey, ...SHARED_ITO, minRaiseBps: SHARED_ITO.minRaiseBps })]);
  await sendIxs([await P.ixAdvance(mint)]); // 우선 → 일반 (우선 청약 없음)
  await subscribeAll(mint, reg, SHARED_ITO.offerQty, P.PHASE.general);
  await sendIxs([await P.ixAdvance(mint)]); // 일반 → 배정
  const owners = reg.wallets.demo.map((w) => pk(w.address));
  await pool(chunk(owners, 3), 3, async (group) =>
    sendIxs([...group.map((o) => ensureAtaIx(mint, o)), ...(await Promise.all(group.map((o) => P.ixSettle(mint, o, P.PHASE.general))))]),
  );
  const krw = pk(reg.krwMint);
  await sendIxs([ensureAtaIx(mint, lpKp.publicKey), ensureAtaIx(krw, lpKp.publicKey), ensureAtaIx(krw, shopKp.publicKey), await P.ixList(mint, lpKp.publicKey, shopKp.publicKey)]);
  log("  상장", explorerTxUrl(await sendIxs([await P.ixCreatePool(mint, lpKp.publicKey, SHARED_ITO.liquidityQty, SHARED_ITO.liquidityQty * SHARED_ITO.price)], [lpKp])));
  const qty = buyToReach(SHARED_ITO.liquidityQty, SHARED_ITO.liquidityQty * SHARED_ITO.price, shop.targetPrice!);
  const buyer = walletKeypair(reg.wallets.demo[0]);
  if (qty > 0) {
    log(`  값 만들기: ${qty}개 매수 → 약 ${shop.targetPrice}`, explorerTxUrl(
      await sendIxs([ensureAtaIx(mint, buyer.publicKey), await P.ixSwap({ shareMint: mint, user: buyer.publicKey, krwToShare: true, exactOut: true, amount: qty, limit: 100_000_000 })], [buyer]),
    ));
  }
  reg.shared[key] = { mint: mint.toBase58(), pool: P.poolPda(mint).toBase58(), ito: P.itoPda(mint).toBase58() };
  await saveRegistry(reg);
}

async function kalguksu(reg: ChainRegistry) {
  const shop = SHARED_SHOPS.find((s) => s.key === "kalguksu")!;
  log(`■ ${shop.name}`);
  const shopKp = walletKeypair(reg.wallets.shops.kalguksu);
  const mint = await newShareMint(shop.tokenName, shop.symbol);
  await sendIxs([await P.ixCreateIto({ shareMint: mint, shop: shopKp.publicKey, lpProvider: shopKp.publicKey, ...SHARED_ITO, minRaiseBps: SHARED_ITO.minRaiseBps })]);
  await sendIxs([await P.ixAdvance(mint)]);
  await subscribeAll(mint, reg, Math.round((SHARED_ITO.offerQty * shop.subscribedPct!) / 100), P.PHASE.general);
  reg.shared.kalguksu = { mint: mint.toBase58(), ito: P.itoPda(mint).toBase58() };
  await saveRegistry(reg);
  log("  일반 청약", `${shop.subscribedPct}%`);
}

async function hotteok(reg: ChainRegistry) {
  log(`■ ${BUNDLE.name}`);
  const dbsec = walletKeypair(reg.wallets.dbsec);
  const krw = pk(reg.krwMint);
  const { mint: mintKp, ixs } = await createMintIxs({ name: BUNDLE.tokenName, symbol: BUNDLE.symbol, decimals: SHARE_DECIMALS });
  await sendIxs(ixs, [mintKp]);
  const mint = mintKp.publicKey;
  const poolShare = 10_000;
  await sendIxs([...mintToIxs(mint, dbsec.publicKey, BigInt(poolShare)), ...mintToIxs(krw, dbsec.publicKey, BigInt(poolShare * BUNDLE.basePrice))]);
  log("  DB증권 풀", explorerTxUrl(await sendIxs([await P.ixCreatePool(mint, dbsec.publicKey, poolShare, poolShare * BUNDLE.basePrice)], [dbsec])));
  const qty = buyToReach(poolShare, poolShare * BUNDLE.basePrice, BUNDLE.targetPrice);
  const buyer = walletKeypair(reg.wallets.demo[1]);
  await sendIxs([ensureAtaIx(mint, buyer.publicKey), await P.ixSwap({ shareMint: mint, user: buyer.publicKey, krwToShare: true, exactOut: true, amount: qty, limit: 100_000_000 })], [buyer]);
  log(`  값 만들기: ${qty}개 매수 → 약 ${BUNDLE.targetPrice}`);
  reg.shared.hotteok = { mint: mint.toBase58(), pool: P.poolPda(mint).toBase58() };
  await saveRegistry(reg);
}

/**
 * pnpm seed reset-prices — 공유 가게(본전·초량)와 씨앗호떡 바스켓의 값을 처음 값(config의 targetPrice)으로 되돌린다.
 * 시연과 테스트에서 사고판 만큼 값이 움직이므로 데모데이 전에 쓴다. 시연용 지갑이 풀과 거래해서 맞춘다.
 */
export async function resetPrices() {
  const { amountInForOut, amountOutForIn } = await import("../app/.server/real/onchain");
  const reg = await loadRegistry(true);
  const targets = [
    ...SHARED_SHOPS.filter((s) => s.state === "trading").map((s) => ({ name: s.tokenName, key: s.key as "bonjeon" | "choryang", target: s.targetPrice! })),
    { name: BUNDLE.name, key: "hotteok" as const, target: BUNDLE.targetPrice },
  ];
  const trader = walletKeypair(reg.wallets.demo[0]);
  const krw = pk(reg.krwMint);
  for (const t of targets) {
    const m = reg.shared[t.key];
    if (!m) continue;
    const mint = pk(m.mint);
    const [r] = await P.fetchReserves([mint]);
    if (!r) continue;
    const price = r.krw / r.share;
    const gap = (price - t.target) / t.target;
    if (Math.abs(gap) < 0.001) {
      log(`■ ${t.name}: ${Math.round(price).toLocaleString()}원, 그대로`);
      continue;
    }
    // 목표 값에 가장 가까워지는 수량을 이분 탐색
    const after = (q: number) =>
      gap > 0
        ? (r.krw - amountOutForIn(q, r.share, r.krw)) / (r.share + q) // 팔아서 내린다
        : (r.krw + amountInForOut(q, r.krw, r.share)) / (r.share - q); // 사서 올린다
    let lo = 0;
    let hi = gap > 0 ? r.share : r.share - 1;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (gap > 0 ? after(mid) > t.target : after(mid) < t.target) lo = mid;
      else hi = mid;
    }
    const qty = Math.abs(after(lo) - t.target) <= Math.abs(after(hi) - t.target) ? lo : hi;
    if (qty === 0) continue;
    const ixs = [ensureAtaIx(mint, trader.publicKey), ensureAtaIx(krw, trader.publicKey)];
    if (gap > 0) {
      // 팔 토큰이 모자라면(바스켓은 ops가 발행 권한을 가짐) 채운다
      const [held] = await balances(trader.publicKey, [mint]);
      if (held < BigInt(qty)) {
        if (t.key !== "hotteok") throw new Error(`${t.name}: 팔 토큰이 모자랍니다(${held} < ${qty})`);
        ixs.push(...mintToIxs(mint, trader.publicKey, BigInt(qty) - held));
      }
      ixs.push(await P.ixSwap({ shareMint: mint, user: trader.publicKey, krwToShare: false, exactOut: false, amount: qty, limit: 0 }));
    } else {
      ixs.push(await P.ixSwap({ shareMint: mint, user: trader.publicKey, krwToShare: true, exactOut: true, amount: qty, limit: 10_000_000_000 }));
    }
    const sig = await sendIxs(ixs, [trader]);
    const [r2] = await P.fetchReserves([mint]);
    log(`■ ${t.name}: ${Math.round(price).toLocaleString()}원 → ${Math.round(r2!.krw / r2!.share).toLocaleString()}원 (목표 ${t.target.toLocaleString()}, ${gap > 0 ? "팖" : "삼"} ${qty}개)`, explorerTxUrl(sig));
  }
}

export async function shared() {
  const reg = await loadRegistry(true);
  const ops = opsKeypair();
  if (!reg.programId) {
    reg.programId = P.programId().toBase58();
    await saveRegistry(reg);
  }
  if (!(await P.configExists())) {
    log("config 초기화", explorerTxUrl(await sendIxs([await P.ixInitialize(pk(reg.krwMint))])));
  }
  log("ops", ops.publicKey.toBase58());
  await ensureDemoKrw(reg);
  if (!reg.shared.bonjeon) await fullIto(reg, "bonjeon");
  if (!reg.shared.choryang) await fullIto(reg, "choryang");
  if (!reg.shared.kalguksu) await kalguksu(reg);
  if (!reg.shared.hotteok) await hotteok(reg);
  log("공유 가게 준비 끝");
}
