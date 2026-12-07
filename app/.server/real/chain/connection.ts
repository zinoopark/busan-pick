// RPC 연결과 거래 보내기. 주 RPC는 Chainstack, 막히면 공개 devnet으로 넘긴다(docs/DECISIONS.md).
// 서버리스에서 웹소켓을 쓰지 않도록 거래 확인은 getSignatureStatuses 폴링으로 한다.
import {
  Connection,
  type Keypair,
  type PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";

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
}

/** 주 RPC가 실패하면 다음 RPC로 같은 요청을 다시 한다. */
export async function withRpc<T>(fn: (c: Connection) => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (const c of connections()) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await fn(c);
      } catch (e) {
        lastErr = e;
        const msg = String((e as Error)?.message ?? e);
        // 계약이 거절한 오류는 다시 해도 같으므로 바로 던진다
        if (/custom program error|Error processing Instruction|insufficient/i.test(msg)) throw e;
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

/**
 * 거래 하나를 만들어 보내고 확인될 때까지 기다린다. 수수료는 ops 지갑이 낸다.
 * signers에는 ops 말고 서명이 필요한 지갑(관광객, 시연용 지갑, 새 민트 등)을 넣는다.
 */
// 최근 블록해시를 잠깐 재사용한다(약 60초 유효). 거래마다 따로 묻는 왕복을 줄인다.
const blockhashCache = new WeakMap<Connection, { at: number; value: Promise<{ blockhash: string; lastValidBlockHeight: number }> }>();
function recentBlockhash(c: Connection) {
  const hit = blockhashCache.get(c);
  if (hit && Date.now() - hit.at < 20_000) return hit.value;
  const value = c.getLatestBlockhash("confirmed");
  blockhashCache.set(c, { at: Date.now(), value });
  value.catch(() => blockhashCache.delete(c));
  return value;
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

export type IxUnit = { ixs: TransactionInstruction[]; signers?: Keypair[]; key: string };

/** 떨어뜨리면 안 되는 명령 묶음(unit)들을 크기 한도 안에서 앞에서부터 채워 거래 단위로 나눈다. */
export function packUnits(units: IxUnit[], prefix: TransactionInstruction[] = []): IxUnit[] {
  const out: IxUnit[] = [];
  let cur: IxUnit = { ixs: [...prefix], signers: [], key: "" };
  let curHasUnit = false;
  for (const u of units) {
    const ixs = [...cur.ixs, ...u.ixs];
    const signers = [...(cur.signers ?? []), ...(u.signers ?? [])];
    if (txFits(ixs, signers)) {
      cur = { ixs, signers, key: cur.key ? `${cur.key}+${u.key}` : u.key };
      curHasUnit = true;
    } else {
      if (curHasUnit || cur.ixs.length) out.push(cur);
      cur = { ixs: [...u.ixs], signers: [...(u.signers ?? [])], key: u.key };
      curHasUnit = true;
    }
  }
  if (curHasUnit || cur.ixs.length) out.push(cur);
  return out;
}

export type SendOpts = {
  /** 어디까지 기다릴지. 다음 거래가 이 거래에 기대는 중간 단계면 processed로 빨리 넘어간다. 마지막은 confirmed(기본) */
  waitFor?: "processed" | "confirmed";
};

export async function sendIxs(
  ixs: TransactionInstruction[],
  signers: Keypair[] = [],
  opts: SendOpts = {},
): Promise<string> {
  const ops = opsKeypair();
  return withRpc(async (c) => {
    const { blockhash, lastValidBlockHeight } = await recentBlockhash(c);
    const tx = new Transaction({ feePayer: ops.publicKey, blockhash, lastValidBlockHeight });
    tx.add(...ixs);
    const uniq = new Map([ops, ...signers].map((k) => [k.publicKey.toBase58(), k]));
    tx.sign(...uniq.values());
    const raw = tx.serialize();
    // 앞 거래를 processed까지만 기다리고 보낼 수 있게, 사전 점검은 processed 상태에 대고 한다
    const signature = await c.sendRawTransaction(raw, { maxRetries: 5, preflightCommitment: "processed" });
    await confirm(c, signature, lastValidBlockHeight, raw, opts.waitFor ?? "confirmed");
    return signature;
  });
}

async function confirm(c: Connection, signature: string, lastValidBlockHeight: number, raw: Buffer, waitFor: "processed" | "confirmed") {
  const ok = waitFor === "processed" ? ["processed", "confirmed", "finalized"] : ["confirmed", "finalized"];
  for (let i = 0; ; i++) {
    const { value } = await c.getSignatureStatuses([signature]);
    const st = value[0];
    if (st?.err) throw new Error(`거래 실패 ${signature}: ${JSON.stringify(st.err)}`);
    if (st && ok.includes(st.confirmationStatus ?? "")) return;
    if (i % 10 === 9) {
      const height = await c.getBlockHeight("confirmed");
      if (height > lastValidBlockHeight) throw new Error(`거래 만료 ${signature}`);
      await c.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
    }
    await sleep(250);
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
