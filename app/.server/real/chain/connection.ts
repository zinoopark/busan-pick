// RPC 연결과 거래 보내기. 주 RPC는 Chainstack, 막히면 공개 devnet으로 넘긴다(docs/DECISIONS.md).
// 서버리스에서 웹소켓을 쓰지 않도록 거래 확인은 getSignatureStatuses 폴링으로 한다.
import {
  Connection,
  type Keypair,
  type PublicKey,
  type SignatureStatus,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import bs58 from "bs58";

import { opsKeypair } from "./keys";

const PUBLIC_DEVNET = "https://api.devnet.solana.com";

let conns: Connection[] | null = null;

function connections(): Connection[] {
  if (!conns) {
    const urls = [process.env.SOLANA_RPC_URL, PUBLIC_DEVNET].filter(
      (u): u is string => !!u && u.length > 0,
    );
    conns = [...new Set(urls)].map(
      (u) => new Connection(u, { commitment: "confirmed", disableRetryOnRateLimit: true }),
    );
  }
  return conns;
}

export function connection(): Connection {
  return connections()[0];
}

/** 테스트가 devnet 대신 다른 연결(LiteSVM 어댑터 등)을 끼운다. null이면 환경 변수의 RPC로 돌아간다. */
export function useConnectionsForTests(next: Connection[] | null) {
  conns = next;
  cachedBlockhash = null;
  cachedHeight = null;
}

/**
 * 읽기를 주 RPC에서 하고, 막히면 다음 RPC에서 다시 한다.
 * 다시 해도 안전한 일(읽기)에만 쓴다. 거래 보내기는 sendIxs가 따로 맡는다.
 */
export async function withRpc<T>(fn: (c: Connection) => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (const c of connections()) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await fn(c);
      } catch (e) {
        lastErr = e;
        const msg = errorText(e);
        if (REJECTED.test(msg)) throw e;
        if (!/429|Too Many|timed out|ECONNRESET|fetch failed|503|502/i.test(msg)) break;
        await sleep(400 * (attempt + 1));
      }
    }
  }
  throw lastErr;
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export function explorerTxUrl(signature: string) {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export function explorerAddressUrl(address: PublicKey | string) {
  return `https://explorer.solana.com/address/${address.toString()}?cluster=devnet`;
}

/** 오류 글(시뮬레이션 기록이 따로 붙어 있으면 그것까지) */
export function errorText(e: unknown): string {
  if (e instanceof Error) {
    const logs = (e as { logs?: unknown }).logs;
    return Array.isArray(logs) && logs.length ? `${e.message}\n${logs.join("\n")}` : e.message;
  }
  return String(e);
}

/** 계약이나 잔액이 거절한 오류: 같은 거래를 다시 보내도 결과가 같다 */
const REJECTED = /custom program error|Error processing Instruction|insufficient|Attempt to debit/i;

// ─── 거래 보내기 ─────────────────────────────────────────────

export type Signed = { signature: string; lastValidBlockHeight: number };

export type SendOpts = {
  /** 서명한 뒤 바이트를 보내기 전에 부른다(단계 실행기가 서명을 먼저 적어 두려고). 다시 서명하면 새 서명으로 또 부른다. */
  beforeSend?: (signed: Signed) => Promise<void>;
};

/**
 * 거래 하나를 보내고 확인될 때까지 기다린다. 수수료는 ops 지갑이 낸다.
 * signers에는 ops 말고 서명이 필요한 지갑(관광객, 시연용 지갑, 새 민트 등)을 넣는다.
 *
 * 한 번 서명한 바이트만 보낸다. 같은 바이트는 체인이 한 번만 실행하므로, 어느 RPC로 몇 번을 다시 보내도 안전하다.
 * 상태도 어느 RPC에서든 묻는다(429·끊김이면 다음 RPC). 다시 서명(새 블록해시)은 그 서명이 체인에 없고
 * 블록해시가 만료돼 앞으로도 들어갈 수 없다는 것을 확인한 뒤에만 한다. 계약·잔액이 거절하면 바로 던진다.
 */
export async function sendIxs(
  ixs: TransactionInstruction[],
  signers: Keypair[] = [],
  opts: SendOpts = {},
): Promise<string> {
  const ops = opsKeypair();
  const keys = [...new Map([ops, ...signers].map((k) => [k.publicKey.toBase58(), k])).values()];
  for (let attempt = 0; attempt < 3; attempt++) {
    const { blockhash, lastValidBlockHeight } = await recentBlockhash();
    const tx = new Transaction({ feePayer: ops.publicKey, blockhash, lastValidBlockHeight });
    tx.add(...ixs);
    tx.sign(...keys);
    const raw = tx.serialize();
    const signature = bs58.encode(tx.signature!);
    await opts.beforeSend?.({ signature, lastValidBlockHeight });
    const sent = await broadcast(raw, true);
    // 모든 RPC가 블록해시를 모른다고 했으면 아무도 받지 않았다 → 바로 다시 서명해도 안전하다
    if (sent !== "blockhash-unknown" && (await settle(signature, lastValidBlockHeight, raw)) === "confirmed") return signature;
    forgetBlockhash();
  }
  throw new Error("거래가 계속 만료돼요. 잠시 뒤 다시 해 주세요.");
}

/**
 * 앞서 보낸 서명의 결과를 기다린다(다시 돌 때 앞선 시도의 거래를 정리하려고).
 * 확인되면 "confirmed", 체인에 없이 블록해시가 만료되면 "expired". 체인에서 실패했으면 던진다.
 */
export function awaitSignature(signature: string, lastValidBlockHeight: number): Promise<"confirmed" | "expired"> {
  return settle(signature, lastValidBlockHeight);
}

/** 같은 바이트를 RPC들에 차례로 보낸다. 하나라도 받으면 "sent". */
async function broadcast(raw: Buffer, preflight: boolean): Promise<"sent" | "unsure" | "blockhash-unknown"> {
  const list = connections();
  let unknownBlockhash = 0;
  for (const c of list) {
    try {
      await c.sendRawTransaction(
        raw,
        preflight ? { maxRetries: 5, preflightCommitment: "processed" } : { skipPreflight: true, maxRetries: 0 },
      );
      return "sent";
    } catch (e) {
      const msg = errorText(e);
      if (/already been processed/i.test(msg)) return "sent";
      if (preflight && REJECTED.test(msg)) throw e;
      if (/Blockhash not found/i.test(msg)) unknownBlockhash++;
      // 429·끊김: 받았는지 모른다 → 다음 RPC로, 그래도 안 되면 확인 단계에서 가린다
    }
  }
  return unknownBlockhash === list.length ? "blockhash-unknown" : "unsure";
}

const isConfirmed = (st: SignatureStatus) =>
  st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized" || st.confirmations === null;

/** 서명의 결과가 날 때까지 기다린다. raw가 있으면 기다리는 동안 같은 바이트를 가끔 다시 뿌린다. */
async function settle(signature: string, lastValidBlockHeight: number, raw?: Buffer): Promise<"confirmed" | "expired"> {
  for (let i = 1; ; i++) {
    const st = await nextStatus(signature);
    if (st?.err) throw new Error(`거래 실패 ${signature}: ${JSON.stringify(st.err)}`);
    if (st && isConfirmed(st)) return "confirmed";
    if (i % 8 === 0) {
      if (st === null && (await blockHeight()) > lastValidBlockHeight) {
        // 만료: 상태 기록까지 뒤져 정말 없는지 본다(물어보지 못했으면 계속 기다린다)
        const hist = await statusesAnyRpc([signature], true);
        if (hist) {
          const h = hist[0];
          if (h === null) return "expired";
          if (h.err) throw new Error(`거래 실패 ${signature}: ${JSON.stringify(h.err)}`);
          if (isConfirmed(h)) return "confirmed";
        }
      }
      if (raw) void broadcast(raw, false).catch(() => {});
    }
  }
}

// 상태 묻기: 같이 기다리는 서명들을 250ms마다 한 번의 RPC로 묻는다(초당 25건 한도를 아끼려고).
const statusWaiters = new Map<string, ((st: SignatureStatus | null | undefined) => void)[]>();
let polling = false;

/** 다음 폴링 때의 상태. 체인이 모르면 null, 어느 RPC에도 묻지 못했으면 undefined */
function nextStatus(signature: string): Promise<SignatureStatus | null | undefined> {
  return new Promise((resolve) => {
    const list = statusWaiters.get(signature);
    if (list) list.push(resolve);
    else statusWaiters.set(signature, [resolve]);
    if (!polling) {
      polling = true;
      void pollStatuses();
    }
  });
}

async function pollStatuses() {
  for (;;) {
    await sleep(250);
    if (statusWaiters.size === 0) {
      polling = false;
      return;
    }
    const batch = [...statusWaiters.entries()].slice(0, 200);
    for (const [sig] of batch) statusWaiters.delete(sig);
    const values = await statusesAnyRpc(batch.map(([sig]) => sig));
    batch.forEach(([, resolvers], i) => resolvers.forEach((r) => r(values ? values[i] : undefined)));
  }
}

async function statusesAnyRpc(signatures: string[], history = false): Promise<(SignatureStatus | null)[] | undefined> {
  for (const c of connections()) {
    try {
      const { value } = await c.getSignatureStatuses(signatures, { searchTransactionHistory: history });
      return value;
    } catch {
      // 다음 RPC
    }
  }
  return undefined;
}

// 최근 블록해시를 잠깐(20초) 같이 쓴다(약 60초 유효). 거래마다 따로 묻는 왕복을 줄인다.
let cachedBlockhash: { at: number; value: Promise<{ blockhash: string; lastValidBlockHeight: number }> } | null = null;

function recentBlockhash() {
  if (cachedBlockhash && Date.now() - cachedBlockhash.at < 20_000) return cachedBlockhash.value;
  const entry = { at: Date.now(), value: withRpc((c) => c.getLatestBlockhash("confirmed")) };
  cachedBlockhash = entry;
  entry.value.catch(() => {
    if (cachedBlockhash === entry) cachedBlockhash = null;
  });
  return entry.value;
}

function forgetBlockhash() {
  cachedBlockhash = null;
}

let cachedHeight: { at: number; value: Promise<number> } | null = null;

/** 지금 블록 높이(1초 같이 씀). 물어보지 못하면 -Infinity(만료로 보지 않게) */
async function blockHeight(): Promise<number> {
  if (!cachedHeight || Date.now() - cachedHeight.at > 1_000) {
    const entry = { at: Date.now(), value: withRpc((c) => c.getBlockHeight("confirmed")) };
    cachedHeight = entry;
    entry.value.catch(() => {
      if (cachedHeight === entry) cachedHeight = null;
    });
  }
  return cachedHeight.value.catch(() => Number.NEGATIVE_INFINITY);
}

/** 이 명령들과 서명자로 만든 거래가 크기 한도(1,232바이트) 안에 드는지. 실제로 직렬화해서 잰다. */
export function txFits(ixs: TransactionInstruction[], signers: Keypair[] = [], limit = 1232): boolean {
  const ops = opsKeypair();
  const tx = new Transaction({ feePayer: ops.publicKey, blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 0 });
  tx.add(...ixs);
  const signerCount = new Set([ops, ...signers].map((k) => k.publicKey.toBase58())).size;
  try {
    return tx.compileMessage().serialize().length + 1 + signerCount * 64 <= limit;
  } catch {
    return false;
  }
}

/** 독립 작업을 동시에 limit개씩 돌린다(거래 버스트용). */
export async function pool<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>) {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}
