// 명령 단위 보내기(app/.server/real/chain/units.ts)와 거래 보내기(connection.ts)를 LiteSVM 위에서 확인한다(SOL 안 씀).
//  - 크기대로 묶기, 먼저·마지막 거래의 순서
//  - 하나가 실패해도 보내는 중인 거래가 모두 끝난 뒤에 던진다
//  - 기록기로 이어서 돌기: 들어간 뒤 기록하기 전에 멈춘 단위는 다시 보내지 않는다
//  - 같은 내용을 연달아 보내도 두 번 다 실행된다
import { bootHarness, type Harness } from "../support/harness";

import { type PublicKey, Transaction } from "@solana/web3.js";
import { expect, test } from "@playwright/test";

import { awaitSignature, sendIxs, type Signed, txFits } from "../../app/.server/real/chain/connection";
import { ata, balances, mintToIxs } from "../../app/.server/real/chain/tokens";
import { type IxUnit, packUnits, type Recorder, sendUnits } from "../../app/.server/real/chain/units";
import { intentOfInstructions } from "../support/litesvm-connection";

let h: Harness;

test.beforeAll(async () => {
  h = await bootHarness();
});

test.beforeEach(async () => {
  await h.reset();
});

/** KRW를 찍는 단위(찍기는 멱등이 아니라 두 번 실행되면 두 배로 보인다). 단위마다 받는 지갑이 다르다 */
type MintUnit = IxUnit & { to: PublicKey; amount: bigint };
const mintUnit = (key: string, to: PublicKey, amount: bigint): MintUnit => ({ key, to, amount, ixs: mintToIxs(h.krwMint, to, amount) });
const krw = async (o: PublicKey) => (await balances(o, [h.krwMint]))[0];
/** 체인에서 바로 읽는 KRW 잔액(거래를 보내는 중에도 쓸 수 있게 동기) */
const krwNow = (o: PublicKey) => {
  const a = h.chain.account(ata(h.krwMint, o));
  return a ? a.data.readBigUInt64LE(64) : 0n;
};
/** 단위가 몇 번 실행됐는지(받는 지갑의 잔액 변화 / 찍는 양). 여러 단위가 한 거래에 묶여도 단위마다 센다 */
const startCount = (units: MintUnit[]) => {
  const before = new Map(units.map((u) => [u.key, krwNow(u.to)]));
  return (u: MintUnit) => Number((krwNow(u.to) - before.get(u.key)!) / u.amount);
};

/** 보낸 거래마다 그 안에 든 단위 이름(받는 토큰 계정으로 가린다) */
function sentOrder(units: { key: string; to: PublicKey }[]) {
  const order: string[][] = [];
  h.rpc.onCall = (method, args) => {
    if (method !== "sendRawTransaction") return;
    const tx = Transaction.from(Buffer.from(args[0] as Uint8Array));
    const dest = (u: { to: PublicKey }) => ata(h.krwMint, u.to);
    const keys = units.filter((u) => tx.instructions.some((ix) => ix.keys.some((k) => k.pubkey.equals(dest(u))))).map((u) => u.key);
    if (keys.length) order.push(keys);
  };
  return order;
}

test("묶기: 단위를 쪼개지 않고 순서대로 크기 한도 안에 채운다", () => {
  // 지갑마다 서명을 받게 해(서명 64바이트씩) 한 거래에 다 들어가지 않게
  const units = h.wallets.demo.map((k, i) => ({ ...mintUnit(`u${i}`, k.publicKey, 1n), signers: [k] }));
  const packed = packUnits(units);
  expect(packed.length).toBeGreaterThan(1);
  expect(packed.flatMap((p) => p.keys)).toEqual(units.map((u) => u.key));
  for (const p of packed) expect(txFits(p.ixs, p.signers)).toBe(true);
  // 앞 거래에 다음 단위 하나를 더하면 넘친다(가능한 만큼 채웠다)
  for (let i = 0; i < packed.length - 1; i++) {
    const next = units.find((u) => u.key === packed[i + 1].keys[0])!;
    expect(txFits([...packed[i].ixs, ...next.ixs], packed[i].signers)).toBe(false);
  }
});

test("먼저·마지막: first가 든 거래가 먼저 확인되고, last가 든 거래는 나머지가 모두 들어간 뒤에 보낸다", async () => {
  const [a, b, c, d, e, f, g] = h.wallets.demo.slice(0, 7).map((k) => k.publicKey);
  // 서명을 받아 거래가 여럿으로 나뉘게
  const signer = (i: number) => [h.wallets.demo[i]];
  const first = { ...mintUnit("first", a, 1n), signers: signer(0) };
  const middle = [b, c, d, e, f].map((o, i) => ({ ...mintUnit(`m${i}`, o, 1n), signers: signer(i + 1) }));
  const last = { ...mintUnit("last", g, 1n), signers: signer(6) };
  const all = [first, ...middle, last];
  const count = startCount(all);
  const order = sentOrder(all);
  let doneBeforeLast: string[] | null = null;
  const inner = h.rpc.onCall!;
  h.rpc.onCall = (method, args) => {
    inner(method, args);
    if (method === "sendRawTransaction" && order.at(-1)?.includes("last") && !doneBeforeLast) {
      doneBeforeLast = all.filter((u) => count(u) === 1).map((u) => u.key);
    }
  };
  const sigs = await sendUnits(middle, { first, last });
  expect(order.length).toBeGreaterThanOrEqual(2); // first가 든 거래와 last가 든 거래는 다르다
  expect(order[0]).toContain("first");
  expect(order.at(-1)).toContain("last");
  // 마지막 거래를 보낼 때 그 거래 밖의 단위는 모두 들어가 있었다
  expect(doneBeforeLast!.sort()).toEqual(all.filter((u) => !order.at(-1)!.includes(u.key)).map((u) => u.key).sort());
  expect(new Set(sigs.keys())).toEqual(new Set(all.map((u) => u.key)));
  for (const u of all) expect(count(u)).toBe(1);
});

test("하나가 거절돼도 보내는 중인 다른 거래가 확인될 때까지 기다린 뒤 던진다", async () => {
  // 시연용 지갑 10개가 서명하는 찍기(서명이 늘어 거래가 여럿으로 나뉜다)
  const units = h.wallets.demo.map((k, i) => ({ ...mintUnit(`s${i}`, k.publicKey, 1n), signers: [k] }));
  const packed = packUnits(units);
  expect(packed.length).toBeGreaterThan(1);
  const bad = packed[0].keys;
  const badSigners = units.filter((u) => bad.includes(u.key)).map((u) => u.signers[0].publicKey);
  h.rpc.faults.confirmLagPolls = 3; // 들어간 거래도 처음 세 번의 상태 조회에서는 processed(확인이 늦다)
  h.rpc.onCall = (method, args) => {
    if (method !== "sendRawTransaction") return;
    const tx = Transaction.from(Buffer.from(args[0] as Uint8Array));
    if (tx.signatures.some((sg) => badSigners.some((b) => sg.publicKey.equals(b)))) {
      throw new Error("Transaction simulation failed: Error processing Instruction 1: custom program error: 0x1");
    }
  };
  const rows = new Map<string, { status: string; signature?: string; height?: number }>();
  const count = startCount(units);
  const err = await sendUnits(units, { recorder: memoryRecorder(rows) }).catch((e: Error) => e);
  expect(err).toBeInstanceOf(Error);
  // 던진 때 나머지 거래는 모두 확인까지 끝나 기록돼 있다(보내는 중인 거래를 남기지 않는다)
  for (const u of units) {
    expect(count(u)).toBe(bad.includes(u.key) ? 0 : 1);
    expect(rows.get(u.key)?.status).toBe(bad.includes(u.key) ? "failed" : "confirmed");
  }
});

/**
 * step_jobs와 같은 뜻의 메모리 기록기. crashOn 단위가 든 거래는 '들어간 뒤 확인을 적기 전에 프로세스가 멈춤'을 흉내 낸다:
 * confirm이 던지고, 멈춘 프로세스는 실패도 적지 못한다(기록은 "sent"로 남는다).
 */
function memoryRecorder(rows: Map<string, { status: string; signature?: string; height?: number }>, crashOn?: string): Recorder {
  return {
    async confirmed() {
      const out = new Map<string, string>();
      for (const [key, r] of rows) {
        if (r.status === "confirmed") out.set(key, r.signature!);
        else if (r.status === "sent") {
          const res = await awaitSignature(r.signature!, r.height!);
          rows.set(key, { ...r, status: res === "confirmed" ? "confirmed" : "expired" });
          if (res === "confirmed") out.set(key, r.signature!);
        }
      }
      return out;
    },
    async sent(keys, s: Signed) {
      for (const k of keys) rows.set(k, { status: "sent", signature: s.signature, height: s.lastValidBlockHeight });
    },
    async confirm(keys, signature) {
      if (crashOn && keys.includes(crashOn)) throw new Error("멈춤(흉내)");
      for (const k of keys) rows.set(k, { status: "confirmed", signature });
    },
    async fail(keys, error) {
      if (crashOn && keys.includes(crashOn)) return;
      for (const k of keys) rows.set(k, { status: "failed", signature: error });
    },
  };
}

test("이어서 돌기: 들어간 뒤 기록하기 전에 멈춘 단위는 다시 돌 때 결과를 확인하고 다시 보내지 않는다", async () => {
  const units = h.wallets.demo.slice(0, 3).map((k, i) => ({ ...mintUnit(`r${i}`, k.publicKey, 100n), signers: [k] }));
  const count = startCount(units);
  const rows = new Map<string, { status: string; signature?: string; height?: number }>();
  await expect(sendUnits(units, { recorder: memoryRecorder(rows, "r1") })).rejects.toThrow("멈춤");
  expect(rows.get("r1")?.status).toBe("sent"); // 서명은 보내기 전에 적혀 있다
  const sigs = await sendUnits(units, { recorder: memoryRecorder(rows) });
  for (const u of units) expect(count(u)).toBe(1);
  expect(sigs.get("r1")).toBe(rows.get("r1")!.signature);
});

test("B1: 상태 조회 429 뒤에도, 응답을 잃어도 한 번만 실행되고 성공한다(RPC 둘)", async () => {
  const to = h.wallets.demo[9].publicKey;
  const u = mintUnit("x", to, 777n);
  const before = await krw(to);
  h.rpc.faults.statusErrorsLeft = 3;
  h.rpc.faults.sendThrowsAfterLanding = 1;
  await sendIxs(u.ixs);
  expect(h.chain.executedIntentCount(intentOfInstructions(u.ixs, h.ops.publicKey))).toBe(1);
  expect((await krw(to)) - before).toBe(777n);
});

test("같은 내용을 연달아 보내도 두 번 다 실행된다(블록해시가 같아 바이트가 같아지면 다른 블록해시로 서명)", async () => {
  const to = h.wallets.demo[8].publicKey;
  const u = mintUnit("same", to, 500n);
  const before = await krw(to);
  const a = await sendIxs(u.ixs);
  const b = await sendIxs(u.ixs);
  expect(a).not.toBe(b);
  expect(h.chain.executedIntentCount(intentOfInstructions(u.ixs, h.ops.publicKey))).toBe(2);
  expect((await krw(to)) - before).toBe(1_000n);
});
