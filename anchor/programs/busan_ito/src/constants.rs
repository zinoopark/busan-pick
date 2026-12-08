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

/// Basis-point denominator for `min_raise_bps`.
#[constant]
pub const BPS_DENOMINATOR: u64 = 10_000;


/// 마감 시각(`close_at`)이 지나고 이만큼 더 지나도 기간이 열려 있으면 누구나 취소(전액 환불)할 수 있다.
#[constant]
pub const REFUND_GRACE_SECS: i64 = 7 * 24 * 60 * 60;

/// 관리자 수(2-of-3: DB증권 운영, 준법감시, 비상용)
pub const ADMIN_COUNT: usize = 3;
