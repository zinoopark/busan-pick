// 계약(busan_pick)의 명령 만들기와 계정 읽기. IDL: anchor/idl/busan_pick.json
import { AnchorProvider, Program } from "@anchor-lang/core";
import BN from "bn.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import {
  PublicKey,
  SystemProgram,
  type Transaction,
  type TransactionInstruction,
  type VersionedTransaction,
} from "@solana/web3.js";

import idl from "../../../anchor/idl/busan_pick.json" with { type: "json" };
import type { BusanPick } from "../../../anchor/idl/busan_pick";
import { connection } from "./chain/connection";
import { opsKeypair } from "./chain/keys";
import { ata } from "./chain/tokens";

export const PHASE = { priority: 0, general: 1, settling: 2, cancelled: 3, listed: 4 } as const;
export type PhaseNum = (typeof PHASE)[keyof typeof PHASE];

export type ItoAccount = {
  phase: PhaseNum;
  priceKrw: number;
  offerQty: number;
  priorityQty: number;
  liquidityQty: number;
  priorityRequested: number;
  generalRequested: number;
  generalCap: number;
  subCount: number;
  settledCount: number;
  allocatedTotal: number;
  shop: string;
  lpProvider: string;
};

export type SubAccount = { phase: PhaseNum; requested: number; allocated: number; settled: boolean };

let program: Program<BusanPick> | null = null;

function prog(): Program<BusanPick> {
  if (program) return program;
  const ops = opsKeypair();
  // 명령을 만들기만 하므로 서명은 쓰지 않는다(보내기는 chain/connection.sendIxs).
  const wallet = {
    publicKey: ops.publicKey,
    payer: ops,
    signTransaction: async <T extends Transaction | VersionedTransaction>(tx: T) => tx,
    signAllTransactions: async <T extends Transaction | VersionedTransaction>(txs: T[]) => txs,
  };
  const provider = new AnchorProvider(connection(), wallet, { commitment: "confirmed" });
  program = new Program<BusanPick>(idl as BusanPick, provider);
  return program;
}

export function programId(): PublicKey {
  return new PublicKey((idl as { address: string }).address);
}

const seed = (s: string) => Buffer.from(s);
const pda = (...seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, programId())[0];

export const configPda = () => pda(seed("config"));
export const itoPda = (mint: PublicKey) => pda(seed("ito"), mint.toBuffer());
export const escrowPda = (mint: PublicKey) => pda(seed("escrow"), itoPda(mint).toBuffer());
export const eligPda = (mint: PublicKey, wallet: PublicKey) => pda(seed("elig"), itoPda(mint).toBuffer(), wallet.toBuffer());
export const subPda = (mint: PublicKey, owner: PublicKey, phase: PhaseNum) =>
  pda(seed("sub"), itoPda(mint).toBuffer(), owner.toBuffer(), Uint8Array.from([phase]));
export const poolPda = (mint: PublicKey) => pda(seed("pool"), mint.toBuffer());
export const poolShareVault = (mint: PublicKey) => pda(seed("pool_share"), poolPda(mint).toBuffer());
export const poolKrwVault = (mint: PublicKey) => pda(seed("pool_krw"), poolPda(mint).toBuffer());
const roundBytes = (round: number) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(round);
  return b;
};
export const dividendPda = (mint: PublicKey, round: number) => pda(seed("div"), mint.toBuffer(), roundBytes(round));
export const dividendVault = (mint: PublicKey, round: number) => pda(seed("div_vault"), dividendPda(mint, round).toBuffer());
export const receiptPda = (mint: PublicKey, round: number, holderShare: PublicKey) =>
  pda(seed("paid"), dividendPda(mint, round).toBuffer(), holderShare.toBuffer());

let krwMintCache: PublicKey | null = null;
async function krwMint(): Promise<PublicKey> {
  if (krwMintCache) return krwMintCache;
  const cfg = await prog().account.config.fetch(configPda());
  krwMintCache = cfg.krwMint as PublicKey;
  return krwMintCache;
}

const bn = (n: number | bigint) => new BN(n.toString());
const admin = () => opsKeypair().publicKey;
const common = { tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId };

export async function configExists(): Promise<boolean> {
  return !!(await prog().account.config.fetchNullable(configPda()));
}

export async function ixInitialize(krw: PublicKey): Promise<TransactionInstruction> {
  return prog()
    .methods.initialize(krw)
    .accountsPartial({ admin: admin(), config: configPda(), systemProgram: SystemProgram.programId })
    .instruction();
}

export async function ixCreateIto(p: {
  shareMint: PublicKey;
  shop: PublicKey;
  lpProvider: PublicKey;
  price: number;
  offerQty: number;
  priorityQty: number;
  liquidityQty: number;
  minRaiseBps: number;
}): Promise<TransactionInstruction> {
  return prog()
    .methods.createIto({
      shop: p.shop,
      lpProvider: p.lpProvider,
      priceKrw: bn(p.price),
      offerQty: bn(p.offerQty),
      priorityQty: bn(p.priorityQty),
      liquidityQty: bn(p.liquidityQty),
      minRaiseBps: p.minRaiseBps,
    })
    .accountsPartial({
      admin: admin(),
      config: configPda(),
      krwMint: await krwMint(),
      shareMint: p.shareMint,
      ito: itoPda(p.shareMint),
      escrow: escrowPda(p.shareMint),
      ...common,
    })
    .instruction();
}

export async function ixGrantPriority(mint: PublicKey, wallet: PublicKey): Promise<TransactionInstruction> {
  return prog()
    .methods.grantPriority()
    .accountsPartial({
      admin: admin(),
      config: configPda(),
      ito: itoPda(mint),
      wallet,
      eligibility: eligPda(mint, wallet),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function ixSubscribe(mint: PublicKey, subscriber: PublicKey, qty: number, phase: PhaseNum): Promise<TransactionInstruction> {
  return prog()
    .methods.subscribe(bn(qty))
    .accountsPartial({
      feePayer: admin(),
      subscriber,
      ito: itoPda(mint),
      eligibility: phase === PHASE.priority ? eligPda(mint, subscriber) : null,
      subscription: subPda(mint, subscriber, phase),
      subscriberKrw: ata(await krwMint(), subscriber),
      escrow: escrowPda(mint),
      ...common,
    })
    .instruction();
}

export async function ixAdvance(mint: PublicKey): Promise<TransactionInstruction> {
  return prog()
    .methods.advance()
    .accountsPartial({ admin: admin(), config: configPda(), ito: itoPda(mint) })
    .instruction();
}

export async function ixSettle(mint: PublicKey, owner: PublicKey, phase: PhaseNum): Promise<TransactionInstruction> {
  return prog()
    .methods.settle()
    .accountsPartial({
      ito: itoPda(mint),
      subscription: subPda(mint, owner, phase),
      subscriberKrw: ata(await krwMint(), owner),
      subscriberShare: ata(mint, owner),
      escrow: escrowPda(mint),
      shareMint: mint,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixList(mint: PublicKey, lpProvider: PublicKey, shop: PublicKey): Promise<TransactionInstruction> {
  const krw = await krwMint();
  return prog()
    .methods.list()
    .accountsPartial({
      admin: admin(),
      config: configPda(),
      ito: itoPda(mint),
      shareMint: mint,
      escrow: escrowPda(mint),
      lpProviderShare: ata(mint, lpProvider),
      lpProviderKrw: ata(krw, lpProvider),
      shopKrw: ata(krw, shop),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixCreatePool(mint: PublicKey, lpProvider: PublicKey, share: number, krwAmount: number): Promise<TransactionInstruction> {
  const krw = await krwMint();
  return prog()
    .methods.createPool(bn(share), bn(krwAmount))
    .accountsPartial({
      feePayer: admin(),
      lpProvider,
      config: configPda(),
      krwMint: krw,
      shareMint: mint,
      pool: poolPda(mint),
      shareVault: poolShareVault(mint),
      krwVault: poolKrwVault(mint),
      lpShare: ata(mint, lpProvider),
      lpKrw: ata(krw, lpProvider),
      ...common,
    })
    .instruction();
}

export async function ixSwap(p: {
  shareMint: PublicKey;
  user: PublicKey;
  krwToShare: boolean;
  exactOut: boolean;
  amount: number;
  limit: number;
}): Promise<TransactionInstruction> {
  const krw = await krwMint();
  return prog()
    .methods.swap(p.krwToShare, p.exactOut, bn(p.amount), bn(p.limit))
    .accountsPartial({
      user: p.user,
      shareMint: p.shareMint,
      pool: poolPda(p.shareMint),
      shareVault: poolShareVault(p.shareMint),
      krwVault: poolKrwVault(p.shareMint),
      userShare: ata(p.shareMint, p.user),
      userKrw: ata(krw, p.user),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function ixDeclareDividend(mint: PublicKey, shop: PublicKey, round: number, perToken: number): Promise<TransactionInstruction> {
  const krw = await krwMint();
  return prog()
    .methods.declareDividend(round, bn(perToken))
    .accountsPartial({
      feePayer: admin(),
      shop,
      config: configPda(),
      krwMint: krw,
      shareMint: mint,
      dividend: dividendPda(mint, round),
      dividendVault: dividendVault(mint, round),
      shopKrw: ata(krw, shop),
      ...common,
    })
    .instruction();
}

export async function ixPayDividend(p: {
  shareMint: PublicKey;
  round: number;
  holderShare: PublicKey;
  recipientKrw: PublicKey;
  viaPool: boolean;
}): Promise<TransactionInstruction> {
  return prog()
    .methods.payDividend()
    .accountsPartial({
      payer: admin(),
      dividend: dividendPda(p.shareMint, p.round),
      dividendVault: dividendVault(p.shareMint, p.round),
      holderShare: p.holderShare,
      recipientKrw: p.recipientKrw,
      receipt: receiptPda(p.shareMint, p.round, p.holderShare),
      pool: p.viaPool ? poolPda(p.shareMint) : null,
      ...common,
    })
    .instruction();
}

// ─── 읽기 ────────────────────────────────────────────────────

const PHASE_BY_NAME: Record<string, PhaseNum> = { priority: 0, general: 1, settling: 2, cancelled: 3, listed: 4 };
const phaseOf = (p: unknown): PhaseNum => PHASE_BY_NAME[Object.keys(p as object)[0]] ?? 0;
const num = (v: unknown) => (BN.isBN(v) ? (v as BN).toNumber() : Number(v));

export async function fetchIto(mint: PublicKey): Promise<ItoAccount | null> {
  const a = await prog().account.ito.fetchNullable(itoPda(mint), "confirmed");
  if (!a) return null;
  return {
    phase: phaseOf(a.phase),
    priceKrw: num(a.priceKrw),
    offerQty: num(a.offerQty),
    priorityQty: num(a.priorityQty),
    liquidityQty: num(a.liquidityQty),
    priorityRequested: num(a.priorityRequested),
    generalRequested: num(a.generalRequested),
    generalCap: num(a.generalCap),
    subCount: num(a.subCount),
    settledCount: num(a.settledCount),
    allocatedTotal: num(a.allocatedTotal),
    shop: (a.shop as PublicKey).toBase58(),
    lpProvider: (a.lpProvider as PublicKey).toBase58(),
  };
}

/** owners마다 [우선 청약, 일반 청약] */
export async function fetchSubs(mint: PublicKey, owners: PublicKey[]): Promise<(SubAccount | null)[][]> {
  const addrs = owners.flatMap((o) => [subPda(mint, o, PHASE.priority), subPda(mint, o, PHASE.general)]);
  const accts = await prog().account.subscription.fetchMultiple(addrs, "confirmed");
  return owners.map((_, i) =>
    [accts[i * 2], accts[i * 2 + 1]].map((a) =>
      a ? { phase: phaseOf(a.phase), requested: num(a.requested), allocated: num(a.allocated), settled: !!a.settled } : null,
    ),
  );
}

export async function fetchReserves(mints: PublicKey[]): Promise<({ share: number; krw: number } | null)[]> {
  const addrs = mints.flatMap((m) => [poolShareVault(m), poolKrwVault(m)]);
  const infos = await connection().getMultipleAccountsInfo(addrs, "confirmed");
  return mints.map((_, i) => {
    const s = infos[i * 2];
    const k = infos[i * 2 + 1];
    if (!s || !k) return null;
    return { share: Number(s.data.readBigUInt64LE(64)), krw: Number(k.data.readBigUInt64LE(64)) };
  });
}
