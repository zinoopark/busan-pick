// [다음 단계로] 단계 실행기(app/.server/real/demo.ts)를 LiteSVM + PGlite 위에서 진짜 서비스로 돌린다(SOL 안 씀).
//  - 시나리오 5~10단계의 숫자가 시연 계획(plan.ts)대로
//  - 다시 돌기의 위험(아키텍처 리뷰의 B1~B6): 응답 유실·429, 중간 실패 뒤 이어서, 매수 하나 실패, 미리 만들기 실패, 진행 상황
import { bootHarness, type Harness } from "../support/harness";

import { ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { type PublicKey, Transaction } from "@solana/web3.js";
import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";

import type { ActionResult } from "../../app/lib/types";
import { JAEMO } from "../../app/.server/real/config";
import { getDb, schema } from "../../app/.server/real/db";
import { getDemoState } from "../../app/.server/real/demo";
import { EXPECTED, TOURIST_PRIORITY_QTY } from "../../app/.server/real/plan";
import * as P from "../../app/.server/real/program";
import { pk } from "../../app/.server/real/registry";
import { createRealService } from "../../app/.server/real/service";

let h: Harness;

test.beforeAll(async () => {
  h = await bootHarness();
});

test.beforeEach(async () => {
  await h.reset();
});

const ok = (r: ActionResult) => {
  if (!r.ok) throw new Error(r.error);
  return r;
};

async function sessionOf(viewerId: string) {
  const [s] = await getDb().select().from(schema.sessions).where(eq(schema.sessions.viewerId, viewerId));
  return s;
}

/** 관광객 한 명: 가입·본인확인 → 시연용 충전 → 300 USDC 환전 → 이재모피자 결제·좋아요(시나리오 1~4단계). 응답 뒤 일(공고 미리 만들기)까지 기다린다 */
async function tourist() {
  const svc = createRealService();
  const v = await svc.createViewer();
  await svc.verify(v.id);
  ok(await svc.demoTopUp(v.id));
  ok(await svc.exchange(v.id, "USDC", 300));
  const target = await svc.demoPayTarget();
  ok(await svc.pay(v.id, target.shopWallet, 32_000));
  expect((await svc.like(v.id, JAEMO.placeId)).ok).toBe(true);
  await h.drainBackground();
  return { svc, v };
}

/** 이재모피자 풀의 지금 값 */
async function jaemoPrice(viewerId: string) {
  const s = await sessionOf(viewerId);
  const [r] = await P.fetchReserves([pk(s.jaemoMint!)]);
  return r!.krw / r!.share;
}

/** 이 조건에 맞는 거래(sendRawTransaction)를 계약이 거절한 것처럼 times번 막는다. 막은 횟수를 돌려준다 */
function rejectSends(match: (tx: Transaction) => boolean, times = 1) {
  const hit = { n: 0 };
  const hook = (method: string, args: unknown[]) => {
    if (method !== "sendRawTransaction" || hit.n >= times) return;
    const tx = Transaction.from(Buffer.from(args[0] as Uint8Array));
    if (!match(tx)) return;
    hit.n++;
    throw new Error("Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1771");
  };
  h.rpc.onCall = hook;
  h.fallback.onCall = hook;
  return hit;
}

const touches = (tx: Transaction, key: PublicKey) => tx.instructions.some((ix) => ix.keys.some((k) => k.pubkey.equals(key)));

test("시나리오 5~10단계: 네 번 눌러 우선 청약 → 일반 청약 → 배정·상장 → 한 달 뒤, 숫자는 시연 계획대로", async () => {
  const { svc, v } = await tourist();
  let st = await svc.advanceDemo(v.id);
  expect(st.step).toBe(1);
  expect(st.lastTxs.map((t) => t.label)).toContain("토큰 만들기·ITO 공고"); // 충전·좋아요 때 미리 만든 공고
  expect((await svc.getWallet(v.id)).notices.map((n) => n.kind)).toEqual(["priority"]);
  ok(await svc.subscribe(v.id, "jaemo", TOURIST_PRIORITY_QTY));

  st = await svc.advanceDemo(v.id);
  expect(st.step).toBe(2);
  expect(Math.round((await svc.getIto(v.id, "jaemo"))!.progressPct)).toBe(100);

  st = await svc.advanceDemo(v.id);
  expect(st.step).toBe(3);
  expect((await svc.getIto(v.id, "jaemo"))!.my[0]).toMatchObject({ period: "priority", allocated: EXPECTED.touristAllocated, refunded: 0 });
  expect(await jaemoPrice(v.id)).toBe(JAEMO.price);

  st = await svc.advanceDemo(v.id);
  expect(st).toMatchObject({ step: 4, finished: true });
  const pf = await svc.getPortfolio(v.id);
  const jaemo = pf.holdings.find((x) => x.marketId === "jaemo")!;
  expect(jaemo.qty).toBe(EXPECTED.touristAllocated);
  expect(Math.abs(jaemo.price - EXPECTED.priceAfterBoost)).toBeLessThan(1);
  expect(pf.dividends.map((d) => d.amount)).toEqual([EXPECTED.touristDividend]);

  // 단계 실행기의 기록: 명령 단위마다 한 줄, 모두 확인됨
  const s = await sessionOf(v.id);
  const rows = await getDb().select().from(schema.stepJobs).where(eq(schema.stepJobs.sessionId, s.id));
  expect(rows.length).toBeGreaterThan(20);
  expect(rows.filter((r) => r.status !== "confirmed").map((r) => `${r.step} ${r.key} ${r.status}`)).toEqual([]);
});

test("B1: 주 RPC가 상태 조회에 429를 내고 응답 하나를 잃어도, 넷째 누름의 매수는 한 번씩만(값이 시연 계획대로)", async () => {
  const { svc, v } = await tourist();
  await svc.advanceDemo(v.id);
  ok(await svc.subscribe(v.id, "jaemo", TOURIST_PRIORITY_QTY));
  await svc.advanceDemo(v.id);
  await svc.advanceDemo(v.id);
  h.rpc.faults.statusErrorsLeft = 2; // 상태 조회 두 번이 429 → 예비 RPC로 묻는다(상태는 250ms마다 한 번에 모아 묻는다)
  h.rpc.faults.sendThrowsAfterLanding = 2; // 들어간 뒤 응답을 잃는다 → 같은 바이트를 예비 RPC로(이미 처리됨 = 보냄)
  const st = await svc.advanceDemo(v.id);
  expect(st.step).toBe(4);
  expect(h.rpc.faults.statusErrorsLeft).toBe(0);
  expect(h.rpc.faults.sendThrowsAfterLanding).toBe(0);
  expect(Math.abs((await jaemoPrice(v.id)) - EXPECTED.priceAfterBoost)).toBeLessThan(1);
});

test("B3: 셋째 누름이 상장 앞에서 멈추면 다시 눌러 이어서 — 배정 기록은 한 번, 상장도 한 번", async () => {
  const { svc, v } = await tourist();
  await svc.advanceDemo(v.id);
  ok(await svc.subscribe(v.id, "jaemo", TOURIST_PRIORITY_QTY));
  await svc.advanceDemo(v.id);
  const pool = P.poolPda(pk((await sessionOf(v.id)).jaemoMint!));
  const hit = rejectSends((tx) => touches(tx, pool));
  let st = await svc.advanceDemo(v.id);
  expect(hit.n).toBe(1);
  expect(st.step).toBe(2);
  expect(st.hint).toContain("중간에 멈췄어요");
  expect(st.running).toBeNull();

  h.rpc.onCall = undefined;
  h.fallback.onCall = undefined;
  st = await svc.advanceDemo(v.id);
  expect(st.step).toBe(3);
  const s = await sessionOf(v.id);
  const allocs = await getDb().select().from(schema.txs).where(and(eq(schema.txs.sessionId, s.id), eq(schema.txs.kind, "allocate")));
  expect(allocs.map((t) => (t.meta as { allocated: number }).allocated)).toEqual([EXPECTED.touristAllocated]);
  expect((await svc.getIto(v.id, "jaemo"))!.my[0]).toMatchObject({ allocated: EXPECTED.touristAllocated, refunded: 0 });
  expect(await jaemoPrice(v.id)).toBe(JAEMO.price);
});

test("B5·B6: 넷째 누름에서 매수 하나가 거절돼도 다른 거래는 끝까지 보내고, 다시 누르면 남은 것만 — 값이 넘치지 않고 배당도 한 번씩", async () => {
  const { svc, v } = await tourist();
  await svc.advanceDemo(v.id);
  ok(await svc.subscribe(v.id, "jaemo", TOURIST_PRIORITY_QTY));
  await svc.advanceDemo(v.id);
  await svc.advanceDemo(v.id);
  const buyer = h.wallets.demo[8].publicKey; // 한 달 뒤 매수 지갑 5~9 중 하나
  const hit = rejectSends((tx) => tx.signatures.some((sg) => sg.publicKey.equals(buyer)));
  let st = await svc.advanceDemo(v.id);
  expect(hit.n).toBe(1);
  expect(st.step).toBe(3);
  h.rpc.onCall = undefined;
  h.fallback.onCall = undefined;
  st = await svc.advanceDemo(v.id);
  expect(st.step).toBe(4);
  expect(Math.abs((await jaemoPrice(v.id)) - EXPECTED.priceAfterBoost)).toBeLessThan(1);
  const pf = await svc.getPortfolio(v.id);
  expect(pf.dividends.map((d) => d.amount)).toEqual([EXPECTED.touristDividend]);
  // 배당 금고가 비었으면 모두 한 번씩 받은 것(두 번 받으면 금고가 모자라 실패한다)
  const mint = pk((await sessionOf(v.id)).jaemoMint!);
  const vault = h.chain.account(P.dividendVault(mint));
  expect(vault ? vault.data.readBigUInt64LE(64) : 0n).toBe(0n);
});

test("B2: 미리 만들기에서 KYC·보유 계좌 만들기가 실패해도 공고는 그대로 쓰고 첫 누름이 돈다", async () => {
  const hit = rejectSends(
    (tx) =>
      tx.instructions.length > 0 &&
      tx.instructions.every((ix) => ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID) || ix.programId.equals(P.registryProgramId())),
  );
  const { svc, v } = await tourist();
  expect(hit.n).toBe(1);
  h.rpc.onCall = undefined;
  h.fallback.onCall = undefined;
  const before = (await sessionOf(v.id)).jaemoMint;
  expect(before).toBeTruthy();
  expect(await P.fetchIto(pk(before!))).not.toBeNull();
  const st = await svc.advanceDemo(v.id);
  expect(st.step).toBe(1);
  expect((await sessionOf(v.id)).jaemoMint).toBe(before);
});

test("B4: '도는 중'인데 시작 시각이 없으면(늦게 닿은 진행 상황 쓰기) 도는 중으로 보지 않는다", async () => {
  const { v } = await tourist();
  const s = await sessionOf(v.id);
  const running = { label: "늦게 닿은 쓰기", done: 1, total: 3 };
  expect((await getDemoState({ ...s, running, runningSince: null })).running).toBeNull();
  expect((await getDemoState({ ...s, running, runningSince: new Date() })).running).toEqual(running);
  expect((await getDemoState({ ...s, running, runningSince: new Date(Date.now() - 5 * 60_000) })).running).toBeNull(); // 4분 넘게 멈춤
});

test("두 번 눌러도 한 번만 돈다(회차 잠금): 같은 회차에 [다음 단계로]가 동시에 와도 단계는 하나만 넘어간다", async () => {
  const { svc, v } = await tourist();
  const [a, b] = await Promise.all([svc.advanceDemo(v.id), svc.advanceDemo(v.id)]);
  expect([a.step, b.step].sort()).toEqual([0, 1]); // 하나는 잠금을 잡아 돌고, 하나는 지금 상태(도는 중)를 바로 돌려준다
  expect((await sessionOf(v.id)).step).toBe(1);
});
