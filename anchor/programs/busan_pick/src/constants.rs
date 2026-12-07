use anchor_lang::prelude::*;

/// `["config"]` — global settings (admin, KRW mint).
#[constant]
pub const CONFIG_SEED: &[u8] = b"config";

/// `["ito", share_mint]` — one public offering per shop share mint.
#[constant]
pub const ITO_SEED: &[u8] = b"ito";

/// `["escrow", ito]` — KRW token account holding subscription money (authority = ito PDA).
#[constant]
pub const ESCROW_SEED: &[u8] = b"escrow";

/// `["elig", ito, wallet]` — priority subscription eligibility.
#[constant]
pub const ELIGIBILITY_SEED: &[u8] = b"elig";

/// `["sub", ito, subscriber, [phase as u8]]` — one subscription per wallet per period.
#[constant]
pub const SUBSCRIPTION_SEED: &[u8] = b"sub";

/// `["pool", share_mint]` — constant-product pool (share token / KRW).
#[constant]
pub const POOL_SEED: &[u8] = b"pool";

/// `["pool_share", pool]` — pool share-token vault (authority = pool PDA).
#[constant]
pub const POOL_SHARE_SEED: &[u8] = b"pool_share";

/// `["pool_krw", pool]` — pool KRW vault (authority = pool PDA).
#[constant]
pub const POOL_KRW_SEED: &[u8] = b"pool_krw";

/// `["div", share_mint, round as u16 little-endian]` — one dividend round.
#[constant]
pub const DIVIDEND_SEED: &[u8] = b"div";

/// `["div_vault", dividend]` — KRW funded for a dividend round (authority = dividend PDA).
#[constant]
pub const DIVIDEND_VAULT_SEED: &[u8] = b"div_vault";

/// `["paid", dividend, holder_share_account]` — receipt preventing double payment.
#[constant]
pub const RECEIPT_SEED: &[u8] = b"paid";

/// Basis-point denominator for `min_raise_bps`.
#[constant]
pub const BPS_DENOMINATOR: u64 = 10_000;

/// Swap fee 0.3%: amount_in is multiplied by 997/1000 (Uniswap V2). The fee stays in the reserves.
#[constant]
pub const SWAP_FEE_NUMERATOR: u64 = 997;

#[constant]
pub const SWAP_FEE_DENOMINATOR: u64 = 1_000;
