// 계약(busan_pick)의 명령 만들기와 계정 읽기. IDL(anchor/idl/busan_pick.json)이 오면 채운다.
import type { PublicKey, TransactionInstruction } from "@solana/web3.js";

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

const todo = (name: string) => new Error(`program.${name}: IDL 연결 전`);

export function programId(): PublicKey { throw todo("programId"); }
export async function ixInitialize(_krwMint: PublicKey): Promise<TransactionInstruction> { throw todo("ixInitialize"); }
export async function configExists(): Promise<boolean> { throw todo("configExists"); }

export function itoPda(_shareMint: PublicKey): PublicKey { throw todo("itoPda"); }
export function poolPda(_shareMint: PublicKey): PublicKey { throw todo("poolPda"); }
export function poolShareVault(_shareMint: PublicKey): PublicKey { throw todo("poolShareVault"); }
export function poolKrwVault(_shareMint: PublicKey): PublicKey { throw todo("poolKrwVault"); }

export async function ixCreateIto(_p: {
  shareMint: PublicKey;
  shop: PublicKey;
  lpProvider: PublicKey;
  price: number;
  offerQty: number;
  priorityQty: number;
  liquidityQty: number;
  minRaiseBps: number;
}): Promise<TransactionInstruction> { throw todo("ixCreateIto"); }
export async function ixGrantPriority(_shareMint: PublicKey, _wallet: PublicKey): Promise<TransactionInstruction> { throw todo("ixGrantPriority"); }
export async function ixSubscribe(_shareMint: PublicKey, _subscriber: PublicKey, _qty: number, _phase: PhaseNum): Promise<TransactionInstruction> { throw todo("ixSubscribe"); }
export async function ixAdvance(_shareMint: PublicKey): Promise<TransactionInstruction> { throw todo("ixAdvance"); }
export async function ixSettle(_shareMint: PublicKey, _owner: PublicKey, _phase: PhaseNum): Promise<TransactionInstruction> { throw todo("ixSettle"); }
export async function ixList(_shareMint: PublicKey, _lpProvider: PublicKey, _shop: PublicKey): Promise<TransactionInstruction> { throw todo("ixList"); }
export async function ixCreatePool(_shareMint: PublicKey, _lpProvider: PublicKey, _share: number, _krw: number): Promise<TransactionInstruction> { throw todo("ixCreatePool"); }
export async function ixSwap(_p: { shareMint: PublicKey; user: PublicKey; krwToShare: boolean; exactOut: boolean; amount: number; limit: number }): Promise<TransactionInstruction> { throw todo("ixSwap"); }
export async function ixDeclareDividend(_shareMint: PublicKey, _shop: PublicKey, _round: number, _perToken: number): Promise<TransactionInstruction> { throw todo("ixDeclareDividend"); }
export async function ixPayDividend(_p: { shareMint: PublicKey; round: number; holderShare: PublicKey; recipientKrw: PublicKey; viaPool: boolean }): Promise<TransactionInstruction> { throw todo("ixPayDividend"); }

export async function fetchIto(_shareMint: PublicKey): Promise<ItoAccount | null> { throw todo("fetchIto"); }
export async function fetchSubs(_shareMint: PublicKey, _owners: PublicKey[]): Promise<(SubAccount | null)[][]> { throw todo("fetchSubs"); }
export async function fetchReserves(_shareMints: PublicKey[]): Promise<({ share: number; krw: number } | null)[]> { throw todo("fetchReserves"); }
