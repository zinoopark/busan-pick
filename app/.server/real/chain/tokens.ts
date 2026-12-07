// SPL 토큰: 민트 만들기(+ Metaplex 이름), ATA, 민트, 전송, 잔액.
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
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  getMinimumBalanceForRentExemptMint,
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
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

/** owner의 여러 토큰 잔액(원시 단위). 계정이 없으면 0. */
export async function balances(owner: PublicKey, mints: PublicKey[]): Promise<bigint[]> {
  const addrs = mints.map((m) => ata(m, owner, true));
  const infos = await withRpc((c) => c.getMultipleAccountsInfo(addrs, "confirmed"));
  return infos.map((info) => (info && info.data.length >= 72 ? info.data.readBigUInt64LE(64) : 0n));
}

export async function mintSupply(mint: PublicKey): Promise<bigint> {
  const info = await withRpc((c) => c.getAccountInfo(mint, "confirmed"));
  if (!info) return 0n;
  return info.data.readBigUInt64LE(36);
}

export { connection };
