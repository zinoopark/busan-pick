// 남용 막기(app/.server/limits.ts). 시험용 SOL은 들지 않는다(DB 기록과 잔액 읽기만).
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { checkLimit, RULES } from "../../app/.server/limits";

const fakeRequest = (ip: string) => new Request("https://busanpick.vercel.app/api/demo", { headers: { "x-forwarded-for": ip } });

test("남용 막기: 같은 IP는 시간 창 안에서 정한 횟수까지만", async () => {
  const ip = `test-${randomUUID()}`;
  const rule = { windowMin: 5, perIp: 3 };
  for (let i = 0; i < 3; i++) expect((await checkLimit(fakeRequest(ip), "signup", undefined, rule)).ok).toBe(true);
  const blocked = await checkLimit(fakeRequest(ip), "signup", undefined, rule);
  expect(blocked).toMatchObject({ ok: false, reason: "ip" });
  // 다른 IP는 영향 없음
  expect((await checkLimit(fakeRequest(`test-${randomUUID()}`), "signup", undefined, rule)).ok).toBe(true);
});

test("남용 막기: 같은 참가자의 [처음으로]는 정한 횟수까지만", async () => {
  const viewer = `viewer-${randomUUID()}`;
  const rule = { windowMin: 5, perIp: 100, perViewer: 2 };
  expect((await checkLimit(fakeRequest(`ip-${randomUUID()}`), "reset", viewer, rule)).ok).toBe(true);
  expect((await checkLimit(fakeRequest(`ip-${randomUUID()}`), "reset", viewer, rule)).ok).toBe(true);
  expect(await checkLimit(fakeRequest(`ip-${randomUUID()}`), "reset", viewer, rule)).toMatchObject({ ok: false, reason: "viewer" });
});

test("남용 막기: ops 지갑 SOL이 하한보다 적으면 거래가 드는 동작을 막는다", async () => {
  const rule = { windowMin: 5, perIp: 100, minOpsSol: 1_000_000 }; // 일부러 터무니없는 하한
  const r = await checkLimit(fakeRequest(`test-${randomUUID()}`), "advance", undefined, rule);
  expect(r).toMatchObject({ ok: false, reason: "sol" });
});

test("남용 막기: 실제 규칙 값", () => {
  // 데모데이 행사장처럼 여럿이 같은 IP를 쓸 때를 생각해 IP 한도는 넉넉하게
  expect(RULES.advance.perIp).toBeGreaterThanOrEqual(120);
  expect(RULES.advance.minOpsSol).toBe(1);
  expect(RULES.topup.minOpsSol).toBe(1);
  expect(RULES.reset.perViewer).toBe(12);
});

test("남용 막기: 테스트용 우회 토큰은 횟수 제한만 건너뛴다(SOL 하한은 그대로)", async () => {
  const { limitBypassToken } = await import("../../app/.server/limits");
  const ip = `test-${randomUUID()}`;
  const req = () => new Request("https://busanpick.vercel.app/", { headers: { "x-forwarded-for": ip, "x-busanpick-limit-bypass": limitBypassToken() } });
  const rule = { windowMin: 5, perIp: 1 };
  expect((await checkLimit(req(), "signup", undefined, rule)).ok).toBe(true);
  expect((await checkLimit(req(), "signup", undefined, rule)).ok).toBe(true); // 한도 1이지만 통과
  expect(await checkLimit(req(), "advance", undefined, { windowMin: 5, perIp: 1, minOpsSol: 1_000_000 })).toMatchObject({ ok: false, reason: "sol" });
  // 틀린 토큰은 막힌다
  const bad = new Request("https://busanpick.vercel.app/", { headers: { "x-forwarded-for": ip, "x-busanpick-limit-bypass": "nope" } });
  expect(await checkLimit(bad, "signup", undefined, rule)).toMatchObject({ ok: false, reason: "ip" });
});
