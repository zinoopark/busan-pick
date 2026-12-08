// 계약 셋의 명령 만들기와 계정 읽기. IDL: anchor/idl/busan_{ito,registry,market}.json
//  - busan_ito(발행): ITO 공고·청약·마감·배정(STO)·상장. 관리 명령은 관리자 셋 중 둘(ops + 준법감시)이 서명한다.
//  - busan_registry(명부): KYC 투자자, 보유 계좌, 양도 제한(transfer hook), 배당(누적 방식).
//  - busan_market(시장): DB증권이 운영하는 가게 토큰/KRW 상수곱 풀.
// 가게 토큰은 Token-2022(transfer hook = 명부), KRW·USDC는 SPL Token.
import { AnchorProvider, Program } from "@anchor-lang/core";
import BN from "bn.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  type AccountMeta,
  type Keypair,
  PublicKey,
  SystemProgram,
  type Transaction,
  type TransactionInstruction,
  type VersionedTransaction,
} from "@solana/web3.js";

import itoIdl from "../../../anchor/idl/busan_ito.json" with { type: "json" };
import marketIdl from "../../../anchor/idl/busan_market.json" with { type: "json" };
import registryIdl from "../../../anchor/idl/busan_registry.json" with { type: "json" };
import type { BusanIto } from "../../../anchor/idl/busan_ito";
import type { BusanMarket } from "../../../anchor/idl/busan_market";
import type { BusanRegistry } from "../../../anchor/idl/busan_registry";
import { connection } from "./chain/connection";
import { opsKeypair } from "./chain/keys";
import { ata, shareAta } from "./chain/tokens";

export const PHASE = { priority: 0, general: 1, settling: 2, cancelled: 3, listed: 4 } as const;
export type PhaseNum = (typeof PHASE)[keyof typeof PHASE];

/** 관리 명령에 필요한 서명 수(관리자 셋: ops, 준법감시, 비상용) */
export const ADMIN_THRESHOLD = 2;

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
  closeAt: number;
  shop: string;
  lpProvider: string;
};

export type SubAccount = { phase: PhaseNum; requested: number; allocated: number; settled: boolean };

export type HoldingAccount = {
  address: PublicKey;
  tokenAccount: PublicKey;
  owner: PublicKey;
  beneficiary: PublicKey;
  balance: number;
  owed: number;
  claimed: number;
  frozen: boolean;
  /** 지금 받으면 받을 배당(확정된 owed + 마지막 확정 뒤 쌓인 몫) */
  claimable: number;
};

type Programs = { ito: Program<BusanIto>; registry: Program<BusanRegistry>; market: Program<BusanMarket> };
let programs: Programs | null = null;

function progs(): Programs {
  if (programs) return programs;
  const ops = opsKeypair();
  // 명령을 만들기만 하므로 서명은 쓰지 않는다(보내기는 chain/connection.sendIxs).
  const wallet = {
    publicKey: ops.publicKey,
    payer: ops,
    signTransaction: async <T extends Transaction | VersionedTransaction>(tx: T) => tx,
    signAllTransactions: async <T extends Transaction | VersionedTransaction>(txs: T[]) => txs,
  };
  const provider = new AnchorProvider(connection(), wallet, { commitment: "confirmed" });
  programs = {
    ito: new Program<BusanIto>(itoIdl as BusanIto, provider),
    registry: new Program<BusanRegistry>(registryIdl as BusanRegistry, provider),
    market: new Program<BusanMarket>(marketIdl as BusanMarket, provider),
  };
  return programs;
}

const addr = (idl: { address: string }) => new PublicKey(idl.address);
/** 발행(ITO) 프로그램 */
export const programId = () => addr(itoIdl);
export const registryProgramId = () => addr(registryIdl);
export const marketProgramId = () => addr(marketIdl);

const seed = (s: string) => Buffer.from(s);
const pdaOf = (program: PublicKey, ...seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, program)[0];
const ito_ = (...s: (Buffer | Uint8Array)[]) => pdaOf(programId(), ...s);
const reg_ = (...s: (Buffer | Uint8Array)[]) => pdaOf(registryProgramId(), ...s);
const mkt_ = (...s: (Buffer | Uint8Array)[]) => pdaOf(marketProgramId(), ...s);

// 발행
export const configPda = () => ito_(seed("config"));
export const itoPda = (mint: PublicKey) => ito_(seed("ito"), mint.toBuffer());
export const escrowPda = (mint: PublicKey) => ito_(seed("escrow"), itoPda(mint).toBuffer());
export const eligPda = (mint: PublicKey, wallet: PublicKey) => ito_(seed("elig"), itoPda(mint).toBuffer(), wallet.toBuffer());
export const subPda = (mint: PublicKey, owner: PublicKey, phase: PhaseNum) =>
  ito_(seed("sub"), itoPda(mint).toBuffer(), owner.toBuffer(), Uint8Array.from([phase]));
// 명부
export const registryConfigPda = () => reg_(seed("registry"));
export const investorPda = (wallet: PublicKey) => reg_(seed("investor"), wallet.toBuffer());
export const securityPda = (mint: PublicKey) => reg_(seed("security"), mint.toBuffer());
export const dividendVault = (mint: PublicKey) => reg_(seed("div_vault"), securityPda(mint).toBuffer());
export const extraMetasPda = (mint: PublicKey) => reg_(seed("extra-account-metas"), mint.toBuffer());
export const holdingPda = (tokenAccount: PublicKey) => reg_(seed("holding"), tokenAccount.toBuffer());
// 시장
export const marketConfigPda = () => mkt_(seed("market"));
export const poolPda = (mint: PublicKey) => mkt_(seed("pool"), mint.toBuffer());
export { shareAta };
export const poolShareVault = (mint: PublicKey) => shareAta(mint, poolPda(mint));
export const poolKrwVault = (mint: PublicKey) => getAssociatedTokenAddressSync(krwMintSync(), poolPda(mint), true, TOKEN_PROGRAM_ID);

let krwMintCache: PublicKey | null = null;
/** KRW 민트(발행 config에서 한 번 읽어 둔다) */
export async function krwMint(): Promise<PublicKey> {
  if (krwMintCache) return krwMintCache;
  const cfg = await progs().ito.account.config.fetch(configPda());
  krwMintCache = cfg.krwMint as PublicKey;
  return krwMintCache;
}
function krwMintSync(): PublicKey {
  if (!krwMintCache) throw new Error("KRW 민트를 아직 읽지 않았어요(krwMint()를 먼저)");
  return krwMintCache;
}
/** 테스트·시드: KRW 민트를 미리 알려 둔다(config를 만들기 전) */
export function setKrwMint(mint: PublicKey) {
  krwMintCache = mint;
}

const bn = (n: number | bigint) => new BN(n.toString());
const ops = () => opsKeypair().publicKey;
const signerMeta = (k: PublicKey): AccountMeta => ({ pubkey: k, isSigner: true, isWritable: false });
/** 관리 명령의 정족수 서명: ops(수수료도 낸다) + 준법감시 */
const quorum = (compliance: PublicKey): AccountMeta[] => [signerMeta(ops()), signerMeta(compliance)];

/** 가게 토큰을 옮길 때 Token-2022가 명부 hook에 넘길 계정(remaining accounts) */
export function hookAccounts(mint: PublicKey, fromTokenAccount: PublicKey, toTokenAccount: PublicKey): AccountMeta[] {
  return [
    { pubkey: securityPda(mint), isSigner: false, isWritable: false },
    { pubkey: holdingPda(fromTokenAccount), isSigner: false, isWritable: true },
    { pubkey: holdingPda(toTokenAccount), isSigner: false, isWritable: true },
    { pubkey: registryProgramId(), isSigner: false, isWritable: false },
    { pubkey: extraMetasPda(mint), isSigner: false, isWritable: false },
  ];
}

// ─── 처음 한 번 ──────────────────────────────────────────────

export async function configExists(): Promise<boolean> {
  return !!(await progs().ito.account.config.fetchNullable(configPda()));
}

/** 세 프로그램의 설정: 발행(관리자 셋, 2명 서명), 명부(준법감시 키), 시장(운영자 = ops) */
export async function ixsInitialize(p: { krw: PublicKey; compliance: PublicKey; cold: PublicKey }): Promise<TransactionInstruction[]> {
  const { ito, registry, market } = progs();
  return [
    await ito.methods
      .initialize([ops(), p.compliance, p.cold], ADMIN_THRESHOLD, p.krw)
      .accountsPartial({ payer: ops(), config: configPda(), systemProgram: SystemProgram.programId })
      .instruction(),
    await registry.methods
      .initialize(p.compliance)
      .accountsPartial({ payer: ops(), config: registryConfigPda(), krwMint: p.krw, systemProgram: SystemProgram.programId })
      .instruction(),
    await market.methods
      .initialize(ops())
      .accountsPartial({ payer: ops(), config: marketConfigPda(), krwMint: p.krw, systemProgram: SystemProgram.programId })
      .instruction(),
  ];
}

// ─── 발행(ITO) ───────────────────────────────────────────────

export async function ixCreateIto(p: {
  shareMint: PublicKey;
  shop: PublicKey;
  lpProvider: PublicKey;
  price: number;
  offerQty: number;
  priorityQty: number;
  liquidityQty: number;
  minRaiseBps: number;
  closeAt: number;
  compliance: PublicKey;
}): Promise<TransactionInstruction> {
  return progs()
    .ito.methods.createIto({
      shop: p.shop,
      lpProvider: p.lpProvider,
      priceKrw: bn(p.price),
      offerQty: bn(p.offerQty),
      priorityQty: bn(p.priorityQty),
      liquidityQty: bn(p.liquidityQty),
      minRaiseBps: p.minRaiseBps,
      closeAt: bn(p.closeAt),
    })
    .accountsPartial({
      payer: ops(),
      config: configPda(),
      krwMint: await krwMint(),
      shareMint: p.shareMint,
      ito: itoPda(p.shareMint),
      escrow: escrowPda(p.shareMint),
      registryConfig: registryConfigPda(),
      security: securityPda(p.shareMint),
      dividendVault: dividendVault(p.shareMint),
      extraAccountMetaList: extraMetasPda(p.shareMint),
      registryProgram: registryProgramId(),
      tokenProgram: TOKEN_PROGRAM_ID,
      token2022Program: TOKEN_2022_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .remainingAccounts(quorum(p.compliance))
    .instruction();
}

export async function ixGrantPriority(mint: PublicKey, wallet: PublicKey, compliance: PublicKey): Promise<TransactionInstruction> {
  return progs()
    .ito.methods.grantPriority()
    .accountsPartial({
      payer: ops(),
      config: configPda(),
      ito: itoPda(mint),
      wallet,
      eligibility: eligPda(mint, wallet),
      systemProgram: SystemProgram.programId,
    })
    .remainingAccounts(quorum(compliance))
    .instruction();
}

export async function ixSubscribe(mint: PublicKey, subscriber: PublicKey, qty: number, phase: PhaseNum): Promise<TransactionInstruction> {
  return progs()
    .ito.methods.subscribe(bn(qty))
    .accountsPartial({
      feePayer: ops(),
      subscriber,
      ito: itoPda(mint),
      eligibility: phase === PHASE.priority ? eligPda(mint, subscriber) : null,
      subscription: subPda(mint, subscriber, phase),
      subscriberKrw: ata(await krwMint(), subscriber),
      escrow: escrowPda(mint),
      investor: investorPda(subscriber),
      holding: holdingPda(shareAta(mint, subscriber)),
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function ixAdvance(mint: PublicKey, compliance: PublicKey): Promise<TransactionInstruction> {
  return progs()
    .ito.methods.advance()
    .accountsPartial({ config: configPda(), ito: itoPda(mint) })
    .remainingAccounts(quorum(compliance))
    .instruction();
}

export async function ixExpire(mint: PublicKey): Promise<TransactionInstruction> {
  return progs().ito.methods.expire().accountsPartial({ ito: itoPda(mint) }).instruction();
}

export async function ixSettle(mint: PublicKey, owner: PublicKey, phase: PhaseNum): Promise<TransactionInstruction> {
  const share = shareAta(mint, owner);
  return progs()
    .ito.methods.settle()
    .accountsPartial({
      ito: itoPda(mint),
      subscription: subPda(mint, owner, phase),
      subscriberKrw: ata(await krwMint(), owner),
      subscriberShare: share,
      escrow: escrowPda(mint),
      shareMint: mint,
      security: securityPda(mint),
      holding: holdingPda(share),
      registryProgram: registryProgramId(),
      tokenProgram: TOKEN_PROGRAM_ID,
      token2022Program: TOKEN_2022_PROGRAM_ID,
    })
    .instruction();
}

export async function ixList(mint: PublicKey, lpProvider: PublicKey, shop: PublicKey, compliance: PublicKey): Promise<TransactionInstruction> {
  const krw = await krwMint();
  const lpShare = shareAta(mint, lpProvider);
  return progs()
    .ito.methods.list()
    .accountsPartial({
      config: configPda(),
      ito: itoPda(mint),
      shareMint: mint,
      escrow: escrowPda(mint),
      lpProviderShare: lpShare,
      lpProviderKrw: ata(krw, lpProvider),
      shopKrw: ata(krw, shop),
      security: securityPda(mint),
      lpHolding: holdingPda(lpShare),
      registryProgram: registryProgramId(),
      tokenProgram: TOKEN_PROGRAM_ID,
      token2022Program: TOKEN_2022_PROGRAM_ID,
    })
    .remainingAccounts(quorum(compliance))
    .instruction();
}

// ─── 명부 ────────────────────────────────────────────────────

/** 준법감시: KYC를 마친 지갑(venue면 풀 PDA)을 투자자로 */
export async function ixApproveInvestor(wallet: PublicKey, compliance: PublicKey, venue = false): Promise<TransactionInstruction> {
  return progs()
    .registry.methods.approveInvestor(venue)
    .accountsPartial({
      payer: ops(),
      authority: compliance,
      config: registryConfigPda(),
      wallet,
      investor: investorPda(wallet),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** 보유 계좌 열기(투자자의 빈 가게 토큰 계좌). 누구나 부를 수 있다 */
export async function ixOpenHolding(mint: PublicKey, owner: PublicKey, tokenAccount = shareAta(mint, owner)): Promise<TransactionInstruction> {
  return progs()
    .registry.methods.openHolding()
    .accountsPartial({
      payer: ops(),
      investor: investorPda(owner),
      security: securityPda(mint),
      tokenAccount,
      holding: holdingPda(tokenAccount),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function ixSetBeneficiary(holdingTokenAccount: PublicKey, beneficiary: PublicKey, compliance: PublicKey): Promise<TransactionInstruction> {
  return progs()
    .registry.methods.setBeneficiary(beneficiary)
    .accountsPartial({ authority: compliance, config: registryConfigPda(), holding: holdingPda(holdingTokenAccount) })
    .instruction();
}

/** 준법감시: 보유 계좌 동결·해제(동결되면 보내지도 받지도 못한다) */
export async function ixSetFrozen(holdingTokenAccount: PublicKey, frozen: boolean, compliance: PublicKey): Promise<TransactionInstruction> {
  return progs()
    .registry.methods.setFrozen(frozen)
    .accountsPartial({ authority: compliance, config: registryConfigPda(), holding: holdingPda(holdingTokenAccount) })
    .instruction();
}

/** 발행사(민트 권한자)가 직접 찍은 토큰을 명부에 적는다(묶음 상품처럼 ITO 없이 발행할 때) */
export async function ixRecordMint(mint: PublicKey, mintAuthority: PublicKey, tokenAccount: PublicKey, amount: number): Promise<TransactionInstruction> {
  return progs()
    .registry.methods.recordMint(bn(amount))
    .accountsPartial({ mintAuthority, mint, security: securityPda(mint), holding: holdingPda(tokenAccount) })
    .instruction();
}

/** 발행사가 ITO 없이 만든 증권(묶음 상품)을 명부에 등록 */
export async function ixRegisterSecurity(mint: PublicKey, mintAuthority: PublicKey, issuer: PublicKey): Promise<TransactionInstruction> {
  return progs()
    .registry.methods.registerSecurity(issuer)
    .accountsPartial({
      payer: ops(),
      mintAuthority,
      config: registryConfigPda(),
      mint,
      krwMint: await krwMint(),
      security: securityPda(mint),
      dividendVault: dividendVault(mint),
      extraAccountMetaList: extraMetasPda(mint),
      tokenProgram: TOKEN_PROGRAM_ID,
      token2022Program: TOKEN_2022_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function ixDeclareDividend(mint: PublicKey, issuer: PublicKey, perToken: number): Promise<TransactionInstruction> {
  return progs()
    .registry.methods.declareDividend(bn(perToken))
    .accountsPartial({
      issuer,
      security: securityPda(mint),
      dividendVault: dividendVault(mint),
      issuerKrw: ata(await krwMint(), issuer),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

/** 배당 받기: 보유 계좌의 몫을 받을 사람(beneficiary)의 KRW 계좌로 */
export async function ixClaim(mint: PublicKey, holdingTokenAccount: PublicKey, beneficiary: PublicKey): Promise<TransactionInstruction> {
  return progs()
    .registry.methods.claim()
    .accountsPartial({
      security: securityPda(mint),
      holding: holdingPda(holdingTokenAccount),
      dividendVault: dividendVault(mint),
      recipientKrw: ata(await krwMint(), beneficiary),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

// ─── 시장 ────────────────────────────────────────────────────

/** 운영자(ops)가 풀을 연다(금고 둘 = 풀 PDA의 ATA) */
export async function ixCreatePool(mint: PublicKey, lpProvider: PublicKey): Promise<TransactionInstruction> {
  const krw = await krwMint();
  return progs()
    .market.methods.createPool()
    .accountsPartial({
      payer: ops(),
      authority: ops(),
      config: marketConfigPda(),
      lpProvider,
      krwMint: krw,
      shareMint: mint,
      pool: poolPda(mint),
      shareVault: poolShareVault(mint),
      krwVault: poolKrwVault(mint),
      tokenProgram: TOKEN_PROGRAM_ID,
      token2022Program: TOKEN_2022_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** 유동성 공급자가 빈 풀에 처음 유동성을 넣는다 */
export async function ixSeedLiquidity(mint: PublicKey, lpProvider: PublicKey, share: number, krwAmount: number): Promise<TransactionInstruction> {
  const krw = await krwMint();
  const lpShare = shareAta(mint, lpProvider);
  return progs()
    .market.methods.seedLiquidity(bn(share), bn(krwAmount))
    .accountsPartial({
      lpProvider,
      pool: poolPda(mint),
      shareMint: mint,
      shareVault: poolShareVault(mint),
      krwVault: poolKrwVault(mint),
      lpShare,
      lpKrw: ata(krw, lpProvider),
      tokenProgram: TOKEN_PROGRAM_ID,
      token2022Program: TOKEN_2022_PROGRAM_ID,
    })
    .remainingAccounts(hookAccounts(mint, lpShare, poolShareVault(mint)))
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
  const userShare = shareAta(p.shareMint, p.user);
  const vault = poolShareVault(p.shareMint);
  return progs()
    .market.methods.swap(p.krwToShare, p.exactOut, bn(p.amount), bn(p.limit))
    .accountsPartial({
      user: p.user,
      pool: poolPda(p.shareMint),
      shareMint: p.shareMint,
      shareVault: vault,
      krwVault: poolKrwVault(p.shareMint),
      userShare,
      userKrw: ata(krw, p.user),
      tokenProgram: TOKEN_PROGRAM_ID,
      token2022Program: TOKEN_2022_PROGRAM_ID,
    })
    .remainingAccounts(p.krwToShare ? hookAccounts(p.shareMint, vault, userShare) : hookAccounts(p.shareMint, userShare, vault))
    .instruction();
}

// ─── 읽기 ────────────────────────────────────────────────────

const PHASE_BY_NAME: Record<string, PhaseNum> = { priority: 0, general: 1, settling: 2, cancelled: 3, listed: 4 };
const phaseOf = (p: unknown): PhaseNum => PHASE_BY_NAME[Object.keys(p as object)[0]] ?? 0;
const num = (v: unknown) => (BN.isBN(v) ? (v as BN).toNumber() : Number(v));

export async function fetchIto(mint: PublicKey): Promise<ItoAccount | null> {
  const a = await progs().ito.account.ito.fetchNullable(itoPda(mint), "confirmed");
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
    closeAt: num(a.closeAt),
    shop: (a.shop as PublicKey).toBase58(),
    lpProvider: (a.lpProvider as PublicKey).toBase58(),
  };
}

/** owners마다 [우선 청약, 일반 청약] */
export async function fetchSubs(mint: PublicKey, owners: PublicKey[]): Promise<(SubAccount | null)[][]> {
  const addrs = owners.flatMap((o) => [subPda(mint, o, PHASE.priority), subPda(mint, o, PHASE.general)]);
  const accts = await progs().ito.account.subscription.fetchMultiple(addrs, "confirmed");
  return owners.map((_, i) =>
    [accts[i * 2], accts[i * 2 + 1]].map((a) =>
      a ? { phase: phaseOf(a.phase), requested: num(a.requested), allocated: num(a.allocated), settled: !!a.settled } : null,
    ),
  );
}

export async function fetchReserves(mints: PublicKey[]): Promise<({ share: number; krw: number } | null)[]> {
  if (mints.length) await krwMint();
  const addrs = mints.flatMap((m) => [poolShareVault(m), poolKrwVault(m)]);
  const infos = await connection().getMultipleAccountsInfo(addrs, "confirmed");
  return mints.map((_, i) => {
    const s = infos[i * 2];
    const k = infos[i * 2 + 1];
    if (!s || !k) return null;
    return { share: Number(s.data.readBigUInt64LE(64)), krw: Number(k.data.readBigUInt64LE(64)) };
  });
}

/** 지갑들이 투자자(KYC)로 등록됐는지 */
export async function fetchInvestors(wallets: PublicKey[]): Promise<boolean[]> {
  const accts = await progs().registry.account.investor.fetchMultiple(wallets.map(investorPda), "confirmed");
  return accts.map((a) => !!a?.active);
}

/** 토큰 계좌들의 명부(없으면 null). 받을 배당까지 계산한다 */
export async function fetchHoldings(mint: PublicKey, tokenAccounts: PublicKey[]): Promise<(HoldingAccount | null)[]> {
  const [sec, accts] = await Promise.all([
    progs().registry.account.security.fetchNullable(securityPda(mint), "confirmed"),
    progs().registry.account.holding.fetchMultiple(tokenAccounts.map(holdingPda), "confirmed"),
  ]);
  const acc = BigInt(sec ? num(sec.accPerToken) : 0);
  return accts.map((a, i) => {
    if (!a) return null;
    const balance = num(a.balance);
    const owed = num(a.owed);
    const debt = BigInt((a.debt as BN).toString());
    const claimable = owed + Number(BigInt(balance) * acc - debt);
    return {
      address: holdingPda(tokenAccounts[i]),
      tokenAccount: tokenAccounts[i],
      owner: a.owner as PublicKey,
      beneficiary: a.beneficiary as PublicKey,
      balance,
      owed,
      claimed: num(a.claimed),
      frozen: !!a.frozen,
      claimable,
    };
  });
}

/** 관리 명령에 같이 서명할 준법감시 키(호출하는 쪽이 IxUnit.signers에 넣는다) */
export type Compliance = Keypair;

/** 명부에 선언된 배당 회차 수(증권이 없으면 0) */
export async function fetchSecurityRounds(mint: PublicKey): Promise<number> {
  const s = await progs().registry.account.security.fetchNullable(securityPda(mint), "confirmed");
  return s ? Number(s.rounds) : 0;
}
