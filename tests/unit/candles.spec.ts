// 값의 흐름 → 캔들(app/lib/candles.ts)과 체인 기록에서 읽는 풀 값(app/.server/real/chart.ts).
//  - 캔들: 시가는 앞 구간의 종가(풀 값은 거래 때만 바뀐다), 거래 없는 구간은 건너뜀, 구간 경계는 한국 시각
//  - 풀 값: 체인의 서명 목록 → 거래 뒤 잔액의 풀 금고 둘. DB에 쌓고 다음에는 새 거래만 읽는다
import { bootHarness, type Harness } from "../support/harness";

import { expect, test } from "@playwright/test";

import { sendIxs } from "../../app/.server/real/chain/connection";
import { ensureShareAtaIx } from "../../app/.server/real/chain/tokens";
import { poolHistory } from "../../app/.server/real/chart";
import * as P from "../../app/.server/real/program";
import { pk } from "../../app/.server/real/registry";
import { formatCandleTime, intervalSec, pickInterval, toCandles } from "../../app/lib/candles";

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const pt = (iso: string, price: number) => ({ t: at(iso), price, signature: iso });

test("캔들: 시가는 앞 구간의 종가, 고가·저가는 시가와 구간 안 값, 거래 없는 구간은 건너뛴다", () => {
  const points = [
    pt("2026-12-07T05:00:10Z", 10_000), // 상장
    pt("2026-12-07T05:00:40Z", 10_300),
    pt("2026-12-07T05:03:05Z", 10_900),
    pt("2026-12-07T05:03:06Z", 10_700),
  ];
  const c = toCandles(points, 60);
  expect(c.map((k) => [k.open, k.high, k.low, k.close, k.trades])).toEqual([
    [10_000, 10_300, 10_000, 10_300, 2],
    [10_300, 10_900, 10_300, 10_700, 2], // 05:01·05:02는 거래가 없어 건너뜀, 시가는 앞 구간 종가
  ]);
  expect(c[1].time - c[0].time).toBe(180);
});

test("캔들: 1일 캔들은 한국 자정에 나뉜다", () => {
  const points = [pt("2026-12-07T14:59:00Z", 10_000), pt("2026-12-07T15:01:00Z", 11_000)]; // 한국 23:59, 다음 날 00:01
  const c = toCandles(points, intervalSec("1d"));
  expect(c).toHaveLength(2);
  expect(formatCandleTime(c[1].time, true)).toMatch(/12\. 8\. 00:00/);
});

test("캔들 크기는 거래 기간에 맞춰: 30분까지 1분, 15시간까지 15분, 3일까지 1시간, 그 뒤 1일", () => {
  const span = (sec: number) => [pt("2026-12-07T00:00:00Z", 1), { t: at("2026-12-07T00:00:00Z") + sec, price: 1, signature: "x" }];
  expect(pickInterval([])).toBe("1m");
  expect(pickInterval(span(20 * 60))).toBe("1m");
  expect(pickInterval(span(4 * 3600))).toBe("15m");
  expect(pickInterval(span(30 * 3600))).toBe("1h");
  expect(pickInterval(span(5 * 86400))).toBe("1d");
});

test.describe("체인 기록에서 읽는 풀 값", () => {
  let h: Harness;
  test.beforeAll(async () => {
    h = await bootHarness();
    await h.seedSharedShops(); // 본전돼지국밥: 상장(풀 10,000) → 값 만들기 매수(약 12,400)
  });
  test.beforeEach(async () => {
    await h.reset();
  });

  test("상장과 거래마다 거래 직후 값(풀 KRW ÷ 토큰), 다음에는 새 거래만 읽는다", async () => {
    const mint = pk(h.reg.shared.bonjeon!.mint);
    const first = await poolHistory(mint, h.krwMint);
    expect(first[0].price).toBe(10_000); // 상장: 유동성 몫 × 공모가
    const [r] = await P.fetchReserves([mint]);
    expect(first[first.length - 1].price).toBeCloseTo(r!.krw / r!.share, 6); // 마지막 = 지금 풀 값
    expect(first.every((p, i) => i === 0 || p.t >= first[i - 1].t)).toBe(true);

    // 한 번 더 부르면 새 거래가 없으니 거래를 다시 읽지 않는다(DB에 쌓인 것)
    const reads = h.rpc.calls.getTransaction ?? 0;
    expect(await poolHistory(mint, h.krwMint)).toEqual(first);
    expect(h.rpc.calls.getTransaction ?? 0).toBe(reads);

    // 시연용 지갑이 50개를 사면 점이 하나 늘고 값이 오른다, 새로 읽는 거래는 그 하나
    const buyer = h.wallets.demo[3];
    await sendIxs(
      [ensureShareAtaIx(mint, buyer.publicKey), await P.ixSwap({ shareMint: mint, user: buyer.publicKey, krwToShare: true, exactOut: true, amount: 50, limit: 10_000_000 })],
      [buyer],
    );
    const next = await poolHistory(mint, h.krwMint);
    expect(next).toHaveLength(first.length + 1);
    expect(next[next.length - 1].price).toBeGreaterThan(first[first.length - 1].price);
    expect((h.rpc.calls.getTransaction ?? 0) + (h.fallback.calls.getTransaction ?? 0) - reads).toBe(1);
  });
});
