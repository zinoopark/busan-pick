// 계약(Anchor busan_pick)을 쓰는 부분: ITO, 마켓(AMM), 배당, 시연 단계.
// IDL이 오면 채운다. 지금은 화면이 깨지지 않게 최소한만 돌려준다.
import type { Keypair } from "@solana/web3.js";
import { and, eq, lte } from "drizzle-orm";

import type {
  DemoState,
  ItoListItem,
  ItoNotice,
  ItoStage,
  MarketItem,
  Portfolio,
  TradeQuote,
  TradeSide,
  Tx,
} from "~/lib/types";
import { decryptSecret } from "./chain/keys";
import { JAEMO, SHARED_SHOPS } from "./config";
import { getDb, schema } from "./db";

type SessionRow = typeof schema.sessions.$inferSelect;

const notReady = (what: string) => new Error(`${what}: 계약 연결 전입니다`);

export function sessionKeypair(s: SessionRow): Keypair {
  return decryptSecret(s.walletSecretEnc);
}

/** 우선 청약 대상: DB증권이 제안한 때(첫 누름) 전에 이재모피자에 좋아요를 누른 회차 */
export async function isEligible(s: SessionRow): Promise<boolean> {
  if (!s.proposedAt) return false;
  const rows = await getDb()
    .select()
    .from(schema.likes)
    .where(
      and(
        eq(schema.likes.sessionId, s.id),
        eq(schema.likes.placeId, JAEMO.placeId),
        lte(schema.likes.createdAt, s.proposedAt),
      ),
    );
  return rows.length > 0;
}

export type StageInfo = { stage: ItoStage | null; itoId?: string; marketId?: string; price?: number; changePct?: number };

export async function placeStages(s: SessionRow, placeIds: string[]): Promise<Map<string, StageInfo>> {
  const out = new Map<string, StageInfo>();
  for (const id of placeIds) {
    if (id === JAEMO.placeId) {
      out.set(id, s.step === 0 ? { stage: "collecting" } : s.step <= 2 ? { stage: "subscribing", itoId: "jaemo" } : { stage: "trading", marketId: "jaemo" });
      continue;
    }
    const shop = SHARED_SHOPS.find((x) => x.placeId === id);
    if (!shop) continue;
    if (shop.state === "trading") out.set(id, { stage: "trading", marketId: shop.key });
    else if (shop.state === "subscribing") out.set(id, { stage: "subscribing", itoId: shop.key });
    else out.set(id, { stage: "collecting" });
  }
  return out;
}

export async function listItos(_s: SessionRow): Promise<ItoListItem[]> { throw notReady("ITO 목록"); }
export async function getIto(_s: SessionRow, _id: string): Promise<ItoNotice | null> { throw notReady("ITO 공고"); }
export async function subscribe(_s: SessionRow, _id: string, _qty: number): Promise<Tx[]> { throw notReady("청약"); }
export async function listMarket(_s: SessionRow): Promise<MarketItem[]> { throw notReady("마켓"); }
export async function getMarketItem(_s: SessionRow, _id: string): Promise<MarketItem | null> { throw notReady("마켓"); }
export async function quote(_s: SessionRow, _id: string, _side: TradeSide, _qty: number): Promise<TradeQuote> { throw notReady("견적"); }
export async function trade(_s: SessionRow, _id: string, _side: TradeSide, _qty: number): Promise<{ txs: Tx[]; quote: TradeQuote }> { throw notReady("거래"); }
export async function getPortfolio(_s: SessionRow): Promise<Portfolio> { throw notReady("내 자산"); }
export async function getDemoState(_s: SessionRow): Promise<DemoState> { throw notReady("시연"); }
export async function advanceDemo(_s: SessionRow): Promise<DemoState> { throw notReady("시연"); }
