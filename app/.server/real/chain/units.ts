// 명령 단위 보내기. 단위(unit) = 떨어뜨리면 안 되는 명령 묶음에 이름(key)을 붙인 것(예: "settle:priority:<지갑>").
// 크기 한도 안에서 단위들을 거래로 묶어 보내고, 단위마다 그 단위가 들어간 거래의 서명을 돌려준다.
// 기록기(Recorder)를 주면 보내기 전에 서명을 적어 두고, 다시 돌 때 이미 된 단위는 건너뛴다
// (시연 단계는 app/.server/real/demo.ts가 step_jobs에 적는다).
import type { Keypair, TransactionInstruction } from "@solana/web3.js";

import { errorText, pool, sendIxs, type Signed, txFits } from "./connection";

export type IxUnit = { key: string; ixs: TransactionInstruction[]; signers?: Keypair[] };

export type Recorder = {
  /** 이미 확인된 단위의 서명. 앞선 시도가 보내고 결과를 모른 채 끝난 것은 결과가 날 때까지 기다려 정리한다 */
  confirmed(): Promise<Map<string, string>>;
  sent(keys: string[], signed: Signed): Promise<void>;
  confirm(keys: string[], signature: string): Promise<void>;
  fail(keys: string[], error: string): Promise<void>;
};

type Packed = { ixs: TransactionInstruction[]; signers: Keypair[]; keys: string[] };

/** 단위들을 순서대로, 크기 한도(1,232바이트) 안에서 앞에서부터 채워 거래로 묶는다. 단위는 쪼개지 않는다 */
export function packUnits(units: IxUnit[]): Packed[] {
  const out: Packed[] = [];
  let cur: Packed | null = null;
  for (const u of units) {
    if (cur) {
      const prev: Packed = cur;
      const ixs: TransactionInstruction[] = [...prev.ixs, ...u.ixs];
      const signers: Keypair[] = [...prev.signers, ...(u.signers ?? [])];
      if (txFits(ixs, signers)) {
        cur = { ixs, signers, keys: [...prev.keys, u.key] };
        continue;
      }
      out.push(prev);
    }
    cur = { ixs: [...u.ixs], signers: [...(u.signers ?? [])], keys: [u.key] };
  }
  if (cur) out.push(cur);
  return out;
}

export type SendUnitsOpts = {
  /** 이 단위가 든 거래를 먼저 보내 확인한 뒤 나머지를 보낸다(예: 기간 마감 뒤의 청약·배정). 같은 거래에 뒤 단위가 함께 들 수 있다 */
  first?: IxUnit | null;
  /** 이 단위가 든 거래는 나머지가 모두 확인된 뒤 마지막에 보낸다(예: 모두 배정한 뒤의 상장) */
  last?: IxUnit | null;
  recorder?: Recorder;
  /** 첫 거래가 확인된 뒤(나머지를 보내기 전)에, 마지막 거래를 보내기 전에 부른다(진행 상황 표시용) */
  onPhase?: (phase: "rest" | "last") => void;
  concurrency?: number;
};

/**
 * 단위들을 보내고 단위마다 서명을 돌려준다(기록기에 이미 확인된 단위 포함).
 * 서로 기대지 않는 거래는 병렬로 보낸다. 하나가 실패해도 보내는 중인 거래가 모두 끝난 뒤에 던진다.
 */
export async function sendUnits(units: IxUnit[], opts: SendUnitsOpts = {}): Promise<Map<string, string>> {
  const { recorder } = opts;
  const done = recorder ? await recorder.confirmed() : new Map<string, string>();
  const need = (u?: IxUnit | null) => (u && !done.has(u.key) ? u : null);
  const first = need(opts.first);
  const last = need(opts.last);
  const packed = packUnits([...(first ? [first] : []), ...units.filter((u) => !done.has(u.key)), ...(last ? [last] : [])]);

  const send = async (p: Packed) => {
    try {
      const sig = await sendIxs(p.ixs, p.signers, {
        beforeSend: recorder ? (signed) => recorder.sent(p.keys, signed) : undefined,
      });
      await recorder?.confirm(p.keys, sig);
      for (const k of p.keys) done.set(k, sig);
    } catch (e) {
      await recorder?.fail(p.keys, errorText(e).slice(0, 500)).catch(() => {});
      throw e;
    }
  };

  let rest = packed;
  if (first && rest.length) {
    await send(rest[0]);
    rest = rest.slice(1);
    opts.onPhase?.("rest");
  }
  const tail = last && rest.length ? rest[rest.length - 1] : null;
  if (tail) rest = rest.slice(0, -1);
  await allSettled(rest, opts.concurrency ?? 6, send);
  if (tail) {
    opts.onPhase?.("last");
    await send(tail);
  }
  return done;
}

/** pool과 같지만 하나가 실패해도 나머지를 끝까지 보내고, 모두 끝난 뒤 첫 실패를 던진다 */
async function allSettled<T>(items: T[], limit: number, fn: (t: T) => Promise<void>) {
  let failure: { error: unknown } | null = null;
  await pool(items, limit, (t) =>
    fn(t).catch((error) => {
      failure ??= { error };
    }),
  );
  if (failure) throw (failure as { error: unknown }).error;
}
