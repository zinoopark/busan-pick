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
export async function sendIxs(
  ixs: TransactionInstruction[],
  signers: Keypair[] = [],
): Promise<string> {
  const ops = opsKeypair();
  return withRpc(async (c) => {
    const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash("confirmed");
    const tx = new Transaction({ feePayer: ops.publicKey, blockhash, lastValidBlockHeight });
    tx.add(...ixs);
    const uniq = new Map([ops, ...signers].map((k) => [k.publicKey.toBase58(), k]));
    tx.sign(...uniq.values());
    const raw = tx.serialize();
    const signature = await c.sendRawTransaction(raw, { maxRetries: 5 });
    await confirm(c, signature, lastValidBlockHeight, raw);
    return signature;
  });
}

async function confirm(c: Connection, signature: string, lastValidBlockHeight: number, raw: Buffer) {
  for (let i = 0; ; i++) {
    const { value } = await c.getSignatureStatuses([signature]);
    const st = value[0];
    if (st?.err) throw new Error(`거래 실패 ${signature}: ${JSON.stringify(st.err)}`);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return;
    if (i % 10 === 9) {
      const height = await c.getBlockHeight("confirmed");
      if (height > lastValidBlockHeight) throw new Error(`거래 만료 ${signature}`);
      await c.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
    }
    await sleep(300);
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
