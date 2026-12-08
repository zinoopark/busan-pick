// 진짜 구현: Neon(DB) + 솔라나 devnet + 카카오 로컬.
// 계약(Anchor)이 필요한 ITO·마켓·내 자산은 ./onchain.ts, [다음 단계로]는 ./demo.ts에 있다.
import { randomUUID } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { waitUntil } from "@vercel/functions";
import { and, count, eq, gt, inArray, or, sql } from "drizzle-orm";

import type {
  ActionResult,
  Notice,
  PayTarget,
  PlaceDetail,
  PlaceSummary,
  Tx,
  Viewer,
} from "~/lib/types";
import type { BusanPickService } from "../service";
import { explorerTxUrl, sendIxs } from "./chain/connection";
import { encryptSecret } from "./chain/keys";
import { balances, ensureAtaIx, mintToIxs, transferIx } from "./chain/tokens";
import {
  DEMO_TOPUP_USDC,
  JAEMO,
  KRW_DECIMALS,
  RATE_KRW_PER_USDC,
  SHARED_SHOPS,
  USDC_DECIMALS,
} from "./config";
import { apiCtx } from "../api-log";
import { translatePlaceNames } from "../ai/translate";
import { DICT } from "~/lib/i18n/dict";
import { getDb, schema } from "./db";
import { findPlaceImage, kakaoPlaceUrl, searchBusanEateries } from "./kakao";
import * as demo from "./demo";
import * as onchain from "./onchain";
import { jaemoNotices, NOTICE_TEXT } from "./plan";
import { sendUnits } from "./chain/units";
import { complianceKeypair, loadRegistry, pk, walletKeypair } from "./registry";
import * as ito from "./ito";

const { viewers, sessions, places, likes, txs } = schema;
type SessionRow = typeof sessions.$inferSelect;

const USDC_UNIT = 10 ** USDC_DECIMALS;

// ─── 공용 ─────────────────────────────────────────────────────

export async function sessionOf(viewerId: string): Promise<SessionRow> {
  const db = getDb();
  const [v] = await db.select().from(viewers).where(eq(viewers.id, viewerId));
  if (!v?.currentSessionId) throw new Error("참가자나 시연 회차가 없습니다");
  const [s] = await db.select().from(sessions).where(eq(sessions.id, v.currentSessionId));
  if (!s) throw new Error("시연 회차가 없습니다");
  return s;
}

export function touristKeypair(s: SessionRow): Keypair {
  return onchain.sessionKeypair(s);
}

export async function recordTx(
  sessionId: string | null,
  kind: string,
  label: string,
  signature: string,
  meta: Record<string, unknown> = {},
): Promise<Tx> {
  await getDb().insert(txs).values({ sessionId, kind, label, signature, meta });
  return { signature, label, explorerUrl: explorerTxUrl(signature) };
}

function fail(error: unknown): { ok: false; error: string } {
  const msg = error instanceof Error ? error.message : String(error);
  console.error("[busanpick]", msg);
  return { ok: false, error: friendly(msg) };
}

function friendly(msg: string): string {
  if (/잔액|insufficient/i.test(msg)) return "잔액이 모자라요.";
  if (/429|Too Many/i.test(msg)) return "요청이 몰려서 잠시 막혔어요. 조금 뒤 다시 해 주세요.";
  return msg.length < 80 ? msg : "처리하지 못했어요. 잠시 뒤 다시 해 주세요.";
}

async function newSession(viewerId: string) {
  const kp = Keypair.generate();
  const id = randomUUID();
  const db = getDb();
  await db.insert(sessions).values({
    id,
    viewerId,
    walletAddress: kp.publicKey.toBase58(),
    walletSecretEnc: encryptSecret(kp),
  });
  await db.update(viewers).set({ currentSessionId: id }).where(eq(viewers.id, viewerId));
  return { id, walletAddress: kp.publicKey.toBase58() };
}

function toViewer(v: typeof viewers.$inferSelect, s: { id: string; walletAddress: string }): Viewer {
  return { id: v.id, verified: v.verified, sessionId: s.id, walletAddress: s.walletAddress };
}

/** 가게 지갑 → 가게 정보 */
async function shopByWallet(address: string): Promise<PayTarget | null> {
  const reg = await loadRegistry();
  for (const [key, w] of Object.entries(reg.wallets.shops)) {
    if (w.address !== address) continue;
    if (key === "jaemo") return { shopWallet: address, shopName: JAEMO.name, placeId: JAEMO.placeId };
    const s = SHARED_SHOPS.find((x) => x.key === key);
    if (s) return { shopWallet: address, shopName: s.name, placeId: s.placeId };
  }
  return null;
}

// ─── 맛집: 좋아요 수와 ITO 단계 ─────────────────────────────────

async function likeCounts(placeIds: string[]): Promise<Map<string, number>> {
  if (placeIds.length === 0) return new Map();
  const rows = await getDb()
    .select({ placeId: likes.placeId, n: count() })
    .from(likes)
    .where(inArray(likes.placeId, placeIds))
    .groupBy(likes.placeId);
  return new Map(rows.map((r) => [r.placeId, Number(r.n)]));
}

async function myLikes(sessionId: string, placeIds: string[]): Promise<Set<string>> {
  if (placeIds.length === 0) return new Set();
  const rows = await getDb()
    .select({ placeId: likes.placeId })
    .from(likes)
    .where(and(eq(likes.sessionId, sessionId), inArray(likes.placeId, placeIds)));
  return new Set(rows.map((r) => r.placeId));
}

/** 사진을 아직 안 찾은 가게(image_url이 null)의 사진을 찾아 적고, 적은 값을 넣은 행을 돌려준다. */
export async function fillPlaceImages(rows: (typeof places.$inferSelect)[]) {
  const todo = rows.filter((r) => r.imageUrl === null);
  if (todo.length === 0) return rows;
  const found = await Promise.all(todo.map((r) => findPlaceImage(r.name, r.category)));
  const db = getDb();
  const got = new Map<string, string>();
  await Promise.all(
    todo.map((r, i) => {
      const url = found[i];
      if (url === null) return; // 실패: 다음에 다시
      got.set(r.id, url);
      return db.update(places).set({ imageUrl: url }).where(eq(places.id, r.id));
    }),
  );
  return rows.map((r) => (got.has(r.id) ? { ...r, imageUrl: got.get(r.id)! } : r));
}

/** 이름·분류 번역이 아직 없고 사전에도 없는 가게를 AI로 옮겨 적는다(40곳씩 한 번에). */
export async function fillPlaceNames(rows: (typeof places.$inferSelect)[]) {
  const todo = rows.filter((r) => r.nameI18n === null && !(r.name in DICT));
  if (todo.length === 0) return rows;
  const got = new Map<string, NonNullable<(typeof places.$inferSelect)["nameI18n"]>>();
  for (let i = 0; i < todo.length; i += 40) {
    const found = await translatePlaceNames(todo.slice(i, i + 40));
    if (!found) continue; // 실패: 다음에 다시
    for (const [id, v] of found) got.set(id, v);
  }
  const db = getDb();
  await Promise.all([...got].map(([id, v]) => db.update(places).set({ nameI18n: v }).where(eq(places.id, id))));
  return rows.map((r) => (got.has(r.id) ? { ...r, nameI18n: got.get(r.id)! } : r));
}

/** 이 요청의 언어로 가게 이름·분류(사전에 있으면 화면의 t()가 옮기므로 한국어 그대로) */
function localName(r: typeof places.$inferSelect): { name: string; category: string } {
  const locale = apiCtx().locale;
  const v = locale && locale !== "ko" ? r.nameI18n?.[locale as "en" | "ja" | "zh-TW"] : undefined;
  return {
    name: v && !(r.name in DICT) ? v.name : r.name,
    category: v?.category && !(r.category in DICT) ? v.category : r.category,
  };
}

async function summarize(
  s: SessionRow,
  rows: (typeof places.$inferSelect)[],
): Promise<PlaceSummary[]> {
  const ids = rows.map((r) => r.id);
  const [counts, mine] = await Promise.all([likeCounts(ids), myLikes(s.id, ids)]);
  const stages = await onchain.placeStages(s, ids);
  return rows.map((r) => {
    const liked = mine.has(r.id);
    // 이재모피자는 회차마다 따로: 시작 820, 첫 누름 뒤 1,500 (+ 내 좋아요)
    const likesN =
      r.id === JAEMO.placeId
        ? (s.step >= 1 ? JAEMO.likesAfter : JAEMO.likesBefore) + (liked ? 1 : 0)
        : r.baseLikes + (counts.get(r.id) ?? 0);
    return {
      id: r.id,
      ...localName(r),
      address: r.roadAddress || r.address,
      imageUrl: r.imageUrl || undefined,
      likes: likesN,
      liked,
      stage: null,
      ...stages.get(r.id),
    };
  });
}

// ─── 서비스 ───────────────────────────────────────────────────

export function createRealService(): BusanPickService {
  return {
    async getViewer(viewerId) {
      const db = getDb();
      const [v] = await db.select().from(viewers).where(eq(viewers.id, viewerId));
      if (!v?.currentSessionId) return null;
      const [s] = await db.select().from(sessions).where(eq(sessions.id, v.currentSessionId));
      return s ? toViewer(v, s) : null;
    },

    async createViewer() {
      const id = randomUUID();
      await getDb().insert(viewers).values({ id });
      const s = await newSession(id);
      return { id, verified: false, sessionId: s.id, walletAddress: s.walletAddress };
    },

    async verify(viewerId) {
      const db = getDb();
      await db.update(viewers).set({ verified: true }).where(eq(viewers.id, viewerId));
      const s = await sessionOf(viewerId);
      kycInBackground(s.walletAddress);
      return { id: viewerId, verified: true, sessionId: s.id, walletAddress: s.walletAddress };
    },

    async resetDemo(viewerId) {
      const db = getDb();
      const [v] = await db.select().from(viewers).where(eq(viewers.id, viewerId));
      if (!v) throw new Error("참가자가 없습니다");
      const s = await newSession(viewerId);
      if (v.verified) kycInBackground(s.walletAddress);
      return toViewer(v, s);
    },

    // ── 지갑 ──
    async getWallet(viewerId) {
      const s = await sessionOf(viewerId);
      const reg = await loadRegistry();
      const [usdc, krw] = await balances(pk(s.walletAddress), [pk(reg.usdcMint), pk(reg.krwMint)]);
      return {
        address: s.walletAddress,
        usdc: Number(usdc) / USDC_UNIT,
        krw: Number(krw),
        rate: RATE_KRW_PER_USDC,
        notices: await notices(s),
      };
    },

    async demoTopUp(viewerId) {
      try {
        const s = await sessionOf(viewerId);
        const reg = await loadRegistry();
        const owner = pk(s.walletAddress);
        const sig = await sendIxs([
          ...mintToIxs(pk(reg.usdcMint), owner, BigInt(DEMO_TOPUP_USDC * USDC_UNIT)),
          ensureAtaIx(pk(reg.krwMint), owner),
        ]);
        prepareInBackground(s);
        return { ok: true, txs: [await recordTx(s.id, "topup", "시연용 충전", sig, { usdc: DEMO_TOPUP_USDC })] };
      } catch (e) {
        return fail(e);
      }
    },

    async exchange(viewerId, from, amount) {
      try {
        if (!(amount > 0)) throw new Error("금액을 넣어 주세요.");
        const s = await sessionOf(viewerId);
        const reg = await loadRegistry();
        const tourist = touristKeypair(s);
        const ex = walletKeypair(reg.wallets.exchange);
        const usdcMint = pk(reg.usdcMint);
        const krwMint = pk(reg.krwMint);
        const [usdcBal, krwBal] = await balances(tourist.publicKey, [usdcMint, krwMint]);
        const [exUsdc, exKrw] = await balances(ex.publicKey, [usdcMint, krwMint]);

        let ixs;
        let received: number;
        if (from === "USDC") {
          const usdcRaw = BigInt(Math.round(amount * USDC_UNIT));
          if (usdcRaw > usdcBal) throw new Error("USDC 잔액이 모자라요.");
          const krwOut = BigInt(Math.floor((Number(usdcRaw) / USDC_UNIT) * RATE_KRW_PER_USDC));
          received = Number(krwOut);
          ixs = [
            ...(exKrw < krwOut ? mintToIxs(krwMint, ex.publicKey, krwOut * 10n) : []),
            ensureAtaIx(krwMint, tourist.publicKey),
            ensureAtaIx(usdcMint, ex.publicKey),
            transferIx(usdcMint, USDC_DECIMALS, tourist.publicKey, ex.publicKey, usdcRaw),
            transferIx(krwMint, KRW_DECIMALS, ex.publicKey, tourist.publicKey, krwOut),
          ];
        } else {
          const krwIn = BigInt(Math.floor(amount));
          if (krwIn > krwBal) throw new Error("KRW 잔액이 모자라요.");
          const usdcOut = BigInt(Math.floor((Number(krwIn) / RATE_KRW_PER_USDC) * USDC_UNIT));
          received = Number(usdcOut) / USDC_UNIT;
          ixs = [
            ...(exUsdc < usdcOut ? mintToIxs(usdcMint, ex.publicKey, usdcOut * 10n) : []),
            ensureAtaIx(usdcMint, tourist.publicKey),
            ensureAtaIx(krwMint, ex.publicKey),
            transferIx(krwMint, KRW_DECIMALS, tourist.publicKey, ex.publicKey, krwIn),
            transferIx(usdcMint, USDC_DECIMALS, ex.publicKey, tourist.publicKey, usdcOut),
          ];
        }
        const sig = await sendIxs(ixs, [tourist, ex]);
        const tx = await recordTx(s.id, "exchange", "환전", sig, { from, amount, received });
        return { ok: true, txs: [tx], received };
      } catch (e) {
        return fail(e);
      }
    },

    // ── 결제 ──
    async resolvePayQr(payload) {
      const m = /^solana:([1-9A-HJ-NP-Za-km-z]{32,44})(\?.*)?$/.exec(payload.trim());
      if (!m) return null;
      return shopByWallet(m[1]);
    },

    async demoPayTarget() {
      const reg = await loadRegistry();
      const shopWallet = reg.wallets.shops.jaemo.address;
      const qrPayload = `solana:${shopWallet}?spl-token=${reg.krwMint}&label=${encodeURIComponent(JAEMO.name)}`;
      return { shopWallet, shopName: JAEMO.name, placeId: JAEMO.placeId, qrPayload };
    },

    async pay(viewerId, shopWallet, krw) {
      try {
        const target = await shopByWallet(shopWallet);
        if (!target) throw new Error("알 수 없는 가게예요.");
        const amount = BigInt(Math.floor(krw));
        if (amount <= 0n) throw new Error("금액을 넣어 주세요.");
        const s = await sessionOf(viewerId);
        const reg = await loadRegistry();
        const tourist = touristKeypair(s);
        const krwMint = pk(reg.krwMint);
        const [bal] = await balances(tourist.publicKey, [krwMint]);
        if (amount > bal) throw new Error("KRW 잔액이 모자라요.");
        const sig = await sendIxs(
          [
            ensureAtaIx(krwMint, pk(shopWallet)),
            transferIx(krwMint, KRW_DECIMALS, tourist.publicKey, pk(shopWallet), amount),
          ],
          [tourist],
        );
        const tx = await recordTx(s.id, "pay", "결제", sig, { ...target, krw: Number(amount) });
        return { ok: true, txs: [tx] };
      } catch (e) {
        return fail(e);
      }
    },

    // ── 맛집 ──
    async searchPlaces(viewerId, query) {
      const s = await sessionOf(viewerId);
      const found = await searchBusanEateries(query);
      if (found.length === 0) return [];
      const db = getDb();
      await db
        .insert(places)
        .values(
          found.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            address: p.address,
            roadAddress: p.roadAddress,
            phone: p.phone,
            lat: p.lat,
            lng: p.lng,
            placeUrl: p.placeUrl,
          })),
        )
        .onConflictDoUpdate({
          target: places.id,
          set: {
            name: sql`excluded.name`,
            category: sql`excluded.category`,
            address: sql`excluded.address`,
            roadAddress: sql`excluded.road_address`,
            phone: sql`excluded.phone`,
            lat: sql`excluded.lat`,
            lng: sql`excluded.lng`,
            placeUrl: sql`excluded.place_url`,
          },
        });
      const fresh = await db.select().from(places).where(inArray(places.id, found.map((p) => p.id)));
      const [withImages, withNames] = await Promise.all([fillPlaceImages(fresh), fillPlaceNames(fresh)]);
      const names = new Map(withNames.map((r) => [r.id, r.nameI18n]));
      const rows = withImages.map((r) => ({ ...r, nameI18n: names.get(r.id) ?? r.nameI18n }));
      const byId = new Map(rows.map((r) => [r.id, r]));
      return summarize(s, found.map((p) => byId.get(p.id)!).filter(Boolean));
    },

    async rankPlaces(viewerId) {
      const s = await sessionOf(viewerId);
      const db = getDb();
      const liked = db.select({ id: likes.placeId }).from(likes);
      const rows = await db
        .select()
        .from(places)
        .where(or(gt(places.baseLikes, 0), inArray(places.id, liked)));
      const out = await summarize(s, rows);
      return out.sort((a, b) => b.likes - a.likes).slice(0, 30);
    },

    async getPlace(viewerId, placeId) {
      const s = await sessionOf(viewerId);
      const [row] = await getDb().select().from(places).where(eq(places.id, placeId));
      if (!row) return null;
      const [sum] = await summarize(s, [row]);
      const detail: PlaceDetail = {
        ...sum,
        roadAddress: row.roadAddress ?? undefined,
        phone: row.phone ?? undefined,
        lat: row.lat,
        lng: row.lng,
        mapImageUrl: `/api/map/${row.id}`,
        kakaoUrl: row.placeUrl ?? kakaoPlaceUrl(row.id),
      };
      return detail;
    },

    async like(viewerId, placeId) {
      try {
        const s = await sessionOf(viewerId);
        const db = getDb();
        const [row] = await db.select().from(places).where(eq(places.id, placeId));
        if (!row) throw new Error("먼저 가게를 검색해 주세요.");
        await db.insert(likes).values({ placeId, sessionId: s.id }).onConflictDoNothing();
        if (placeId === JAEMO.placeId) prepareInBackground(s);
        const [sum] = await summarize(s, [row]);
        return { ok: true, txs: [], likes: sum.likes };
      } catch (e) {
        return fail(e);
      }
    },

    // ── 계약이 필요한 것 ──
    listItos: (viewerId) => sessionOf(viewerId).then((s) => onchain.listItos(s)),
    getIto: (viewerId, itoId) => sessionOf(viewerId).then((s) => onchain.getIto(s, itoId)),
    async subscribe(viewerId, itoId, qty): Promise<ActionResult> {
      try {
        const s = await sessionOf(viewerId);
        return { ok: true, txs: await onchain.subscribe(s, itoId, qty) };
      } catch (e) {
        return fail(e);
      }
    },
    listMarket: (viewerId) => sessionOf(viewerId).then((s) => onchain.listMarket(s)),
    getMarketItem: (viewerId, id) => sessionOf(viewerId).then((s) => onchain.getMarketItem(s, id)),
    getPriceHistory: (viewerId, id) => sessionOf(viewerId).then((s) => onchain.priceHistory(s, id)),
    quote: (viewerId, id, side, qty) =>
      sessionOf(viewerId).then((s) => onchain.quote(s, id, side, qty)),
    async trade(viewerId, id, side, qty) {
      try {
        const s = await sessionOf(viewerId);
        const r = await onchain.trade(s, id, side, qty);
        return { ok: true, txs: r.txs, quote: r.quote };
      } catch (e) {
        return fail(e);
      }
    },
    getPortfolio: (viewerId) => sessionOf(viewerId).then((s) => onchain.getPortfolio(s)),
    getDemoState: (viewerId) => sessionOf(viewerId).then((s) => demo.getDemoState(s)),
    advanceDemo: (viewerId) => sessionOf(viewerId).then((s) => demo.advanceDemo(s)),
  };
}

/**
 * 본인확인을 마친 지갑을 명부의 투자자(KYC)로 등록한다(준법감시 키 서명, 응답 뒤에).
 * 가게 토큰은 등록된 투자자끼리만 오간다. 실패해도 청약·매매 때 다시 한다(onchain.ts ensureInvestor).
 */
function kycInBackground(walletAddress: string) {
  waitUntil(
    (async () => {
      const reg = await loadRegistry();
      const units = await ito.kycUnits([pk(walletAddress)], complianceKeypair(reg));
      if (units.length) await sendUnits(units);
    })().catch((e) => console.error("[kyc]", e instanceof Error ? e.message : e)),
  );
}

/** 첫 [다음 단계로]를 빠르게: 이재모피자 토큰과 공고를 응답 뒤에 미리 만들어 둔다(./demo.ts prepareJaemo) */
function prepareInBackground(s: SessionRow) {
  if (s.step !== 0 || s.jaemoMint) return;
  waitUntil(demo.prepareJaemo(s).catch((e) => console.error("[prepare]", e instanceof Error ? e.message : e)));
}

// ─── 알림 띠 ──────────────────────────────────────────────────

async function notices(s: SessionRow): Promise<Notice[]> {
  const eligible = s.step === 1 ? await onchain.isEligible(s) : false;
  return jaemoNotices(s.step, eligible).map((kind) => ({
    id: kind === "general" ? "ito" : kind,
    kind: kind === "general" ? "ito" : kind,
    ...NOTICE_TEXT[kind],
    href: kind === "listed" ? "/invest/market/jaemo" : kind === "dividend" ? "/me" : "/invest/ito/jaemo",
  }));
}

