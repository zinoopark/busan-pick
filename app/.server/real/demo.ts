// [다음 단계로](PRD 5.8)와 시연 단계 1~4(PRD 11장 5·7·8·10단계).
// 단계 실행기: 단계 함수는 ITO 진행 모듈(./ito.ts)의 명령 단위만 내놓고, 보내기·이어서 돌기·진행 상황은 Stage가 맡는다.
//  - 단위마다 서명을 보내기 전에 step_jobs에 적는다. 다시 누르면 앞선 시도의 서명 결과부터 정리하고, 확인된 단위는 건너뛴다.
//  - 회차마다 잠근다(4분 넘게 멈춘 잠금은 풀린 것으로 본다).
// 숫자와 문구는 ./plan.ts(원본은 ./config.ts의 JAEMO).
import { Keypair, type PublicKey } from "@solana/web3.js";
import { and, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import type { DemoState, DemoStep } from "~/lib/types";
import { awaitSignature, errorText, explorerTxUrl, sleep, withRpc } from "./chain/connection";
import { ata, ensureAtaIx, ensureShareAtaIx, mintToIxs } from "./chain/tokens";
import { type IxUnit, type Recorder, sendUnits } from "./chain/units";
import { JAEMO } from "./config";
import { getDb, schema } from "./db";
import * as ito from "./ito";
import { isEligible } from "./onchain";
import { EXPECTED, STEP_TEXT, manwon, roleIndexes, type WalletRole } from "./plan";
import * as P from "./program";
import { complianceKeypair, loadRegistry, pk, walletKeypair, type ChainRegistry } from "./registry";

type SessionRow = typeof schema.sessions.$inferSelect;
type Out = { signature: string; label: string };
const { sessions, txs, stepJobs } = schema;

/** 이재모피자 공고 단위의 이름(첫 누름 기록). 예전 기록과 같은 이름을 쓴다 */
const OPEN_KEY = "create_ito";
const LOCK_STALE_MS = 4 * 60_000;

export async function getDemoState(s: SessionRow): Promise<DemoState> {
  const step = Math.min(4, Math.max(0, s.step)) as DemoStep;
  const text = STEP_TEXT[step];
  const live = !!s.running && !!s.runningSince && Date.now() - s.runningSince.getTime() <= LOCK_STALE_MS;
  return {
    step,
    title: text.title,
    hint: text.hint,
    next: text.next,
    running: live ? s.running : null,
    finished: step === 4,
    lastTxs: (s.lastTxs ?? []).map((t) => ({ ...t, explorerUrl: explorerTxUrl(t.signature) })),
  };
}

export async function advanceDemo(s0: SessionRow): Promise<DemoState> {
  const db = getDb();
  if (s0.step >= 4) return getDemoState(s0);
  // 회차 잠금: 도는 중이 아니거나 4분 넘게 멈춘 경우만 잡는다
  const [s] = await db
    .update(sessions)
    .set({ running: { label: "시작하는 중", done: 0, total: 1 }, runningSince: new Date() })
    .where(
      and(
        eq(sessions.id, s0.id),
        or(isNull(sessions.runningSince), isNull(sessions.running), lt(sessions.runningSince, new Date(Date.now() - LOCK_STALE_MS))),
      ),
    )
    .returning();
  if (!s) return getDemoState(s0);

  const { total, run } = STEPS[s.step];
  const stage = new Stage(s, s.step + 1, total);
  try {
    const reg = await loadRegistry();
    const lastTxs = await run(s, reg, stage);
    await stage.end(true);
    const [after] = await db
      .update(sessions)
      .set({ step: s.step + 1, running: null, runningSince: null, lastTxs })
      .where(eq(sessions.id, s.id))
      .returning();
    return getDemoState(after);
  } catch (e) {
    console.error("[demo]", e);
    await stage.end(false);
    const [after] = await db.update(sessions).set({ running: null, runningSince: null }).where(eq(sessions.id, s.id)).returning();
    const state = await getDemoState(after);
    return { ...state, hint: `중간에 멈췄어요. [다음 단계로]를 다시 누르면 이어서 해요. (${errorText(e).slice(0, 80)})` };
  }
}

// ─── 단계 실행기 ─────────────────────────────────────────────

/** 한 단계의 실행: 명령 단위 보내기(기록과 이어서 돌기)와 진행 상황 */
class Stage {
  readonly recorder: StepRecorder;
  private writes: Promise<unknown> = Promise.resolve();
  private done = 0;
  private t0 = Date.now();
  private last = Date.now();
  private marks: string[] = [];

  constructor(
    private s: SessionRow,
    private step: number,
    private total: number,
  ) {
    this.recorder = stepRecorder(s.id, step);
  }

  /** 화면에 보일 진행 상황. 거래를 기다리게 하지 않도록 뒤에서 차례로 쓰고, 잠금이 풀린 뒤에 늦게 닿은 쓰기는 버린다 */
  progress(label: string) {
    const now = Date.now();
    this.marks.push(`${label.slice(0, 18)}:${now - this.last}ms`);
    this.last = now;
    this.done = Math.min(this.total, this.done + 1);
    const running = { label, done: this.done, total: this.total };
    this.writes = this.writes.then(() =>
      getDb()
        .update(sessions)
        .set({ running })
        .where(and(eq(sessions.id, this.s.id), isNotNull(sessions.runningSince)))
        .catch(() => {}),
    );
  }

  /** 단위들을 보내고 단위마다 서명(앞선 시도에서 확인된 것 포함). labels는 첫 거래 뒤·마지막 거래 앞의 진행 상황 */
  send(units: IxUnit[], opts: { first?: IxUnit | null; last?: IxUnit | null; labels?: { rest?: string; last?: string } } = {}) {
    return sendUnits(units, {
      first: opts.first,
      last: opts.last,
      recorder: this.recorder,
      onPhase: (phase) => {
        const label = opts.labels?.[phase];
        if (label) this.progress(label);
      },
    });
  }

  async end(ok: boolean) {
    await Promise.all([this.writes, this.recorder.flush()]);
    console.log(`[demo] step${this.step} ${ok ? "" : "멈춤 "}${Date.now() - this.t0}ms ${this.marks.join(" | ")}`);
  }
}

type StepRecorder = Recorder & { flush(): Promise<void> };

/**
 * step_jobs에 단위마다 한 줄: 보내기 전 "sent"(서명·만료 높이, 이것만 기다린 뒤 보낸다), 확인되면 "confirmed",
 * 실패하면 "failed", 체인에 없이 만료되면 "expired". 확인 기록은 거래를 기다리게 하지 않도록 뒤에서 쓰고 flush가 기다린다.
 * DB는 처음 confirmed()에서 한 번 읽고, 그 뒤로는 이 실행에서 확인한 것을 더한다.
 */
function stepRecorder(sessionId: string, step: number): StepRecorder {
  const db = getDb();
  const known = new Map<string, string>();
  const writes: Promise<unknown>[] = [];
  let loaded: Promise<Map<string, string>> | null = null;
  const write = (keys: string[], v: { status: string; signature?: string; lastValidBlockHeight?: number | null; error?: string | null }) =>
    db
      .insert(stepJobs)
      .values(keys.map((key) => ({ sessionId, step, key, ...v })))
      .onConflictDoUpdate({ target: [stepJobs.sessionId, stepJobs.step, stepJobs.key], set: { ...v, updatedAt: new Date() } })
      .then(() => {});

  async function load(): Promise<Map<string, string>> {
    const rows = await db.select().from(stepJobs).where(and(eq(stepJobs.sessionId, sessionId), eq(stepJobs.step, step)));
    const out = new Map<string, string>();
    const pending = new Map<string, { height: number; keys: string[] }>();
    for (const r of rows) {
      if (r.status === "confirmed" && r.signature) out.set(r.key, r.signature);
      else if (r.status === "sent" && r.signature && r.lastValidBlockHeight) {
        const p = pending.get(r.signature) ?? { height: r.lastValidBlockHeight, keys: [] };
        p.keys.push(r.key);
        pending.set(r.signature, p);
      }
    }
    // 앞선 시도가 보내고 결과를 모른 채 끝난 거래: 결과가 날 때까지 기다린다(같은 일을 두 번 보내지 않으려고)
    await Promise.all(
      [...pending].map(async ([sig, p]) => {
        try {
          if ((await awaitSignature(sig, p.height)) === "confirmed") {
            await write(p.keys, { status: "confirmed", signature: sig, error: null });
            for (const k of p.keys) out.set(k, sig);
          } else {
            await write(p.keys, { status: "expired" });
          }
        } catch (e) {
          await write(p.keys, { status: "failed", error: errorText(e).slice(0, 500) });
        }
      }),
    );
    return out;
  }

  return {
    async confirmed() {
      loaded ??= load();
      return new Map([...(await loaded), ...known]);
    },
    // 보내기 전에 꼭 적는다(이 기록이 있어야 다시 돌 때 같은 일을 두 번 보내지 않는다)
    sent: (keys, signed) =>
      write(keys, { status: "sent", signature: signed.signature, lastValidBlockHeight: signed.lastValidBlockHeight, error: null }),
    confirm(keys, signature) {
      for (const k of keys) known.set(k, signature);
      writes.push(write(keys, { status: "confirmed", signature, error: null }).catch(() => {}));
      return Promise.resolve();
    },
    fail: (keys, error) => write(keys, { status: "failed", error }),
    flush: () => Promise.all(writes).then(() => {}),
  };
}

/** 서명 → 표시 글. keys 중 서명이 있는 것만, 같은 서명은 한 번 */
function labelled(sigs: Map<string, string>, match: (key: string) => boolean, label: string, skip: Set<string> = new Set()): Out[] {
  const seen = new Set<string>();
  const out: Out[] = [];
  for (const [key, sig] of sigs) {
    if (!match(key) || seen.has(sig) || skip.has(sig)) continue;
    seen.add(sig);
    out.push({ signature: sig, label });
  }
  return out;
}

// ─── 시연용 지갑과 KRW ───────────────────────────────────────

function demoWallets(reg: ChainRegistry, role: WalletRole): Keypair[] {
  return roleIndexes(role).map((i) => walletKeypair(reg.wallets.demo[i]));
}

async function krwBalances(reg: ChainRegistry, owners: PublicKey[]): Promise<bigint[]> {
  const krw = pk(reg.krwMint);
  const infos = await withRpc((c) => c.getMultipleAccountsInfo(owners.map((o) => ata(krw, o)), "confirmed"));
  return infos.map((i) => BigInt(ito.tokenAmount(i)));
}

/** KRW가 need보다 적은 지갑에 넉넉히(need × 4) 채운다(KRW는 ops가 찍는다). 대개는 넉넉해서 읽기 한 번으로 끝난다 */
async function topUpKrw(reg: ChainRegistry, owners: PublicKey[], need: bigint) {
  const krw = pk(reg.krwMint);
  const cur = await krwBalances(reg, owners);
  const short = owners.filter((_, i) => cur[i] < need);
  if (short.length) await sendUnits(short.map((o) => ({ key: `topup:${o.toBase58()}`, ixs: mintToIxs(krw, o, need * 4n) })));
}

// ─── 이재모피자 공고 ─────────────────────────────────────────

/**
 * 이재모피자 토큰과 ITO 공고를 만든다(회차의 jaemoMint 자리를 먼저 잡는다). 이미 누가 잡았으면 null.
 * 계약은 공고를 우선 청약 기간으로 만들지만, 우선 청약 대상은 첫 누름 때 정하므로 그 전에는 아무도 청약할 수 없다.
 */
async function createJaemo(s: SessionRow, reg: ChainRegistry): Promise<PublicKey | null> {
  const db = getDb();
  const mint = Keypair.generate();
  const mintStr = mint.publicKey.toBase58();
  const [claimed] = await db
    .update(sessions)
    .set({ jaemoMint: mintStr, jaemoIto: P.itoPda(mint.publicKey).toBase58() })
    .where(and(eq(sessions.id, s.id), isNull(sessions.jaemoMint)))
    .returning({ id: sessions.id });
  if (!claimed) return null;
  try {
    const u = await ito.openUnits({
      key: OPEN_KEY,
      mint,
      name: JAEMO.tokenName,
      symbol: JAEMO.symbol,
      shop: pk(reg.wallets.shops.jaemo.address),
      lpProvider: pk(reg.wallets.dbsec.address),
      terms: JAEMO,
      compliance: complianceKeypair(reg),
    });
    // 토큰(Token-2022, 양도 제한 hook) → 공고(명부에 증권 등록). 풀은 미리 만들기나 셋째 누름에서
    const recorder = stepRecorder(s.id, 1);
    await sendUnits([u.open], { first: u.mint, recorder });
    await recorder.flush();
    return mint.publicKey;
  } catch (e) {
    // 공고가 체인에 없을 때만 자리를 비운다(들어갔으면 그대로 쓴다)
    if (!(await P.fetchIto(mint.publicKey).catch(() => null))) await releaseJaemo(s.id, mintStr);
    throw e;
  }
}

async function releaseJaemo(sessionId: string, mint: string) {
  const db = getDb();
  await db
    .update(sessions)
    .set({ jaemoMint: null, jaemoIto: null })
    .where(and(eq(sessions.id, sessionId), eq(sessions.jaemoMint, mint)));
  await db.delete(stepJobs).where(and(eq(stepJobs.sessionId, sessionId), eq(stepJobs.step, 1), eq(stepJobs.key, OPEN_KEY)));
}

/** 시장 풀(+ 거래 장소 등록)이 아직 없으면 그 단위 */
async function poolUnitIfMissing(reg: ChainRegistry, mint: PublicKey): Promise<IxUnit[]> {
  const [pool] = await withRpc((c) => c.getMultipleAccountsInfo([P.poolPda(mint)], "confirmed"));
  return pool ? [] : [await ito.poolUnit(mint, pk(reg.wallets.dbsec.address), complianceKeypair(reg), `${OPEN_KEY}:pool`)];
}

/**
 * 첫 누름을 빠르게: 관광객이 시연용 충전을 하거나 이재모피자에 좋아요를 누르면 응답 뒤에 미리 만들어 둔다.
 * 시장 풀, 관광객의 KYC, 가게 토큰을 받을 보유 계좌(관광객, 시연용 지갑, DB증권)도 만들어 두되,
 * 이것은 실패해도 상관없다(쓰는 단계에서 다시 만든다).
 */
export async function prepareJaemo(s: SessionRow): Promise<void> {
  if (s.step !== 0 || s.jaemoMint) return;
  const reg = await loadRegistry();
  const t = Date.now();
  const mint = await createJaemo(s, reg);
  if (!mint) return;
  console.log(`[demo] prepare ${Date.now() - t}ms ${mint.toBase58()}`);
  const tourist = pk(s.walletAddress);
  try {
    await sendUnits(await ito.kycUnits([tourist], complianceKeypair(reg)));
    const owners = [tourist, ...reg.wallets.demo.map((w) => pk(w.address)), pk(reg.wallets.dbsec.address)];
    await sendUnits([...(await poolUnitIfMissing(reg, mint)), ...(await ito.holdingUnits(mint, owners))]);
  } catch (e) {
    console.warn("[prepare] 풀·보유 계좌 미리 만들기 실패(쓰는 단계에서 만든다)", errorText(e).slice(0, 120));
  }
}

/** 첫 누름에서 쓸 이재모피자 토큰: 미리 만들어 뒀으면 그것을(만드는 중이면 끝날 때까지 기다림), 아니면 지금 만든다 */
async function jaemoMintFor(s: SessionRow, reg: ChainRegistry): Promise<PublicKey> {
  const db = getDb();
  for (let i = 0; i < 40; i++) {
    const [row] = await db.select({ jaemoMint: sessions.jaemoMint }).from(sessions).where(eq(sessions.id, s.id));
    const mint = row?.jaemoMint ?? null;
    s.jaemoMint = mint;
    if (!mint) {
      const made = await createJaemo(s, reg);
      if (made) {
        s.jaemoMint = made.toBase58();
        return made;
      }
      continue; // 그 사이 누가 자리를 잡았다
    }
    // 누가 만들었거나 만드는 중: 그 기록의 결과를 기다린다
    if ((await stepRecorder(s.id, 1).confirmed()).has(OPEN_KEY)) return pk(mint);
    if (await P.fetchIto(pk(mint))) return pk(mint);
    // 기록도 공고도 없이 3초 넘게 지나면 만드는 쪽이 죽은 것으로 보고 자리를 비운다
    if (i >= 10) await releaseJaemo(s.id, mint);
    await sleep(300);
  }
  throw new Error("이재모피자 공고를 준비하는 중이에요. 잠시 뒤 다시 눌러 주세요.");
}

// ─── 단계 ────────────────────────────────────────────────────

type StepRun = (s: SessionRow, reg: ChainRegistry, stage: Stage) => Promise<Out[]>;

/** 첫 누름(시나리오 5단계): 제안 → 우선 청약 대상 + 시연용 지갑의 우선 청약. 공고를 미리 만들어 뒀으면 왕복 1번 */
const step1: StepRun = async (s, reg, stage) => {
  const db = getDb();
  const priority = demoWallets(reg, "priority");
  if (!s.proposedAt) {
    // 좋아요 시각(likes.created_at)과 같은 시계(DB)로 적는다. 서버와 DB의 시계가 어긋나도 "제안 전 좋아요"가 맞게
    const [row] = await db
      .update(sessions)
      .set({ proposedAt: sql`now()` })
      .where(eq(sessions.id, s.id))
      .returning({ proposedAt: sessions.proposedAt });
    s.proposedAt = row?.proposedAt ?? new Date();
  }
  stage.progress("시연용 지갑들의 좋아요가 모이고 DB증권이 ITO를 제안하는 중");
  const [eligible, , mint] = await Promise.all([
    isEligible(s),
    topUpKrw(reg, priority.map((k) => k.publicKey), BigInt(Math.max(...JAEMO.priorityPlan) * JAEMO.price)),
    jaemoMintFor(s, reg),
  ]);
  stage.progress("시연용 지갑이 우선 청약하는 중");
  const compliance = complianceKeypair(reg);
  const opened = await ito.hasHolding(mint, priority.map((k) => k.publicKey));
  const units: IxUnit[] = [];
  if (eligible) units.push(await ito.grantUnit(mint, pk(s.walletAddress), compliance));
  for (const [i, k] of priority.entries()) {
    units.push(await ito.subscribeUnit(mint, k, JAEMO.priorityPlan[i], P.PHASE.priority, { grant: compliance, holding: !opened[i] }));
  }
  const sigs = await stage.send(units);
  stage.progress("우선 청약 알림을 보내는 중");
  return [
    ...labelled(sigs, (k) => k === OPEN_KEY, "토큰 만들기·ITO 공고"),
    ...labelled(sigs, (k) => k.startsWith("grant:") || k.startsWith("sub:priority:"), "우선 청약 대상·시연용 지갑 우선 청약"),
  ];
};

/** 둘째 누름(7단계): 우선 청약 마감과 시연용 지갑의 일반 청약을 한 거래로(남은 물량은 마감 전에 계산할 수 있다). 왕복 1번 */
const step2: StepRun = async (s, reg, stage) => {
  const mint = pk(s.jaemoMint!);
  const general = demoWallets(reg, "general");
  stage.progress("우선 청약을 마감하고 일반 청약을 여는 중");
  const [fill] = await Promise.all([
    ito.generalFill(mint, general, complianceKeypair(reg)),
    topUpKrw(reg, general.map((k) => k.publicKey), BigInt(Math.ceil(JAEMO.offerQty / general.length) * JAEMO.price)),
  ]);
  const sigs = await stage.send(fill.units, { first: fill.close });
  stage.progress("일반 청약을 채웠어요");
  const close = labelled(sigs, (k) => k === ito.closeKey(P.PHASE.priority), "우선 청약 마감·시연용 지갑 일반 청약");
  return [...close, ...labelled(sigs, (k) => k.startsWith("sub:general:"), "시연용 지갑 일반 청약", new Set(close.map((t) => t.signature)))];
};

/** 셋째 누름(8단계): [마감 + 배정] → [남은 배정 + 대금 나누기 + 풀(상장)]. 왕복 2번 */
const step3: StepRun = async (s, reg, stage) => {
  const db = getDb();
  const mint = pk(s.jaemoMint!);
  const tourist = pk(s.walletAddress);
  const owners = [tourist, ...reg.wallets.demo.map((w) => pk(w.address))];
  stage.progress("청약을 마감하고 배정하는 중");
  const compliance = complianceKeypair(reg);
  const lp = walletKeypair(reg.wallets.dbsec);
  const shop = pk(reg.wallets.shops.jaemo.address);
  const krwMint = pk(reg.krwMint);
  const [round, prep, pool] = await Promise.all([
    ito.settleAll(mint, owners, compliance),
    ito.listPrepUnits(mint, { lp: lp.publicKey, shop, krwMint }),
    poolUnitIfMissing(reg, mint),
  ]);
  const list = await ito.listUnit(mint, round.ito, { lp, shop, krwMint, compliance });
  // 상장(last)은 배정과 상장 준비(풀, 공급자의 보유 계좌)가 모두 확인된 뒤에
  const sigs = await stage.send([...round.units, ...prep, ...pool], {
    first: round.close,
    last: list,
    labels: { rest: "남은 청약금을 돌려주고 대금을 나누는 중" },
  });
  await recordAllocations(s, mint, tourist, round.ito.priceKrw, sigs);
  await db.update(sessions).set({ jaemoPool: P.poolPda(mint).toBase58() }).where(eq(sessions.id, s.id));
  stage.progress("상장했어요");
  return [
    ...labelled(sigs, (k) => k === ito.closeKey(P.PHASE.general), "청약 마감·배정·발행"),
    ...labelled(sigs, (k) => k === "list", "대금 나누기·마켓 상장(DB증권이 가게에게서 빌린 유동성으로)"),
  ];
};

/** 관광객의 배정 기록(공고 화면의 "배정 20, 환불 0"). 앞선 시도에서 배정됐어도 그 서명으로 한 번만 적는다 */
async function recordAllocations(s: SessionRow, mint: PublicKey, tourist: PublicKey, price: number, sigs: Map<string, string>) {
  const db = getDb();
  const [[mine], existing] = await Promise.all([
    P.fetchSubs(mint, [tourist]),
    db.select().from(txs).where(and(eq(txs.sessionId, s.id), eq(txs.kind, "allocate"))),
  ]);
  for (const [ph, sub] of mine.entries()) {
    if (!sub?.settled) continue;
    const period = ph === P.PHASE.priority ? "priority" : "general";
    const sig = sigs.get(ito.settleKey(tourist, ph as P.PhaseNum));
    if (!sig || existing.some((t) => (t.meta as { period?: string }).period === period)) continue;
    await db.insert(txs).values({
      sessionId: s.id,
      kind: "allocate",
      label: "배정",
      signature: sig,
      meta: { itoId: "jaemo", period, allocated: sub.allocated, refunded: (sub.requested - sub.allocated) * price, price },
    });
  }
}

/** 넷째 누름(10단계): 한 달 뒤. [시연용 지갑 매수 + 배당 선언] → [배당 지급]. 왕복 2번 */
const step4: StepRun = async (s, reg, stage) => {
  const db = getDb();
  const mint = pk(s.jaemoMint!);
  const krwMint = pk(reg.krwMint);
  const buyers = demoWallets(reg, "boost");
  const shop = walletKeypair(reg.wallets.shops.jaemo);
  stage.progress("한 달 동안 사람들이 이재모피자 토큰을 사는 중, 가게가 배당금을 내는 중");
  const [declare] = await Promise.all([
    ito.declareUnit(mint, { shop, round: 1, perToken: JAEMO.dividendPerToken }),
    topUpKrw(reg, buyers.map((k) => k.publicKey), 30_000_000n),
    topUpKrw(reg, [shop.publicKey], BigInt((JAEMO.offerQty + JAEMO.liquidityQty) * JAEMO.dividendPerToken)),
  ]);
  // 매수(값이 오른다)와 배당 선언(발행량 × 100원을 계약에 넣음)은 서로 기다릴 필요가 없다
  // 사는 지갑은 가게 토큰 보유 계좌가 있어야 한다(양도 제한: 명부에 열린 KYC 투자자의 계좌로만 토큰이 간다)
  const opened = await ito.hasHolding(mint, buyers.map((k) => k.publicKey));
  const boosts: IxUnit[] = await Promise.all(
    buyers.map(async (k, i) => ({
      key: `boost:${i}`,
      ixs: [
        ...(opened[i] ? [] : [ensureShareAtaIx(mint, k.publicKey), await P.ixOpenHolding(mint, k.publicKey)]),
        await P.ixSwap({ shareMint: mint, user: k.publicKey, krwToShare: true, exactOut: true, amount: JAEMO.boostBuys[i], limit: 50_000_000 }),
      ],
      signers: [k],
    })),
  );
  await stage.send([...boosts, ...(declare ? [declare] : [])]);
  stage.progress("계약이 보유 수량대로 배당을 나누는 중");

  // 지급은 매수가 끝난 뒤의 보유 수량으로(풀에 든 몫은 유동성 공급자 DB증권에게)
  const tourist = pk(s.walletAddress);
  const dbsec = pk(reg.wallets.dbsec.address);
  const pay = await ito.payAll(mint, { round: 1, holders: [tourist, ...reg.wallets.demo.map((w) => pk(w.address)), dbsec], lp: dbsec, krwMint });
  const sigs = await stage.send(pay.units);
  stage.progress("배당을 나눴어요");

  const touristKey = pay.payKeys.get(tourist.toBase58());
  const touristSig = touristKey ? sigs.get(touristKey) : undefined;
  const qty = pay.held.get(tourist.toBase58()) ?? 0;
  if (touristSig && qty > 0) {
    const existing = await db.select().from(txs).where(and(eq(txs.sessionId, s.id), eq(txs.kind, "dividend")));
    if (!existing.length) {
      await db.insert(txs).values({
        sessionId: s.id,
        kind: "dividend",
        label: "배당",
        signature: touristSig,
        meta: { amount: qty * JAEMO.dividendPerToken, perToken: JAEMO.dividendPerToken, qty },
      });
    }
  }
  return [
    ...labelled(sigs, (k) => k.startsWith("boost:"), "시연용 지갑 매수"),
    ...labelled(sigs, (k) => k.startsWith("declare:"), `배당 선언(${manwon(EXPECTED.dividendTotal)})`),
    ...(touristSig ? [{ signature: touristSig, label: "배당 지급" }] : []),
  ];
};

const STEPS: { total: number; run: StepRun }[] = [
  { total: 3, run: step1 },
  { total: 2, run: step2 },
  { total: 3, run: step3 },
  { total: 3, run: step4 },
];
