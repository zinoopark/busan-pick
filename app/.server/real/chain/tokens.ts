// 토큰: KRW·USDC는 SPL Token(+ Metaplex 이름), 가게 토큰은 Token-2022(transfer hook = 명부, 이름은 민트 안의 메타데이터).
// ATA, 민트, 전송, 잔액.
import {
  createCreateMetadataAccountV3Instruction,
  PROGRAM_ID as METADATA_PROGRAM_ID,
} from "@metaplex-foundation/mpl-token-metadata";
import {
  AuthorityType,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMintInstruction,
  createInitializeTransferHookInstruction,
  createTransferCheckedInstruction,
  ExtensionType,
  getAssociatedTokenAddressSync,
  getMinimumBalanceForRentExemptMint,
  getMintLen,
  LENGTH_SIZE,
  MINT_SIZE,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TYPE_SIZE,
} from "@solana/spl-token";
import { createInitializeInstruction as createInitializeMetadataInstruction, pack as packMetadata } from "@solana/spl-token-metadata";
import {
  Keypair,
  PublicKey,
  SystemProgram,
  type TransactionInstruction,
} from "@solana/web3.js";

import { opsKeypair } from "./keys";
import { connection, withRpc } from "./connection";

export function ata(mint: PublicKey, owner: PublicKey, allowOwnerOffCurve = false) {
  return getAssociatedTokenAddressSync(mint, owner, allowOwnerOffCurve);
}

/** 가게 토큰(Token-2022) 계좌 = ATA(주인이 PDA여도 된다) */
export function shareAta(mint: PublicKey, owner: PublicKey) {
  return getAssociatedTokenAddressSync(mint, owner, true, TOKEN_2022_PROGRAM_ID);
}

export function metadataPda(mint: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("metadata"), METADATA_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    METADATA_PROGRAM_ID,
  )[0];
}

/**
 * 새 민트 + Metaplex 이름(탐색기 거래 페이지에 심볼이 뜬다).
 * handOverTo를 주면 같은 거래에서 민트 권한을 그 주소(예: ITO PDA)로 넘긴다.
 */
export async function createMintIxs(opts: {
  name: string;
  symbol: string;
  decimals: number;
  uri?: string;
  handOverTo?: PublicKey;
  mint?: Keypair; // 미리 만든 키(민트 주소로 PDA를 먼저 계산해야 할 때)
}): Promise<{ mint: Keypair; ixs: TransactionInstruction[] }> {
  const ops = opsKeypair();
  const mint = opts.mint ?? Keypair.generate();
  const lamports = await withRpc((c) => getMinimumBalanceForRentExemptMint(c));
  const ixs: TransactionInstruction[] = [
    SystemProgram.createAccount({
      fromPubkey: ops.publicKey,
      newAccountPubkey: mint.publicKey,
      space: MINT_SIZE,
      lamports,
      programId: TOKEN_PROGRAM_ID,
    }),
    createInitializeMint2Instruction(mint.publicKey, opts.decimals, ops.publicKey, null),
    createCreateMetadataAccountV3Instruction(
      {
        metadata: metadataPda(mint.publicKey),
        mint: mint.publicKey,
        mintAuthority: ops.publicKey,
        payer: ops.publicKey,
        updateAuthority: ops.publicKey,
      },
      {
        createMetadataAccountArgsV3: {
          data: {
            name: opts.name,
            symbol: opts.symbol,
            uri: opts.uri ?? "",
            sellerFeeBasisPoints: 0,
            creators: null,
            collection: null,
            uses: null,
          },
          isMutable: true,
          collectionDetails: null,
        },
      },
    ),
  ];
  if (opts.handOverTo) {
    ixs.push(
      createSetAuthorityInstruction(
        mint.publicKey,
        ops.publicKey,
        AuthorityType.MintTokens,
        opts.handOverTo,
      ),
    );
  }
  return { mint, ixs };
}

/**
 * 가게 토큰 민트(Token-2022): transfer hook = 명부 프로그램(바꿀 수 없게 권한 없음), 이름·심볼은 민트 안의 메타데이터.
 * 소수 0자리. handOverTo를 주면 같은 거래에서 민트 권한을 그 주소(ITO PDA)로 넘긴다.
 */
export async function createShareMintIxs(opts: {
  name: string;
  symbol: string;
  hookProgram: PublicKey;
  uri?: string;
  handOverTo?: PublicKey;
  mintAuthority?: PublicKey;
  mint?: Keypair;
}): Promise<{ mint: Keypair; ixs: TransactionInstruction[] }> {
  const ops = opsKeypair();
  const mint = opts.mint ?? Keypair.generate();
  const authority = opts.mintAuthority ?? ops.publicKey;
  const meta = { mint: mint.publicKey, name: opts.name, symbol: opts.symbol, uri: opts.uri ?? "", additionalMetadata: [] as [string, string][] };
  const mintLen = getMintLen([ExtensionType.TransferHook, ExtensionType.MetadataPointer]);
  const metaLen = TYPE_SIZE + LENGTH_SIZE + packMetadata({ ...meta, updateAuthority: ops.publicKey }).length;
  const lamports = await withRpc((c) => c.getMinimumBalanceForRentExemption(mintLen + metaLen));
  const ixs: TransactionInstruction[] = [
    SystemProgram.createAccount({
      fromPubkey: ops.publicKey,
      newAccountPubkey: mint.publicKey,
      space: mintLen,
      lamports,
      programId: TOKEN_2022_PROGRAM_ID,
    }),
    createInitializeTransferHookInstruction(mint.publicKey, PublicKey.default, opts.hookProgram, TOKEN_2022_PROGRAM_ID),
    createInitializeMetadataPointerInstruction(mint.publicKey, ops.publicKey, mint.publicKey, TOKEN_2022_PROGRAM_ID),
    createInitializeMintInstruction(mint.publicKey, 0, ops.publicKey, null, TOKEN_2022_PROGRAM_ID),
    createInitializeMetadataInstruction({
      programId: TOKEN_2022_PROGRAM_ID,
      metadata: mint.publicKey,
      updateAuthority: ops.publicKey,
      mint: mint.publicKey,
      mintAuthority: ops.publicKey,
      name: meta.name,
      symbol: meta.symbol,
      uri: meta.uri,
    }),
  ];
  const finalAuthority = opts.handOverTo ?? (authority.equals(ops.publicKey) ? null : authority);
  if (finalAuthority) {
    ixs.push(
      createSetAuthorityInstruction(mint.publicKey, ops.publicKey, AuthorityType.MintTokens, finalAuthority, [], TOKEN_2022_PROGRAM_ID),
    );
  }
  return { mint, ixs };
}

/** 가게 토큰 계좌(Token-2022 ATA) 만들기. 이미 있으면 그대로 */
export function ensureShareAtaIx(mint: PublicKey, owner: PublicKey) {
  const ops = opsKeypair();
  return createAssociatedTokenAccountIdempotentInstruction(ops.publicKey, shareAta(mint, owner), owner, mint, TOKEN_2022_PROGRAM_ID);
}

/** 가게 토큰 발행(민트 권한자가 서명). 명부 기록(record_mint)은 호출하는 쪽이 바로 뒤에 넣는다 */
export function shareMintToIx(mint: PublicKey, owner: PublicKey, authority: PublicKey, amount: bigint) {
  return createMintToInstruction(mint, shareAta(mint, owner), authority, amount, [], TOKEN_2022_PROGRAM_ID);
}

export function ensureAtaIx(mint: PublicKey, owner: PublicKey, allowOffCurve = false) {
  const ops = opsKeypair();
  return createAssociatedTokenAccountIdempotentInstruction(
    ops.publicKey,
    ata(mint, owner, allowOffCurve),
    owner,
    mint,
  );
}

/** ops가 민트 권한을 가진 토큰(KRW, USDC, 시드용)을 owner에게 찍어 준다. ATA도 만든다. */
export function mintToIxs(mint: PublicKey, owner: PublicKey, amount: bigint) {
  const ops = opsKeypair();
  return [
    ensureAtaIx(mint, owner),
    createMintToInstruction(mint, ata(mint, owner), ops.publicKey, amount),
  ];
}

export function transferIx(
  mint: PublicKey,
  decimals: number,
  from: PublicKey,
  to: PublicKey,
  amount: bigint,
) {
  return createTransferCheckedInstruction(
    ata(mint, from),
    mint,
    ata(mint, to),
    from,
    amount,
    decimals,
  );
}

/** owner의 여러 토큰 잔액(원시 단위). SPL Token과 Token-2022(가게 토큰) ATA를 함께 본다. 계정이 없으면 0. */
export async function balances(owner: PublicKey, mints: PublicKey[]): Promise<bigint[]> {
  const addrs = mints.flatMap((m) => [ata(m, owner, true), shareAta(m, owner)]);
  const infos = await withRpc((c) => c.getMultipleAccountsInfo(addrs, "confirmed"));
  const amount = (info: (typeof infos)[number]) => (info && info.data.length >= 72 ? info.data.readBigUInt64LE(64) : null);
  return mints.map((_, i) => amount(infos[i * 2]) ?? amount(infos[i * 2 + 1]) ?? 0n);
}

export async function mintSupply(mint: PublicKey): Promise<bigint> {
  const info = await withRpc((c) => c.getAccountInfo(mint, "confirmed"));
  if (!info) return 0n;
  return info.data.readBigUInt64LE(36);
}

export { connection };
