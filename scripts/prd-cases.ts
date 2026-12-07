// PRD 1.4: 시나리오에 나오지 않는 온체인 기능을 devnet에서 한 번씩 돌려 거래 기록을 남긴다.
//   pnpm prd-cases
//  1) 다른 지갑에서 목업 USDC를 관광객 지갑 주소로 보내는 입금
//  2) 모집 80% 미달 → 발행 취소와 청약금 전액 반환
//  3) 초과 청약 → 우선·일반 모두 비례 배정(나머지는 환불)
import { writeFileSync } from "node:fs";
import { Keypair, PublicKey } from "@solana/web3.js";

import { explorerTxUrl, sendIxs } from "../app/.server/real/chain/connection";
import { opsKeypair } from "../app/.server/real/chain/keys";
import { balances, createMintIxs, ensureAtaIx, mintToIxs, transferIx } from "../app/.server/real/chain/tokens";
import { SHARED_ITO, USDC_DECIMALS } from "../app/.server/real/config";
import * as P from "../app/.server/real/program";
import { loadRegistry, pk, walletKeypair } from "../app/.server/real/registry";

const lines: string[] = [];
const rec = (label: string, sig: string) => {
  const line = `- ${label}: [${sig.slice(0, 12)}…](${explorerTxUrl(sig)})`;
  lines.push(line);
  console.log(line);
};

async function newIto(name: string, symbol: string) {
  const reg = await loadRegistry();
  const mintKp = Keypair.generate();
  const { ixs } = await createMintIxs({ name, symbol, decimals: 0, mint: mintKp, handOverTo: P.itoPda(mintKp.publicKey) });
  await sendIxs(ixs, [mintKp]);
  const shop = walletKeypair(reg.wallets.shops.samgyetang);
  const sig = await sendIxs([await P.ixCreateIto({ shareMint: mintKp.publicKey, shop: shop.publicKey, lpProvider: shop.publicKey, ...SHARED_ITO, minRaiseBps: SHARED_ITO.minRaiseBps })]);
  return { mint: mintKp.publicKey, sig, shop };
}

async function settleAll(mint: PublicKey, owners: PublicKey[]) {
  const subs = await P.fetchSubs(mint, owners);
  const work = owners.flatMap((o, i) => subs[i].map((s, ph) => (s && !s.settled ? { o, ph: ph as P.PhaseNum } : null)).filter(Boolean)) as { o: PublicKey; ph: P.PhaseNum }[];
  const sigs: string[] = [];
  for (let i = 0; i < work.length; i += 3) {
    const g = work.slice(i, i + 3);
    sigs.push(await sendIxs([...g.map((w) => ensureAtaIx(mint, w.o)), ...(await Promise.all(g.map((w) => P.ixSettle(mint, w.o, w.ph))))]));
  }
  return sigs;
}

async function externalDeposit() {
  lines.push("\n### 1. 다른 지갑에서 USDC 입금");
  const reg = await loadRegistry();
  const usdc = pk(reg.usdcMint);
  const outsider = Keypair.generate(); // 앱 밖의 지갑(예: 관광객 본인의 다른 지갑)
  const tourist = Keypair.generate().publicKey; // 앱이 만든 관광객 지갑 주소라고 본다
  rec("외부 지갑이 목업 USDC 100을 얻음", await sendIxs(mintToIxs(usdc, outsider.publicKey, 100n * 10n ** BigInt(USDC_DECIMALS))));
  rec(
    "외부 지갑 → 관광객 지갑 주소로 USDC 100 전송",
    await sendIxs([ensureAtaIx(usdc, tourist), transferIx(usdc, USDC_DECIMALS, outsider.publicKey, tourist, 100n * 10n ** BigInt(USDC_DECIMALS))], [outsider]),
  );
  const [bal] = await balances(tourist, [usdc]);
  lines.push(`- 관광객 지갑 USDC 잔액: ${Number(bal) / 10 ** USDC_DECIMALS}`);
}

async function cancelled() {
  lines.push("\n### 2. 모집 80% 미달 → 취소와 전액 반환");
  const reg = await loadRegistry();
  const demo = reg.wallets.demo.slice(0, 7).map(walletKeypair);
  const { mint, sig } = await newIto("미달 시험", "미달");
  rec("ITO 공고", sig);
  rec("우선 청약 마감(대상 없음)", await sendIxs([await P.ixAdvance(mint)]));
  // 7개 지갑 × 9,000 = 63,000 (70%)
  for (let i = 0; i < demo.length; i += 3) {
    const g = demo.slice(i, i + 3);
    rec(`일반 청약 ${g.length}건 × 9,000`, await sendIxs(await Promise.all(g.map((k) => P.ixSubscribe(mint, k.publicKey, 9_000, P.PHASE.general))), g));
  }
  rec("청약 마감 → 70%라 취소", await sendIxs([await P.ixAdvance(mint)]));
  const ito = await P.fetchIto(mint);
  lines.push(`- 상태: ${ito?.phase === P.PHASE.cancelled ? "취소(Cancelled)" : ito?.phase}`);
  for (const s of await settleAll(mint, demo.map((k) => k.publicKey))) rec("청약금 전액 반환", s);
  const supply = await (await import("../app/.server/real/chain/tokens")).mintSupply(mint);
  lines.push(`- 발행된 토큰: ${supply}개`);
}

async function proRata() {
  lines.push("\n### 3. 초과 청약 → 비례 배정");
  const reg = await loadRegistry();
  const demo = reg.wallets.demo.slice(0, 6).map(walletKeypair);
  const { mint, sig } = await newIto("비례 시험", "비례");
  rec("ITO 공고", sig);
  const pri = demo.slice(0, 3);
  rec("우선 청약 대상 3명", await sendIxs(await Promise.all(pri.map((k) => P.ixGrantPriority(mint, k.publicKey)))));
  rec("우선 청약 3건 × 12,000 (36,000 > 우선 몫 18,000)", await sendIxs(await Promise.all(pri.map((k) => P.ixSubscribe(mint, k.publicKey, 12_000, P.PHASE.priority))), pri));
  rec("우선 청약 마감", await sendIxs([await P.ixAdvance(mint)]));
  const gen = demo.slice(3, 6);
  rec("일반 청약 3건 × 40,000 (120,000 > 남은 72,000)", await sendIxs(await Promise.all(gen.map((k) => P.ixSubscribe(mint, k.publicKey, 40_000, P.PHASE.general))), gen));
  rec("청약 마감", await sendIxs([await P.ixAdvance(mint)]));
  for (const s of await settleAll(mint, demo.map((k) => k.publicKey))) rec("배정(발행 + 남은 청약금 반환)", s);
  const subs = await P.fetchSubs(mint, demo.map((k) => k.publicKey));
  subs.forEach((s, i) => {
    const x = s.find(Boolean)!;
    lines.push(`- 지갑 ${i + 1} (${i < 3 ? "우선" : "일반"}): 청약 ${x.requested.toLocaleString()} → 배정 ${x.allocated.toLocaleString()}`);
  });
}

async function main() {
  console.log("ops", opsKeypair().publicKey.toBase58());
  lines.push(`# devnet 기록: PRD 1.4의 시나리오 밖 기능\n\n${new Date().toISOString()} 에 \`pnpm prd-cases\`로 남긴 거래. 프로그램 ${P.programId().toBase58()}`);
  await externalDeposit();
  await cancelled();
  await proRata();
  writeFileSync("docs/DEVNET_PRD_1_4.md", lines.join("\n") + "\n");
  console.log("\n→ docs/DEVNET_PRD_1_4.md");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
