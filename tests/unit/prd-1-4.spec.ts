// PRD 1.4: 시나리오에 나오지 않는 온체인 기능을 LiteSVM 위에서 확인한다(SOL 안 씀).
// 경우는 scripts/lib/prd-cases.ts에 있고, 같은 경우를 devnet에서 돌려 기록을 남기는 것은 `pnpm prd-cases`(docs/DEVNET_PRD_1_4.md).
//  1) 다른 지갑에서 목업 USDC를 관광객 지갑 주소로 보내는 입금
//  2) 모집 80% 미달 → 발행 취소, 청약금 전액 반환
//  3) 초과 청약 → 우선·일반 모두 비례 배정, 깎인 만큼 환불
//  4) 정확히 80%면 발행된다(경계)
import { bootHarness, type Harness } from "../support/harness";

import { expect, test } from "@playwright/test";

import { sendIxs } from "../../app/.server/real/chain/connection";
import { SHARED_ITO } from "../../app/.server/real/config";
import * as P from "../../app/.server/real/program";
import { complianceKeypair } from "../../app/.server/real/registry";
import { type CaseCtx, externalDeposit, generalOnlyRaise, prorata } from "../../scripts/lib/prd-cases";

let h: Harness;
let ctx: CaseCtx;

test.beforeAll(async () => {
  h = await bootHarness();
  ctx = { krwMint: h.krwMint, usdcMint: h.usdcMint, shop: h.wallets.shops.samgyetang, compliance: complianceKeypair(h.reg) };
});

test.beforeEach(async () => {
  await h.reset();
});

test("1.4 다른 지갑에서 목업 USDC를 관광객 지갑 주소로 보내면 들어온다", async () => {
  const r = await externalDeposit(ctx);
  expect(r.balance).toBe(r.amount);
});

test("1.4·7.4 모집 70%(80% 미달) → 취소, 청약금 전액 반환, 발행 0, 상장 불가", async () => {
  const r = await generalOnlyRaise(ctx, { investors: 7, qtyEach: 9_000, symbol: "미달" }); // 63,000 = 70%
  r.during.forEach((k, i) => expect(r.before[i] - k).toBe(9_000 * SHARED_ITO.price)); // 계약에 맡겨짐
  expect(r.phase).toBe(P.PHASE.cancelled);
  expect(r.after).toEqual(r.before); // 전액 반환
  expect(r.supply).toBe(0n);
  await expect(sendIxs([await P.ixList(r.mint, r.owners[0], r.owners[0], ctx.compliance.publicKey)], [ctx.compliance])).rejects.toThrow();
});

test("1.4·7.2 초과 청약 → 우선 몫·남은 물량 모두 비례 배정, 깎인 만큼 환불", async () => {
  const r = await prorata(ctx);
  expect(r.generalCap).toBe(72_000); // 깎인 우선 몫은 일반으로 넘어가지 않는다
  expect(r.priority.map((x) => x.allocated)).toEqual([6_000, 6_000, 6_000]); // 36,000 → 18,000
  expect(r.general.map((x) => x.allocated)).toEqual([24_000, 24_000, 24_000]); // 120,000 → 72,000
  r.after.forEach((k, i) => expect(r.before[i] - k).toBe((i < 3 ? 6_000 : 24_000) * SHARED_ITO.price)); // 낸 돈 = 배정 × 공모가
  expect(r.supply).toBe(90_000n); // 청약 몫 전부 발행(유동성 몫은 상장 때)
});

test("7.4 정확히 80%면 발행된다(경계)", async () => {
  const r = await generalOnlyRaise(ctx, { investors: 8, qtyEach: 9_000, symbol: "경계" }); // 72,000 = 80%
  expect(r.phase).toBe(P.PHASE.settling);
  expect(r.supply).toBe(72_000n);
});
