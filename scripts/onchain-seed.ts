// pnpm seed shared — 계약 셋(발행·명부·시장)으로 공유 가게를 미리 놓아 둔다(PRD 9장).
//  - 본전돼지국밥(가게 직접), 초량밀면(DB증권 대여): ITO 한 바퀴 → 상장 → 값 만들기
//  - 해운대31cm해물칼국수: 일반 청약 64%에서 멈춤(청약 버튼은 화면에서 막음)
//  - 씨앗호떡 바스켓: DB증권이 만든 묶음 상품, 기준가 10,000 풀 → 값 만들기
// ITO 진행은 app/.server/real/ito.ts, 값 맞추기는 app/.server/real/amm.ts(tradeToReach)를 쓴다.
import { Keypair, type PublicKey } from "@solana/web3.js";

import { tradeToReach } from "../app/.server/real/amm";
import { explorerTxUrl, sendIxs } from "../app/.server/real/chain/connection";
import { encryptSecret, opsKeypair } from "../app/.server/real/chain/keys";
import { balances, createShareMintIxs, ensureAtaIx, mintToIxs, shareAta, shareMintToIx } from "../app/.server/real/chain/tokens";
import { sendUnits } from "../app/.server/real/chain/units";
import { BUNDLE, SHARED_ITO, SHARED_SHOPS, type SharedShop } from "../app/.server/real/config";
import * as ito from "../app/.server/real/ito";
import * as P from "../app/.server/real/program";
import {
  complianceKeypair,
  loadRegistry,
  pk,
  saveRegistry,
  walletKeypair,
  type ChainRegistry,
  type StoredWallet,
} from "../app/.server/real/registry";

const log = (...a: unknown[]) => console.log(...a);

async function ensureDemoKrw(reg: ChainRegistry) {
  const krw = pk(reg.krwMint);
  const owners = reg.wallets.demo.map((w) => pk(w.address));
  const bals = await Promise.all(owners.map((o) => balances(o, [krw]).then((b) => b[0])));
  const short = owners.filter((_, i) => bals[i] < 1_000_000_000n);
  await sendUnits(short.map((o) => ({ key: `topup:${o.toBase58()}`, ixs: mintToIxs(krw, o, 10_000_000_000n) })));
  log(`시연용 지갑 KRW: ${short.length}개 채움`);
}

/** 공고를 열고, 우선 기간은 대상 없이 마감한 뒤 시연용 지갑들이 일반 청약(total을 주면 그만큼, 아니면 남은 물량 모두) */
async function openAndFill(reg: ChainRegistry, shop: SharedShop, lp: PublicKey, total?: number): Promise<PublicKey> {
  const mint = Keypair.generate();
  const compliance = complianceKeypair(reg);
  const u = await ito.openUnits({
    mint,
    name: shop.tokenName,
    symbol: shop.symbol,
    shop: pk(reg.wallets.shops[shop.key].address),
    lpProvider: lp,
    terms: SHARED_ITO,
    compliance,
  });
  log(`  토큰 ${shop.symbol}·공고`, explorerTxUrl((await sendUnits([u.open], { first: u.mint })).get(u.open.key)!));
  await sendUnits([u.pool, ...(await ito.holdingUnits(mint.publicKey, [lp]))]);
  const fill = await ito.generalFill(mint.publicKey, reg.wallets.demo.map(walletKeypair), compliance, { total });
  await sendUnits(fill.units, { first: fill.close });
  return mint.publicKey;
}

/** 풀 값을 target에 가장 가깝게: trader가 풀과 사고판다(수수료까지 넣은 정확한 식). canMint면 팔 토큰이 모자랄 때 ops가 찍어 준다(바스켓) */
async function moveTo(reg: ChainRegistry, mint: PublicKey, target: number, trader: Keypair, canMint = false) {
  const [r] = await P.fetchReserves([mint]);
  if (!r) throw new Error("풀이 없습니다");
  const before = r.krw / r.share;
  const t = tradeToReach(target, r);
  if (t.qty === 0 || Math.abs(before - target) / target < 0.001) return { before, after: before, qty: 0 as number, side: t.side, sig: null };
  const krw = pk(reg.krwMint);
  await sendUnits(await ito.holdingUnits(mint, [trader.publicKey]));
  const ixs = [ensureAtaIx(krw, trader.publicKey)];
  if (t.side === "sell") {
    const [held] = await balances(trader.publicKey, [mint]);
    if (held < BigInt(t.qty)) {
      if (!canMint) throw new Error(`팔 토큰이 모자랍니다(${held} < ${t.qty})`);
      // 묶음 상품: 민트 권한자(ops)가 찍고 명부에 적는다
      const more = BigInt(t.qty) - held;
      ixs.push(shareMintToIx(mint, trader.publicKey, opsKeypair().publicKey, more));
      ixs.push(await P.ixRecordMint(mint, opsKeypair().publicKey, shareAta(mint, trader.publicKey), Number(more)));
    }
    ixs.push(await P.ixSwap({ shareMint: mint, user: trader.publicKey, krwToShare: false, exactOut: false, amount: t.qty, limit: 0 }));
  } else {
    ixs.push(await P.ixSwap({ shareMint: mint, user: trader.publicKey, krwToShare: true, exactOut: true, amount: t.qty, limit: 10_000_000_000 }));
  }
  const sig = await sendIxs(ixs, [trader]);
  const [r2] = await P.fetchReserves([mint]);
  return { before, after: r2!.krw / r2!.share, qty: t.qty, side: t.side, sig };
}

async function fullIto(reg: ChainRegistry, key: "bonjeon" | "choryang") {
  const shop = SHARED_SHOPS.find((s) => s.key === key)!;
  log(`■ ${shop.name}`);
  const shopKp = walletKeypair(reg.wallets.shops[key]);
  const lpKp = shop.liquidity === "lending" ? walletKeypair(reg.wallets.dbsec) : shopKp;
  const mint = await openAndFill(reg, shop, lpKp.publicKey);
  const compliance = complianceKeypair(reg);
  const round = await ito.settleAll(mint, reg.wallets.demo.map((w) => pk(w.address)), compliance);
  const krwMint = pk(reg.krwMint);
  await sendUnits(await ito.listPrepUnits(mint, { lp: lpKp.publicKey, shop: shopKp.publicKey, krwMint }));
  const list = await ito.listUnit(mint, round.ito, { lp: lpKp, shop: shopKp.publicKey, krwMint, compliance });
  const sigs = await sendUnits(round.units, { first: round.close, last: list });
  log("  배정·상장", explorerTxUrl(sigs.get("list")!));
  const m = await moveTo(reg, mint, shop.targetPrice!, walletKeypair(reg.wallets.demo[0]));
  log(`  값 만들기: ${m.qty}개 매수 → ${Math.round(m.after).toLocaleString()}`, m.sig ? explorerTxUrl(m.sig) : "");
  reg.shared[key] = { mint: mint.toBase58(), pool: P.poolPda(mint).toBase58(), ito: P.itoPda(mint).toBase58() };
  await saveRegistry(reg);
}

async function kalguksu(reg: ChainRegistry) {
  const shop = SHARED_SHOPS.find((s) => s.key === "kalguksu")!;
  log(`■ ${shop.name}`);
  const shopKp = walletKeypair(reg.wallets.shops.kalguksu);
  const mint = await openAndFill(reg, shop, shopKp.publicKey, Math.round((SHARED_ITO.offerQty * shop.subscribedPct!) / 100));
  reg.shared.kalguksu = { mint: mint.toBase58(), ito: P.itoPda(mint).toBase58() };
  await saveRegistry(reg);
  log("  일반 청약", `${shop.subscribedPct}%`);
}

async function hotteok(reg: ChainRegistry) {
  log(`■ ${BUNDLE.name}`);
  const dbsec = walletKeypair(reg.wallets.dbsec);
  const krw = pk(reg.krwMint);
  const ops = opsKeypair().publicKey;
  const compliance = complianceKeypair(reg);
  // 묶음 상품: DB증권이 발행(민트 권한은 ops = DB증권 운영, 배당을 내는 발행사는 DB증권 지갑)
  const { mint: mintKp, ixs } = await createShareMintIxs({ name: BUNDLE.tokenName, symbol: BUNDLE.symbol, hookProgram: P.registryProgramId() });
  await sendIxs(ixs, [mintKp]);
  const mint = mintKp.publicKey;
  await sendIxs([await P.ixRegisterSecurity(mint, ops, dbsec.publicKey)]);
  await sendUnits([await ito.poolUnit(mint, dbsec.publicKey, compliance), ...(await ito.holdingUnits(mint, [dbsec.publicKey]))]);
  const poolShare = 10_000;
  await sendIxs([
    shareMintToIx(mint, dbsec.publicKey, ops, BigInt(poolShare)),
    await P.ixRecordMint(mint, ops, shareAta(mint, dbsec.publicKey), poolShare),
    ...mintToIxs(krw, dbsec.publicKey, BigInt(poolShare * BUNDLE.basePrice)),
  ]);
  log("  DB증권 풀", explorerTxUrl(await sendIxs([await P.ixSeedLiquidity(mint, dbsec.publicKey, poolShare, poolShare * BUNDLE.basePrice)], [dbsec])));
  const m = await moveTo(reg, mint, BUNDLE.targetPrice, walletKeypair(reg.wallets.demo[1]));
  log(`  값 만들기: ${m.qty}개 매수 → ${Math.round(m.after).toLocaleString()}`);
  reg.shared.hotteok = { mint: mint.toBase58(), pool: P.poolPda(mint).toBase58() };
  await saveRegistry(reg);
}

/**
 * pnpm seed reset-prices — 공유 가게(본전·초량)와 씨앗호떡 바스켓의 값을 처음 값(config의 targetPrice)으로 되돌린다.
 * 시연과 테스트에서 사고판 만큼 값이 움직이므로 데모데이 전에 쓴다. 시연용 지갑이 풀과 거래해서 맞춘다.
 */
export async function resetPrices() {
  const reg = await loadRegistry(true);
  const targets = [
    ...SHARED_SHOPS.filter((s) => s.state === "trading").map((s) => ({ name: s.tokenName, key: s.key as "bonjeon" | "choryang", target: s.targetPrice! })),
    { name: BUNDLE.name, key: "hotteok" as const, target: BUNDLE.targetPrice },
  ];
  const trader = walletKeypair(reg.wallets.demo[0]);
  for (const t of targets) {
    const m = reg.shared[t.key];
    if (!m) continue;
    const r = await moveTo(reg, pk(m.mint), t.target, trader, t.key === "hotteok");
    if (!r.sig) {
      log(`■ ${t.name}: ${Math.round(r.before).toLocaleString()}원, 그대로`);
      continue;
    }
    log(
      `■ ${t.name}: ${Math.round(r.before).toLocaleString()}원 → ${Math.round(r.after).toLocaleString()}원 (목표 ${t.target.toLocaleString()}, ${r.side === "sell" ? "팖" : "삼"} ${r.qty}개)`,
      explorerTxUrl(r.sig),
    );
  }
}

const newWallet = (): StoredWallet => {
  const kp = Keypair.generate();
  return { address: kp.publicKey.toBase58(), enc: encryptSecret(kp) };
};

/**
 * 계약 준비: registry에 프로그램 주소와 관리자 키(준법감시·비상용), 세 프로그램 설정, 미리 둔 지갑들의 KYC(명부 투자자),
 * 시연용 지갑 KRW. 테스트 하네스도 이것을 쓴다.
 */
export async function prepareProgram(reg: ChainRegistry) {
  if (!reg.programId || !reg.wallets.compliance || !reg.wallets.cold) {
    reg.programId = P.programId().toBase58();
    reg.registryProgramId = P.registryProgramId().toBase58();
    reg.marketProgramId = P.marketProgramId().toBase58();
    reg.wallets.compliance ??= newWallet();
    reg.wallets.cold ??= newWallet();
    await saveRegistry(reg);
  }
  const compliance = complianceKeypair(reg);
  P.setKrwMint(pk(reg.krwMint));
  if (!(await P.configExists())) {
    const ixs = await P.ixsInitialize({ krw: pk(reg.krwMint), compliance: compliance.publicKey, cold: pk(reg.wallets.cold!.address) });
    log("설정 초기화(발행·명부·시장)", explorerTxUrl(await sendIxs(ixs)));
  }
  // KYC: DB증권, 가게, 시연용 지갑(가게 토큰을 갖는 쪽)
  const investors = [reg.wallets.dbsec, ...Object.values(reg.wallets.shops), ...reg.wallets.demo].map((w) => pk(w.address));
  const kyc = await ito.kycUnits(investors, compliance);
  if (kyc.length) {
    await sendUnits(kyc);
    log(`KYC 투자자 ${kyc.length}명 등록`);
  }
  await ensureDemoKrw(reg);
}

export async function shared() {
  const reg = await loadRegistry(true);
  log("ops", opsKeypair().publicKey.toBase58());
  await prepareProgram(reg);
  if (!reg.shared.bonjeon) await fullIto(reg, "bonjeon");
  if (!reg.shared.choryang) await fullIto(reg, "choryang");
  if (!reg.shared.kalguksu) await kalguksu(reg);
  if (!reg.shared.hotteok) await hotteok(reg);
  log("공유 가게 준비 끝");
}
