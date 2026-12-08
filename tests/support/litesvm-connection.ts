// devnet 대신 프로세스 안에서 거래를 돌리는 web3.js Connection 흉내(LiteSVM 위). SOL·네트워크를 쓰지 않는다.
//
//  - LiteSvmChain: 체인 하나(계정, 들어간 거래, 블록 높이와 블록해시, 실행 횟수).
//  - LiteSvmConnection: RPC 하나. 앱(app/.server/real)과 Anchor·spl-token·Metaplex가 부르는 메서드만 있다.
//    여러 개를 만들어 같은 체인을 보게 하면 주 RPC + 예비 RPC(connections()의 두 번째 줄)를 흉내 낸다.
//    오류 주입(faults, failNext, onCall)은 연결마다 따로 둔다. 없는 메서드를 부르면 바로 알려 준다.
//
// 진짜 RPC와 맞춘 것
//  - sendRawTransaction: skipPreflight가 아니면 시뮬레이션을 먼저 돌리고, 실패하면 web3.js의 SendTransactionError를
//    그대로 던진다(메시지에 마지막 로그 10줄: "already in use", "custom program error: 0x.." 등이 보인다).
//    이미 들어간 바이트를 다시 보내면 "This transaction has already been processed"(LiteSVM 자체 검사).
//    skipPreflight면 실패하는 거래도 들어가고(수수료를 내고 상태에 err), 만료된 블록해시는 조용히 버려진다.
//  - 블록 높이는 실제 시간으로 slotMs(기본 400ms)마다 1씩 오른다. 블록해시는 높이마다 새로 나오고 150블록 동안 유효하다.
//    expireBlockhash()는 지금까지 나눠 준 블록해시를 모두 만료시킨다(151블록 건너뜀).
//  - getSignatureStatuses: 들어간 거래는 confirmed(32블록 뒤 finalized), 실패한 거래는 err, 모르는 서명은 null.
//  - getTransaction: pre/postTokenBalances와 pre/postBalances를 실행 앞뒤의 계정에서 직접 계산해 넣는다.
// 다른 점
//  - 거래는 sendRawTransaction 안에서 바로 실행된다(진짜는 조금 뒤). 앞 거래가 아직 안 들어가서 생기는 사전 점검 실패는 안 난다.
//  - 주소 조회 테이블(v0 + ALT)은 지원하지 않는다(앱은 legacy 거래만 쓴다). 커밋 수준(processed/confirmed)은 구분하지 않는다.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  type AccountInfo,
  type Commitment,
  PublicKey,
  SendTransactionError,
  type SendOptions,
  type Signer,
  type TokenBalance,
  Transaction,
  type TransactionInstruction,
  type VersionedMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";
import {
  FailedTransactionMetadata,
  InstructionErrorBorshIo,
  InstructionErrorCustom,
  LiteSvm,
  TransactionErrorDuplicateInstruction,
  TransactionErrorInstructionError,
  TransactionErrorInsufficientFundsForRent,
  TransactionErrorProgramExecutionTemporarilyRestricted,
} from "litesvm/dist/internal.js";

/** 블록해시가 유효한 블록 수(MAX_PROCESSING_AGE) */
export const MAX_BLOCKHASH_AGE = 150;
const PACKET_DATA_SIZE = 1232;
const FINALIZE_AFTER = 32;
const LAMPORTS_PER_SIGNATURE = 5000;
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const ZERO_BLOCKHASH = "11111111111111111111111111111111";

// ─── LiteSVM 오류 → RPC 모양 ─────────────────────────────────────
// litesvm의 const enum은 런타임에 없어서 이름 표를 직접 둔다(dist/internal.d.ts의 순서).
const TX_ERRORS = [
  "AccountInUse", "AccountLoadedTwice", "AccountNotFound", "ProgramAccountNotFound", "InsufficientFundsForFee",
  "InvalidAccountForFee", "AlreadyProcessed", "BlockhashNotFound", "CallChainTooDeep", "MissingSignatureForFee",
  "InvalidAccountIndex", "SignatureFailure", "InvalidProgramForExecution", "SanitizeFailure", "ClusterMaintenance",
  "AccountBorrowOutstanding", "WouldExceedMaxBlockCostLimit", "UnsupportedVersion", "InvalidWritableAccount",
  "WouldExceedMaxAccountCostLimit", "WouldExceedAccountDataBlockLimit", "TooManyAccountLocks",
  "AddressLookupTableNotFound", "InvalidAddressLookupTableOwner", "InvalidAddressLookupTableData",
  "InvalidAddressLookupTableIndex", "InvalidRentPayingAccount", "WouldExceedMaxVoteCostLimit",
  "WouldExceedAccountDataTotalLimit", "MaxLoadedAccountsDataSizeExceeded", "ResanitizationNeeded",
  "InvalidLoadedAccountsDataSizeLimit", "UnbalancedTransaction", "ProgramCacheHitMaxLimit", "CommitCancelled",
] as const;
const IX_ERRORS = [
  "GenericError", "InvalidArgument", "InvalidInstructionData", "InvalidAccountData", "AccountDataTooSmall",
  "InsufficientFunds", "IncorrectProgramId", "MissingRequiredSignature", "AccountAlreadyInitialized",
  "UninitializedAccount", "UnbalancedInstruction", "ModifiedProgramId", "ExternalAccountLamportSpend",
  "ExternalAccountDataModified", "ReadonlyLamportChange", "ReadonlyDataModified", "DuplicateAccountIndex",
  "ExecutableModified", "RentEpochModified", "NotEnoughAccountKeys", "AccountDataSizeChanged", "AccountNotExecutable",
  "AccountBorrowFailed", "AccountBorrowOutstanding", "DuplicateAccountOutOfSync", "InvalidError",
  "ExecutableDataModified", "ExecutableLamportChange", "ExecutableAccountNotRentExempt", "UnsupportedProgramId",
  "CallDepth", "MissingAccount", "ReentrancyNotAllowed", "MaxSeedLengthExceeded", "InvalidSeeds", "InvalidRealloc",
  "ComputationalBudgetExceeded", "PrivilegeEscalation", "ProgramEnvironmentSetupFailure", "ProgramFailedToComplete",
  "ProgramFailedToCompile", "Immutable", "IncorrectAuthority", "AccountNotRentExempt", "InvalidAccountOwner",
  "ArithmeticOverflow", "UnsupportedSysvar", "IllegalOwner", "MaxAccountsDataAllocationsExceeded",
  "MaxAccountsExceeded", "MaxInstructionTraceLengthExceeded", "BuiltinProgramsMustConsumeComputeUnits", "BorshIoError",
] as const;
const ALREADY_PROCESSED = TX_ERRORS.indexOf("AlreadyProcessed");
const BLOCKHASH_NOT_FOUND = TX_ERRORS.indexOf("BlockhashNotFound");
const SIGNATURE_FAILURE = TX_ERRORS.indexOf("SignatureFailure");

// agave의 Display 문구(RPC 오류 메시지에 그대로 실린다). 없는 것은 이름으로.
const TX_ERROR_TEXT: Record<string, string> = {
  AccountInUse: "Account in use",
  AccountLoadedTwice: "Account loaded twice",
  AccountNotFound: "Attempt to debit an account but found no record of a prior credit.",
  ProgramAccountNotFound: "Attempt to load a program that does not exist",
  InsufficientFundsForFee: "Insufficient funds for fee",
  InvalidAccountForFee: "This account may not be used to pay transaction fees",
  AlreadyProcessed: "This transaction has already been processed",
  BlockhashNotFound: "Blockhash not found",
  MissingSignatureForFee: "Transaction requires a fee but has no signature present",
  InvalidAccountIndex: "Transaction contains an invalid account reference",
  SignatureFailure: "Transaction did not pass signature verification",
  InvalidProgramForExecution: "This program may not be used for executing instructions",
  SanitizeFailure: "Transaction failed to sanitize accounts offsets correctly",
  TooManyAccountLocks: "Transaction locked too many accounts",
  InvalidRentPayingAccount: "Transaction leaves an account with a lower balance than rent-exempt minimum",
  UnbalancedTransaction: "Sum of account balances before and after transaction do not match",
};
const IX_ERROR_TEXT: Record<string, string> = {
  GenericError: "generic instruction error",
  InvalidArgument: "invalid program argument",
  InvalidInstructionData: "invalid instruction data",
  InvalidAccountData: "invalid account data for instruction",
  AccountDataTooSmall: "account data too small for instruction",
  InsufficientFunds: "insufficient funds for instruction",
  IncorrectProgramId: "incorrect program id for instruction",
  MissingRequiredSignature: "missing required signature for instruction",
  AccountAlreadyInitialized: "instruction requires an uninitialized account",
  UninitializedAccount: "instruction requires an initialized account",
  UnbalancedInstruction: "sum of account balances before and after instruction do not match",
  ModifiedProgramId: "instruction illegally modified the program id of an account",
  ExternalAccountLamportSpend: "instruction spent from the balance of an account it does not own",
  ExternalAccountDataModified: "instruction modified data of an account it does not own",
  ReadonlyLamportChange: "instruction changed the balance of a read-only account",
  ReadonlyDataModified: "instruction modified data of a read-only account",
  DuplicateAccountIndex: "instruction contains duplicate accounts",
  NotEnoughAccountKeys: "insufficient account keys for instruction",
  AccountNotExecutable: "instruction expected an executable account",
  MissingAccount: "An account required by the instruction is missing",
  InvalidSeeds: "Provided seeds do not result in a valid address",
  ComputationalBudgetExceeded: "Computational budget exceeded",
  PrivilegeEscalation: "Cross-program invocation with unauthorized signer or writable account",
  ProgramFailedToComplete: "Program failed to complete",
  IncorrectAuthority: "Incorrect authority provided",
  AccountNotRentExempt: "An account does not have enough lamports to be rent-exempt",
  InvalidAccountOwner: "Invalid account owner",
  ArithmeticOverflow: "Program arithmetic overflowed",
  IllegalOwner: "Provided owner is not allowed",
};

type LiteTxError = ReturnType<FailedTransactionMetadata["err"]>;
/** RPC JSON의 TransactionError 모양: "AlreadyProcessed" 또는 { InstructionError: [0, { Custom: 1 }] } 등 */
export type RpcTxError = string | Record<string, unknown>;

function ixErrorJson(e: ReturnType<TransactionErrorInstructionError["err"]>): RpcTxError {
  if (e instanceof InstructionErrorCustom) return { Custom: e.code };
  if (e instanceof InstructionErrorBorshIo) return { BorshIoError: e.msg };
  return IX_ERRORS[e as number] ?? `InstructionError${String(e)}`;
}

function ixErrorText(e: ReturnType<TransactionErrorInstructionError["err"]>): string {
  if (e instanceof InstructionErrorCustom) return `custom program error: 0x${e.code.toString(16)}`;
  if (e instanceof InstructionErrorBorshIo) return `Failed to serialize or deserialize account data: ${e.msg}`;
  const name = IX_ERRORS[e as number] ?? String(e);
  return IX_ERROR_TEXT[name] ?? name;
}

export function txErrorJson(e: LiteTxError): RpcTxError {
  if (typeof e === "number") return TX_ERRORS[e] ?? `TransactionError${e}`;
  if (e instanceof TransactionErrorInstructionError) return { InstructionError: [e.index, ixErrorJson(e.err())] };
  if (e instanceof TransactionErrorDuplicateInstruction) return { DuplicateInstruction: e.index };
  if (e instanceof TransactionErrorInsufficientFundsForRent) return { InsufficientFundsForRent: { account_index: e.accountIndex } };
  if (e instanceof TransactionErrorProgramExecutionTemporarilyRestricted)
    return { ProgramExecutionTemporarilyRestricted: { account_index: e.accountIndex } };
  return String(e);
}

export function txErrorText(e: LiteTxError): string {
  if (typeof e === "number") {
    const name = TX_ERRORS[e] ?? String(e);
    return TX_ERROR_TEXT[name] ?? name;
  }
  if (e instanceof TransactionErrorInstructionError) return `Error processing Instruction ${e.index}: ${ixErrorText(e.err())}`;
  if (e instanceof TransactionErrorDuplicateInstruction) return `Transaction contains a duplicate instruction (${e.index}) that is not allowed`;
  if (e instanceof TransactionErrorInsufficientFundsForRent)
    return `Transaction results in an account (${e.accountIndex}) with insufficient funds for rent`;
  return String(e);
}

/** RPC 사전 점검(preflight) 실패를 web3.js가 던지는 그대로 */
function preflightError(err: LiteTxError, logs: string[]): SendTransactionError {
  const transactionMessage =
    err === SIGNATURE_FAILURE ? "Transaction signature verification failure" : `Transaction simulation failed: ${txErrorText(err)}`;
  return new SendTransactionError({ action: "simulate", signature: "", transactionMessage, logs });
}

/** web3.js가 disableRetryOnRateLimit일 때 HTTP 429에서 던지는 것과 같은 모양 */
export function rateLimitError(): Error {
  return new Error(
    `429 Too Many Requests: {"jsonrpc":"2.0","error":{"code":429,"message":"Too many requests for a specific RPC call"},"id":"${randomUUID()}"}`,
  );
}

/** 응답을 받기 전에 연결이 끊겼을 때 Node fetch(undici)가 던지는 것 */
export function fetchFailedError(): Error {
  const err = new TypeError("fetch failed");
  (err as { cause?: unknown }).cause = Object.assign(new Error("other side closed"), { code: "UND_ERR_SOCKET" });
  return err;
}

// ─── 거래 바이트 읽기 ────────────────────────────────────────────

function compactU16(buf: Uint8Array, at: number): [value: number, size: number] {
  let value = 0;
  let size = 0;
  for (;;) {
    const b = buf[at + size];
    value |= (b & 0x7f) << (7 * size);
    size++;
    if ((b & 0x80) === 0) return [value, size];
  }
}

type ParsedTx = {
  raw: Uint8Array;
  tx: VersionedTransaction;
  signature: string;
  legacy: boolean;
  blockhash: string;
  intent: string;
  accountKeys: PublicKey[];
  signatureCount: number;
};

/** 블록해시를 0으로 지운 메시지의 해시. 같은 명령·계정·서명자를 새 블록해시로 다시 서명해도 같은 값이 된다. */
function intentOfMessage(message: Uint8Array): string {
  const versioned = (message[0] & 0x80) !== 0;
  const header = versioned ? 1 : 0;
  const [keyCount, keyLenSize] = compactU16(message, header + 3);
  const at = header + 3 + keyLenSize + keyCount * 32;
  const copy = Uint8Array.from(message);
  copy.fill(0, at, at + 32);
  return createHash("sha256").update(copy).digest("hex");
}

function parseTx(raw: Uint8Array): ParsedTx {
  const tx = VersionedTransaction.deserialize(raw);
  if (tx.message.addressTableLookups.length > 0) throw new Error("LiteSvmConnection: 주소 조회 테이블(ALT)을 쓰는 거래는 지원하지 않습니다");
  const [sigCount, sigLenSize] = compactU16(raw, 0);
  const message = raw.subarray(sigLenSize + sigCount * 64);
  return {
    raw,
    tx,
    signature: bs58.encode(raw.subarray(sigLenSize, sigLenSize + 64)),
    legacy: tx.message.version === "legacy",
    blockhash: tx.message.recentBlockhash,
    intent: intentOfMessage(message),
    accountKeys: tx.message.staticAccountKeys,
    signatureCount: sigCount,
  };
}

/** 이 명령들을 feePayer가 보낼 때의 intent(블록해시 무관). executedCount와 함께 "몇 번 실행됐나"를 셀 때 쓴다. */
export function intentOfInstructions(ixs: TransactionInstruction[], feePayer: PublicKey): string {
  const tx = new Transaction({ feePayer, blockhash: ZERO_BLOCKHASH, lastValidBlockHeight: 0 }).add(...ixs);
  return intentOfMessage(tx.compileMessage().serialize());
}

// ─── 토큰 잔액(getTransaction의 pre/postTokenBalances) ──────────────

function uiTokenAmount(amount: bigint, decimals: number) {
  const digits = amount.toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const frac = decimals > 0 ? digits.slice(-decimals).replace(/0+$/, "") : "";
  const uiAmountString = frac ? `${whole}.${frac}` : whole;
  return { amount: amount.toString(), decimals, uiAmount: Number(uiAmountString), uiAmountString };
}

type Snapshot = { lamports: number[]; tokens: TokenBalance[] };

export type LandedTx = {
  signature: string;
  raw: Uint8Array;
  slot: number;
  blockTime: number;
  err: RpcTxError | null;
  logs: string[];
  fee: number;
  computeUnits: number;
  legacy: boolean;
  intent: string;
  preBalances: number[];
  postBalances: number[];
  preTokenBalances: TokenBalance[];
  postTokenBalances: TokenBalance[];
};

export type TxResponse = {
  slot: number;
  blockTime: number;
  version: "legacy" | 0;
  transaction: { message: VersionedMessage; signatures: string[] };
  meta: {
    err: RpcTxError | null;
    status: { Ok: null } | { Err: RpcTxError };
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances: TokenBalance[];
    postTokenBalances: TokenBalance[];
    logMessages: string[];
    innerInstructions: [];
    loadedAddresses: { writable: PublicKey[]; readonly: PublicKey[] };
    computeUnitsConsumed: number;
    rewards: [];
  };
};

type KeyLike = PublicKey | { toBytes(): Uint8Array } | string;
const keyOf = (k: KeyLike): PublicKey => (typeof k === "string" ? new PublicKey(k) : new PublicKey(k.toBytes()));

export type ProgramFixture = { programId: KeyLike; path: string };

export type ChainSnapshot = {
  svm: Uint8Array;
  landed: LandedTx[];
  okByIntent: [string, number][];
};

// ─── 체인 ──────────────────────────────────────────────────────

export class LiteSvmChain {
  svm: LiteSvm;
  /** 블록 하나의 길이(ms). 작게 하면 블록해시 만료가 빨리 온다 */
  readonly slotMs: number;
  private readonly t0 = Date.now();
  private skipped = 0;
  private readonly genesisHeight = 1_000;
  private readonly seed = randomBytes(8).toString("hex");
  private readonly issued = new Map<string, number>();
  private readonly hashes = new Map<number, string>();
  private readonly decimals = new Map<string, number>();
  private landedBySig = new Map<string, LandedTx>();
  private landedList: LandedTx[] = [];
  private okByIntent = new Map<string, number>();
  /** 체인 시계를 앞으로 돌린 만큼(초). restore()가 0으로 되돌린다 */
  private clockOffsetSecs = 0n;

  constructor(svm: LiteSvm, opts: { slotMs?: number } = {}) {
    this.svm = svm;
    this.slotMs = opts.slotMs ?? 400;
  }

  /** 표준 LiteSVM(SPL Token·Token-2022·ATA·Memo 포함) + 주어진 프로그램(.so) */
  static create(opts: { programs?: ProgramFixture[]; slotMs?: number } = {}): LiteSvmChain {
    const svm = new LiteSvm();
    svm.setBlockhashCheck(false); // 블록해시 수명은 이 어댑터가 관리한다(LiteSVM은 가장 최근 것 하나만 받는다)
    svm.setTransactionHistory(1_000_000n); // 중복 거래(AlreadyProcessed)와 getTransaction에 쓴다
    for (const p of opts.programs ?? []) svm.addProgramFromFile(keyOf(p.programId).toBytes(), p.path);
    return new LiteSvmChain(svm, opts);
  }

  // ── 시간과 블록해시 ──
  blockHeight(): number {
    return this.genesisHeight + this.skipped + Math.floor((Date.now() - this.t0) / this.slotMs);
  }

  /** 건너뛴 슬롯이 없다고 보고 슬롯 = 블록 높이 */
  slot(): number {
    return this.blockHeight();
  }

  advanceBlocks(n: number) {
    this.skipped += n;
  }

  /** 지금까지 나눠 준 블록해시를 모두 만료시킨다. getLatestBlockhash는 새 값을 준다. */
  expireBlockhash() {
    this.advanceBlocks(MAX_BLOCKHASH_AGE + 1);
  }

  latestBlockhash(): { blockhash: string; lastValidBlockHeight: number } {
    const h = this.blockHeight();
    let hash = this.hashes.get(h);
    if (!hash) {
      hash = bs58.encode(createHash("sha256").update(`${this.seed}:${h}`).digest());
      this.hashes.set(h, hash);
      this.issued.set(hash, h);
    }
    return { blockhash: hash, lastValidBlockHeight: h + MAX_BLOCKHASH_AGE };
  }

  blockhashValid(hash: string): boolean {
    const at = this.issued.get(hash);
    return at !== undefined && this.blockHeight() <= at + MAX_BLOCKHASH_AGE;
  }

  private syncClock() {
    const clock = this.svm.getClock();
    clock.slot = BigInt(this.slot());
    clock.unixTimestamp = BigInt(Math.floor(Date.now() / 1000)) + this.clockOffsetSecs;
    this.svm.setClock(clock);
  }

  /** 체인 시계(Clock sysvar의 unix 시각)를 secs초 앞으로(기한이 지난 경우를 시험할 때) */
  warpClock(secs: bigint) {
    this.clockOffsetSecs += secs;
  }

  // ── 계정 ──
  account(key: KeyLike): AccountInfo<Buffer> | null {
    const a = this.svm.getAccount(keyOf(key).toBytes());
    if (!a || a.lamports() === 0n) return null;
    return {
      lamports: Number(a.lamports()),
      owner: new PublicKey(a.owner()),
      data: Buffer.from(a.data()),
      executable: a.executable(),
      rentEpoch: Number(a.rentEpoch()),
    };
  }

  lamports(key: KeyLike): number {
    return Number(this.svm.getBalance(keyOf(key).toBytes()) ?? 0n);
  }

  /** LiteSVM의 시험용 금고에서 SOL을 보낸다(기록에 남기지 않는 준비 동작) */
  airdrop(key: KeyLike, lamports: number | bigint) {
    const r = this.svm.airdrop(keyOf(key).toBytes(), BigInt(lamports));
    if (r instanceof FailedTransactionMetadata) throw new Error(`airdrop 실패: ${txErrorText(r.err())}`);
  }

  private mintDecimals(mint: string): number {
    let d = this.decimals.get(mint);
    if (d === undefined) {
      const info = this.account(mint);
      d = info && info.data.length >= 45 ? info.data[44] : 0;
      this.decimals.set(mint, d);
    }
    return d;
  }

  private balancesOf(keys: PublicKey[]): Snapshot {
    const lamports: number[] = [];
    const tokens: TokenBalance[] = [];
    keys.forEach((k, accountIndex) => {
      const info = this.account(k);
      lamports.push(info?.lamports ?? 0);
      if (!info) return;
      const programId = info.owner.toBase58();
      const d = info.data;
      const isTokenAccount =
        (programId === TOKEN_PROGRAM && d.length === 165) || (programId === TOKEN_2022_PROGRAM && (d.length === 165 || (d.length > 165 && d[165] === 2)));
      if (!isTokenAccount || d[108] === 0) return; // 0 = 초기화 안 됨
      const mint = bs58.encode(d.subarray(0, 32));
      tokens.push({
        accountIndex,
        mint,
        owner: bs58.encode(d.subarray(32, 64)),
        programId,
        uiTokenAmount: uiTokenAmount(d.readBigUInt64LE(64), this.mintDecimals(mint)),
      });
    });
    return { lamports, tokens };
  }

  // ── 거래 ──
  /**
   * 거래 하나를 RPC처럼 처리한다. preflight면 실패를 SendTransactionError로 던진다.
   * 돌려준 landed가 없으면 체인에 안 들어간 것(버려짐·중복·수수료를 못 낸 거래).
   */
  submit(raw: Uint8Array, opts: { preflight: boolean; drop?: boolean }): { signature: string; landed: LandedTx | null } {
    const p = parseTx(raw);
    this.syncClock();
    const fresh = this.blockhashValid(p.blockhash);
    if (opts.preflight) {
      if (!fresh) throw preflightError(BLOCKHASH_NOT_FOUND, []);
      const sim = p.legacy ? this.svm.simulateLegacyTransaction(raw) : this.svm.simulateVersionedTransaction(raw);
      if (sim instanceof FailedTransactionMetadata) throw preflightError(sim.err(), sim.meta().logs());
    }
    if (opts.drop || !fresh) return { signature: p.signature, landed: null }; // 리더가 버린 거래(만료된 블록해시 포함)

    const pre = this.balancesOf(p.accountKeys);
    const res = p.legacy ? this.svm.sendLegacyTransaction(raw) : this.svm.sendVersionedTransaction(raw);
    const failed = res instanceof FailedTransactionMetadata ? res : null;
    if (failed && failed.err() === ALREADY_PROCESSED) return { signature: p.signature, landed: null };
    if (!this.svm.getTransaction(bs58.decode(p.signature))) return { signature: p.signature, landed: null }; // 수수료 전 단계에서 실패
    const post = this.balancesOf(p.accountKeys);
    const meta = failed ? failed.meta() : (res as Exclude<typeof res, FailedTransactionMetadata>);
    const landed: LandedTx = {
      signature: p.signature,
      raw: Uint8Array.from(raw),
      slot: this.slot(),
      blockTime: Math.floor(Date.now() / 1000),
      err: failed ? txErrorJson(failed.err()) : null,
      logs: meta.logs(),
      fee: LAMPORTS_PER_SIGNATURE * p.signatureCount,
      computeUnits: Number(meta.computeUnitsConsumed()),
      legacy: p.legacy,
      intent: p.intent,
      preBalances: pre.lamports,
      postBalances: post.lamports,
      preTokenBalances: pre.tokens,
      postTokenBalances: post.tokens,
    };
    this.landedBySig.set(landed.signature, landed);
    this.landedList.push(landed);
    if (!landed.err) this.okByIntent.set(landed.intent, (this.okByIntent.get(landed.intent) ?? 0) + 1);
    return { signature: p.signature, landed };
  }

  landedTx(signature: string): LandedTx | undefined {
    return this.landedBySig.get(signature);
  }

  /** 들어간 거래 전부(순서대로). 실패해서 수수료만 낸 거래도 있다(err) */
  landed(): readonly LandedTx[] {
    return this.landedList;
  }

  /** 이 서명이 성공으로 실행된 횟수(0 또는 1) */
  executedCount(signature: string): number {
    const l = this.landedBySig.get(signature);
    return l && !l.err ? 1 : 0;
  }

  /**
   * 같은 내용(명령·계정·서명자, 블록해시만 다를 수 있음)의 거래가 성공으로 실행된 횟수.
   * 서명, raw 바이트, intentOfInstructions()의 값 중 아무것이나 받는다.
   */
  executedIntentCount(ref: string | Uint8Array): number {
    const intent =
      typeof ref !== "string" ? parseTx(ref).intent : this.landedBySig.get(ref)?.intent ?? ref;
    return this.okByIntent.get(intent) ?? 0;
  }

  /** 지금 상태를 통째로 저장(LiteSVM 상태 + 어댑터 기록) */
  snapshot(): ChainSnapshot {
    return { svm: this.svm.toBytes(), landed: [...this.landedList], okByIntent: [...this.okByIntent] };
  }

  /** snapshot() 때로 되돌린다. 시간(블록 높이)은 계속 흐른다. */
  restore(s: ChainSnapshot) {
    this.clockOffsetSecs = 0n;
    this.svm = LiteSvm.fromBytes(s.svm);
    this.landedList = [...s.landed];
    this.landedBySig = new Map(s.landed.map((l) => [l.signature, l]));
    this.okByIntent = new Map(s.okByIntent);
  }

  toResponse(l: LandedTx): TxResponse {
    const tx = VersionedTransaction.deserialize(l.raw);
    return {
      slot: l.slot,
      blockTime: l.blockTime,
      version: l.legacy ? "legacy" : 0,
      transaction: { message: tx.message, signatures: tx.signatures.map((s) => bs58.encode(s)) },
      meta: {
        err: l.err,
        status: l.err ? { Err: l.err } : { Ok: null },
        fee: l.fee,
        preBalances: l.preBalances,
        postBalances: l.postBalances,
        preTokenBalances: l.preTokenBalances,
        postTokenBalances: l.postTokenBalances,
        logMessages: l.logs,
        innerInstructions: [],
        loadedAddresses: { writable: [], readonly: [] },
        computeUnitsConsumed: l.computeUnits,
        rewards: [],
      },
    };
  }
}

// ─── 연결(RPC 하나) ─────────────────────────────────────────────

/** 다음 호출들에 넣을 오류. 숫자는 남은 횟수(0이면 없음). */
export type Faults = {
  /** 다음 N번의 getSignatureStatuses가 "429 Too Many Requests"를 던진다 */
  statusErrorsLeft: number;
  /** 다음 N번의 sendRawTransaction이 들어가기 전에 429를 던진다 */
  sendErrorsLeft: number;
  /** 다음 N번의 sendRawTransaction은 체인에 들어간 뒤 호출자에게 "fetch failed"를 던진다(응답 유실) */
  sendThrowsAfterLanding: number;
  /** 다음 N번의 sendRawTransaction은 서명을 돌려주지만 체인에 넣지 않는다(리더가 버림). 같은 바이트를 다시 보내면 들어간다 */
  dropSends: number;
  /** 들어간 거래가 서명마다 처음 N번의 상태 조회에서는 processed로 보인다 */
  confirmLagPolls: number;
};

const noFaults = (): Faults => ({ statusErrorsLeft: 0, sendErrorsLeft: 0, sendThrowsAfterLanding: 0, dropSends: 0, confirmLagPolls: 0 });

type Ctx<T> = { context: { slot: number }; value: T };

export type SignatureStatusResult = {
  slot: number;
  confirmations: number | null;
  err: RpcTxError | null;
  confirmationStatus: "processed" | "confirmed" | "finalized";
};

const IMPLEMENTED_PREFIX = /^(get|send|confirm|request|simulate|on|remove|is)[A-Z]/;

export class LiteSvmConnection {
  readonly commitment: Commitment = "confirmed";
  readonly rpcEndpoint: string;
  faults: Faults = noFaults();
  /** 메서드별 호출 수 */
  readonly calls: Record<string, number> = {};
  /** 모든 RPC 호출 앞에서 불린다. 던지면 그 호출이 실패한다(지연·임의 오류 주입). 초기값을 꼭 둔다: 없으면 Proxy가 on* 메서드로 본다 */
  onCall: ((method: string, args: unknown[]) => void | Promise<void>) | undefined = undefined;
  private readonly failures = new Map<string, { left: number; make: () => Error }>();
  private readonly polls = new Map<string, number>();

  constructor(
    readonly chain: LiteSvmChain,
    readonly name = "litesvm",
  ) {
    this.rpcEndpoint = `litesvm://${name}`;
    // 없는 RPC 메서드를 부르면 undefined 대신 무엇을 더해야 하는지 알려 준다
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (prop in target || typeof prop !== "string" || !IMPLEMENTED_PREFIX.test(prop)) return Reflect.get(target, prop, receiver);
        return () => {
          throw new Error(`LiteSvmConnection.${prop}()는 아직 없습니다. tests/support/litesvm-connection.ts에 더하세요`);
        };
      },
    });
  }

  /** method의 다음 times번 호출이 오류를 던진다(기본: 429) */
  failNext(method: string, times = 1, make: () => Error = rateLimitError) {
    this.failures.set(method, { left: times, make });
  }

  /** 오류 주입, 호출 수, 상태 조회 횟수를 지운다(체인은 그대로) */
  reset() {
    this.faults = noFaults();
    this.failures.clear();
    this.polls.clear();
    this.onCall = undefined;
    for (const k of Object.keys(this.calls)) delete this.calls[k];
  }

  private async enter(method: string, args: unknown[]) {
    this.calls[method] = (this.calls[method] ?? 0) + 1;
    await this.onCall?.(method, args);
    const f = this.failures.get(method);
    if (f && f.left > 0) {
      f.left--;
      throw f.make();
    }
  }

  private ctx<T>(value: T): Ctx<T> {
    return { context: { slot: this.chain.slot() }, value };
  }

  // ── 블록 ──
  async getLatestBlockhash(_c?: unknown) {
    await this.enter("getLatestBlockhash", [_c]);
    return this.chain.latestBlockhash();
  }

  async getLatestBlockhashAndContext(_c?: unknown) {
    await this.enter("getLatestBlockhashAndContext", [_c]);
    return this.ctx(this.chain.latestBlockhash());
  }

  async isBlockhashValid(blockhash: string, _c?: unknown) {
    await this.enter("isBlockhashValid", [blockhash, _c]);
    return this.ctx(this.chain.blockhashValid(blockhash));
  }

  async getBlockHeight(_c?: unknown) {
    await this.enter("getBlockHeight", [_c]);
    return this.chain.blockHeight();
  }

  async getSlot(_c?: unknown) {
    await this.enter("getSlot", [_c]);
    return this.chain.slot();
  }

  // ── 계정 ──
  async getAccountInfo(key: KeyLike, _c?: unknown) {
    await this.enter("getAccountInfo", [key, _c]);
    return this.chain.account(key);
  }

  async getAccountInfoAndContext(key: KeyLike, _c?: unknown) {
    await this.enter("getAccountInfoAndContext", [key, _c]);
    return this.ctx(this.chain.account(key));
  }

  async getMultipleAccountsInfo(keys: KeyLike[], _c?: unknown) {
    await this.enter("getMultipleAccountsInfo", [keys, _c]);
    return keys.map((k) => this.chain.account(k));
  }

  async getMultipleAccountsInfoAndContext(keys: KeyLike[], _c?: unknown) {
    await this.enter("getMultipleAccountsInfoAndContext", [keys, _c]);
    return this.ctx(keys.map((k) => this.chain.account(k)));
  }

  async getBalance(key: KeyLike, _c?: unknown) {
    await this.enter("getBalance", [key, _c]);
    return this.chain.lamports(key);
  }

  async getBalanceAndContext(key: KeyLike, _c?: unknown) {
    await this.enter("getBalanceAndContext", [key, _c]);
    return this.ctx(this.chain.lamports(key));
  }

  async getMinimumBalanceForRentExemption(dataLength: number, _c?: unknown) {
    await this.enter("getMinimumBalanceForRentExemption", [dataLength, _c]);
    return Number(this.chain.svm.minimumBalanceForRentExemption(BigInt(dataLength)));
  }

  async requestAirdrop(key: KeyLike, lamports: number) {
    await this.enter("requestAirdrop", [key, lamports]);
    this.chain.airdrop(key, lamports);
    return bs58.encode(randomBytes(64));
  }

  // ── 거래 ──
  async sendRawTransaction(raw: Buffer | Uint8Array | number[], opts: SendOptions = {}): Promise<string> {
    await this.enter("sendRawTransaction", [raw, opts]);
    if (this.faults.sendErrorsLeft > 0) {
      this.faults.sendErrorsLeft--;
      throw rateLimitError();
    }
    const bytes = Uint8Array.from(raw);
    if (bytes.length > PACKET_DATA_SIZE) {
      throw new SendTransactionError({
        action: opts.skipPreflight ? "send" : "simulate",
        signature: "",
        transactionMessage: `base64 encoded solana_transaction::versioned::VersionedTransaction too large: ${Math.ceil(bytes.length / 3) * 4} bytes (max: encoded/raw 1644/1232)`,
      });
    }
    const drop = this.faults.dropSends > 0;
    if (drop) this.faults.dropSends--;
    const { signature, landed } = this.chain.submit(bytes, { preflight: !opts.skipPreflight, drop });
    if (landed && this.faults.sendThrowsAfterLanding > 0) {
      this.faults.sendThrowsAfterLanding--;
      throw fetchFailedError();
    }
    return signature;
  }

  /** 테스트 편의: legacy Transaction이면 블록해시를 채우고 signers로 서명해 보낸다 */
  async sendTransaction(tx: Transaction | VersionedTransaction, signersOrOpts?: Signer[] | SendOptions, maybeOpts?: SendOptions) {
    if (tx instanceof VersionedTransaction) return this.sendRawTransaction(tx.serialize(), (signersOrOpts as SendOptions) ?? {});
    const signers = (signersOrOpts as Signer[]) ?? [];
    if (!tx.recentBlockhash) {
      const { blockhash, lastValidBlockHeight } = this.chain.latestBlockhash();
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;
    }
    if (signers.length) tx.sign(...signers);
    return this.sendRawTransaction(tx.serialize(), maybeOpts ?? {});
  }

  async getSignatureStatuses(signatures: string[], _cfg?: unknown): Promise<Ctx<(SignatureStatusResult | null)[]>> {
    await this.enter("getSignatureStatuses", [signatures, _cfg]);
    if (this.faults.statusErrorsLeft > 0) {
      this.faults.statusErrorsLeft--;
      throw rateLimitError();
    }
    const height = this.chain.blockHeight();
    const value = signatures.map((sig) => {
      const l = this.chain.landedTx(sig);
      if (!l) return null;
      const seen = (this.polls.get(sig) ?? 0) + 1;
      this.polls.set(sig, seen);
      if (seen <= this.faults.confirmLagPolls) return { slot: l.slot, confirmations: 0, err: l.err, confirmationStatus: "processed" as const };
      const depth = height - l.slot;
      return depth > FINALIZE_AFTER
        ? { slot: l.slot, confirmations: null, err: l.err, confirmationStatus: "finalized" as const }
        : { slot: l.slot, confirmations: Math.max(1, depth), err: l.err, confirmationStatus: "confirmed" as const };
    });
    return this.ctx(value);
  }

  async getSignatureStatus(signature: string, cfg?: unknown) {
    const { context, value } = await this.getSignatureStatuses([signature], cfg);
    return { context, value: value[0] };
  }

  /** 들어간 거래만 확인한다(기다리지 않음). 안 들어갔으면 던진다. */
  async confirmTransaction(strategy: string | { signature: string }, _c?: unknown) {
    await this.enter("confirmTransaction", [strategy, _c]);
    const signature = typeof strategy === "string" ? strategy : strategy.signature;
    const l = this.chain.landedTx(signature);
    if (!l) throw new Error(`LiteSvmConnection: ${signature} 거래가 체인에 없습니다`);
    return this.ctx({ err: l.err });
  }

  async getTransaction(signature: string, _opts?: unknown): Promise<TxResponse | null> {
    await this.enter("getTransaction", [signature, _opts]);
    const l = this.chain.landedTx(signature);
    return l ? this.chain.toResponse(l) : null;
  }

  /** 이 계정을 쓴 거래의 서명(최신이 먼저). before면 그보다 오래된 것부터, until이면 그 서명 앞(더 새것)까지 */
  async getSignaturesForAddress(
    address: KeyLike,
    opts: { before?: string; until?: string; limit?: number } = {},
    _c?: unknown,
  ) {
    await this.enter("getSignaturesForAddress", [address, opts]);
    const key = keyOf(address).toBase58();
    const out: { signature: string; slot: number; err: RpcTxError | null; memo: null; blockTime: number; confirmationStatus: "confirmed" }[] = [];
    let started = !opts.before;
    for (const l of [...this.chain.landed()].reverse()) {
      if (!started) {
        if (l.signature === opts.before) started = true;
        continue;
      }
      if (opts.until && l.signature === opts.until) break;
      if (!parseTx(l.raw).accountKeys.some((k) => k.toBase58() === key)) continue;
      out.push({ signature: l.signature, slot: l.slot, err: l.err, memo: null, blockTime: l.blockTime, confirmationStatus: "confirmed" });
      if (out.length >= (opts.limit ?? 1000)) break;
    }
    return out;
  }
}
