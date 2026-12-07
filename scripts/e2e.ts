// devnet 통합 스크립트: 시나리오 11단계를 진짜 서비스로 처음부터 끝까지 돌린다(docs/DECISIONS.md "테스트").
//   pnpm e2e
// 끝에 PRD 10장의 숫자(토큰 20개, 값 약 13,000, 배당 2,000 — app/.server/real/plan.ts의 EXPECTED)를 확인한다.
import { JAEMO } from "../app/.server/real/config";
import { EXPECTED, TOURIST_PRIORITY_QTY } from "../app/.server/real/plan";
import { createRealService } from "../app/.server/real/service";

const svc = createRealService();
const links: string[] = [];

function show(label: string, r: { ok: boolean; txs?: { explorerUrl: string; label: string }[]; error?: string }) {
  if (!r.ok) throw new Error(`${label} 실패: ${r.error}`);
  r.txs?.forEach((t) => links.push(`${label} · ${t.label}: ${t.explorerUrl}`));
  console.log(`✓ ${label}`);
}

function check(name: string, cond: boolean, detail: string) {
  console.log(`${cond ? "✓" : "✗"} ${name}: ${detail}`);
  if (!cond) process.exitCode = 1;
}

async function main() {
  const t0 = Date.now();
  // 1. 가입, 본인확인, 지갑
  const v = await svc.createViewer();
  await svc.verify(v.id);
  console.log(`✓ 1 가입 viewer=${v.id.slice(0, 8)} wallet=${v.walletAddress}`);

  // 2. 시연용 충전 500 USDC, 300 USDC 환전
  show("2 시연용 충전", await svc.demoTopUp(v.id));
  show("2 환전 300 USDC", await svc.exchange(v.id, "USDC", 300));

  // 3. 이재모피자 검색
  const found = await svc.searchPlaces(v.id, "이재모피자");
  const jaemo = found.find((p) => p.name === "이재모피자 본점");
  check("3 검색", !!jaemo && jaemo.stage === "collecting", `${jaemo?.name} ${jaemo?.stage} 좋아요 ${jaemo?.likes}`);

  // 4. QR 결제 + 좋아요
  const target = await svc.demoPayTarget();
  const resolved = await svc.resolvePayQr(target.qrPayload);
  check("4 QR 해석", resolved?.shopName === "이재모피자 본점", target.qrPayload.slice(0, 60) + "…");
  show("4 결제 32,000원", await svc.pay(v.id, target.shopWallet, 32_000));
  const liked = await svc.like(v.id, target.placeId);
  check("4 좋아요", liked.ok, liked.ok ? `${liked.likes}` : liked.error);

  // 5. [다음 단계로] 첫째
  let st = await svc.advanceDemo(v.id);
  check("5 첫째 누름", st.step === 1, `${st.title} (거래 ${st.lastTxs.length}건) ${Math.round((Date.now() - t0) / 1000)}s`);
  st.lastTxs.forEach((t) => links.push(`5 · ${t.label}: ${t.explorerUrl}`));
  const wallet1 = await svc.getWallet(v.id);
  check("5 우선 배정 알림", wallet1.notices.some((n) => n.kind === "priority"), wallet1.notices.map((n) => n.title).join(" / "));

  // 6. 우선 청약 20개
  show(`6 우선 청약 ${TOURIST_PRIORITY_QTY}개`, await svc.subscribe(v.id, "jaemo", TOURIST_PRIORITY_QTY));

  // 7. [다음 단계로] 둘째
  st = await svc.advanceDemo(v.id);
  check("7 둘째 누름", st.step === 2, `${st.title} ${Math.round((Date.now() - t0) / 1000)}s`);
  const ito2 = await svc.getIto(v.id, "jaemo");
  check("7 진행률", Math.round(ito2!.progressPct) === 100, `${ito2!.progressPct.toFixed(2)}%`);

  // 8. [다음 단계로] 셋째: 배정, 발행, 상장
  st = await svc.advanceDemo(v.id);
  check("8 셋째 누름", st.step === 3, `${st.title} ${Math.round((Date.now() - t0) / 1000)}s`);
  st.lastTxs.forEach((t) => links.push(`8 · ${t.label}: ${t.explorerUrl}`));
  const ito3 = await svc.getIto(v.id, "jaemo");
  const mine = ito3!.my.find((m) => m.period === "priority");
  check("8 배정", mine?.allocated === EXPECTED.touristAllocated, `배정 ${mine?.allocated}, 환불 ${mine?.refunded}`);
  const m3 = await svc.getMarketItem(v.id, "jaemo");
  check("8 상장 값", Math.round(m3!.price) === JAEMO.price, `${m3!.price} KRW, 보유 ${m3!.holding}`);

  // 9. 떠날 때: 씨앗호떡 바스켓 2개 사고, 남은 KRW 일부를 USDC로
  const q = await svc.quote(v.id, "hotteok", "buy", 2);
  show(`9 바스켓 2개 매수(${q.krw}원)`, await svc.trade(v.id, "hotteok", "buy", 2));
  const w9 = await svc.getWallet(v.id);
  show(`9 KRW→USDC ${Math.floor(w9.krw / 2)}원`, await svc.exchange(v.id, "KRW", Math.floor(w9.krw / 2)));

  // 10. [다음 단계로] 넷째: 한 달 뒤
  st = await svc.advanceDemo(v.id);
  check("10 넷째 누름", st.step === 4 && st.finished, `${st.title} ${Math.round((Date.now() - t0) / 1000)}s`);
  st.lastTxs.forEach((t) => links.push(`10 · ${t.label}: ${t.explorerUrl}`));

  // 11. 내 자산
  const pf = await svc.getPortfolio(v.id);
  const h = pf.holdings.find((x) => x.marketId === "jaemo");
  check(`11 이재모피자 ${EXPECTED.touristAllocated}개`, h?.qty === EXPECTED.touristAllocated, `${h?.qty}개`);
  check(`11 값 약 ${Math.round(EXPECTED.priceAfterBoost).toLocaleString()}`, !!h && Math.abs(h.price - EXPECTED.priceAfterBoost) < EXPECTED.priceAfterBoost * 0.002, `${h?.price.toFixed(1)} KRW, 평가 ${Math.round(h?.value ?? 0)}원, 수익률 ${h?.returnPct.toFixed(1)}%`);
  const div = pf.dividends[0];
  check(`11 배당 ${EXPECTED.touristDividend.toLocaleString()}`, div?.amount === EXPECTED.touristDividend, `${div?.label} ${div?.amount}원`);
  const basket = pf.holdings.find((x) => x.marketId === "hotteok");
  check("11 바스켓", basket?.qty === 2, `${basket?.qty}개 @ ${basket?.price.toFixed(0)}`);

  console.log(`\n총 ${Math.round((Date.now() - t0) / 1000)}초\n검증 기록:`);
  links.forEach((l) => console.log("  " + l));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
