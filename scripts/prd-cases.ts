// PRD 1.4: 시나리오에 나오지 않는 온체인 기능을 devnet에서 한 번씩 돌려 거래 기록을 남긴다.
//   pnpm prd-cases
//  1) 다른 지갑에서 목업 USDC를 관광객 지갑 주소로 보내는 입금
//  2) 모집 80% 미달 → 발행 취소와 청약금 전액 반환
//  3) 초과 청약 → 우선·일반 모두 비례 배정(나머지는 환불)
// 같은 경우를 tests/unit/prd-1-4.spec.ts가 SOL 없이(LiteSVM) 확인한다. 경우 자체는 scripts/lib/prd-cases.ts.
import { writeFileSync } from "node:fs";

import { explorerTxUrl } from "../app/.server/real/chain/connection";
import { opsKeypair } from "../app/.server/real/chain/keys";
import { USDC_DECIMALS } from "../app/.server/real/config";
import * as P from "../app/.server/real/program";
import { complianceKeypair, loadRegistry, pk, walletKeypair } from "../app/.server/real/registry";
import { type CaseCtx, externalDeposit, generalOnlyRaise, prorata } from "./lib/prd-cases";

const lines: string[] = [];
const log = (label: string, sig: string) => {
  const line = `- ${label}: [${sig.slice(0, 12)}…](${explorerTxUrl(sig)})`;
  lines.push(line);
  console.log(line);
};

async function main() {
  console.log("ops", opsKeypair().publicKey.toBase58());
  const reg = await loadRegistry();
  const ctx: CaseCtx = { krwMint: pk(reg.krwMint), usdcMint: pk(reg.usdcMint), shop: walletKeypair(reg.wallets.shops.samgyetang), compliance: complianceKeypair(reg), log };
  lines.push(`# devnet 기록: PRD 1.4의 시나리오 밖 기능\n\n${new Date().toISOString()} 에 \`pnpm prd-cases\`로 남긴 거래. 계약 셋: 발행 ${P.programId().toBase58()}, 명부 ${P.registryProgramId().toBase58()}, 시장 ${P.marketProgramId().toBase58()}`);

  lines.push("\n### 1. 다른 지갑에서 USDC 입금");
  const dep = await externalDeposit(ctx);
  lines.push(`- 관광객 지갑 USDC 잔액: ${Number(dep.balance) / 10 ** USDC_DECIMALS}`);

  lines.push("\n### 2. 모집 80% 미달 → 취소와 전액 반환");
  const low = await generalOnlyRaise(ctx, { investors: 7, qtyEach: 9_000, symbol: "미달" }); // 63,000 = 70%
  lines.push(`- 상태: ${low.phase === P.PHASE.cancelled ? "취소(Cancelled)" : low.phase}`);
  lines.push(`- 돌려받은 뒤 KRW가 청약 전과 같은 지갑: ${low.after.filter((k, i) => k === low.before[i]).length}/${low.owners.length}`);
  lines.push(`- 발행된 토큰: ${low.supply}개`);

  lines.push("\n### 3. 초과 청약 → 비례 배정");
  const pr = await prorata(ctx);
  pr.priority.forEach((x, i) => lines.push(`- 지갑 ${i + 1} (우선): 청약 ${x.requested.toLocaleString()} → 배정 ${x.allocated.toLocaleString()}`));
  pr.general.forEach((x, i) => lines.push(`- 지갑 ${i + 4} (일반): 청약 ${x.requested.toLocaleString()} → 배정 ${x.allocated.toLocaleString()}`));

  writeFileSync("docs/DEVNET_PRD_1_4.md", lines.join("\n") + "\n");
  console.log("\n→ docs/DEVNET_PRD_1_4.md");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
