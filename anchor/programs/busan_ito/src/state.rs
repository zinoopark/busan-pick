use anchor_lang::prelude::*;

use crate::{
    constants::{ADMIN_COUNT, BPS_DENOMINATOR},
    error::BusanPickError,
};

/// Global settings. PDA `["config"]`.
#[account]
#[derive(InitSpace)]
pub struct Config {
    /// 관리자 셋(DB증권 운영, 준법감시, 비상용). 관리 명령은 그중 `threshold`명이 함께 서명해야 한다.
    pub admins: [Pubkey; ADMIN_COUNT],
    pub threshold: u8,
    /// KRW won stablecoin mint (0 decimals).
    pub krw_mint: Pubkey,
    pub bump: u8,
}

/// ITO lifecycle. Borsh encodes it as one byte: Priority=0, General=1, Settling=2,
/// Cancelled=3, Listed=4 (the same byte is used in the subscription PDA seed).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum Phase {
    Priority,
    General,
    Settling,
    Cancelled,
    Listed,
}

/// One public offering (ITO) of a shop's share token. PDA `["ito", share_mint]`.
#[account]
#[derive(InitSpace)]
pub struct Ito {
    pub share_mint: Pubkey,
    pub krw_mint: Pubkey,
    /// Wallet that receives the proceeds (minus the liquidity portion).
    pub shop: Pubkey,
    /// Wallet that receives the liquidity portion and supplies the pool
    /// (DB securities for the lending method, the shop itself for the direct method).
    pub lp_provider: Pubkey,
    /// Offer price per share token in KRW.
    pub price_krw: u64,
    /// Quantity sold by subscription (priority + general).
    pub offer_qty: u64,
    /// Priority portion of `offer_qty` (e.g. 20%).
    pub priority_qty: u64,
    /// Share tokens minted to `lp_provider` at listing for the pool.
    pub liquidity_qty: u64,
    /// Minimum raise in basis points of `offer_qty` (8000 = 80%).
    pub min_raise_bps: u16,
    /// 청약 마감 예정 시각(unix). 이 시각 + 7일이 지나도 기간이 열려 있으면 누구나 취소할 수 있다.
    pub close_at: i64,
    pub phase: Phase,
    pub priority_requested: u64,
    pub general_requested: u64,
    /// Set when the priority period closes: `offer_qty - min(priority_requested, priority_qty)`.
    pub general_cap: u64,
    pub sub_count: u32,
    pub settled_count: u32,
    pub allocated_total: u64,
    pub bump: u8,
    pub escrow_bump: u8,
}

impl Ito {
    pub fn priority_filled(&self) -> u64 {
        self.priority_requested.min(self.priority_qty)
    }

    pub fn general_filled(&self) -> u64 {
        self.general_requested.min(self.general_cap)
    }

    /// Quantity that will be issued to subscribers if the offering succeeds.
    pub fn raised_qty(&self) -> Result<u64> {
        self.priority_filled()
            .checked_add(self.general_filled())
            .ok_or_else(|| error!(BusanPickError::MathOverflow))
    }

    /// `raised * 10_000 >= offer_qty * min_raise_bps`
    pub fn meets_min_raise(&self) -> Result<bool> {
        let raised = (self.raised_qty()? as u128)
            .checked_mul(BPS_DENOMINATOR as u128)
            .ok_or_else(|| error!(BusanPickError::MathOverflow))?;
        let required = (self.offer_qty as u128)
            .checked_mul(self.min_raise_bps as u128)
            .ok_or_else(|| error!(BusanPickError::MathOverflow))?;
        Ok(raised >= required)
    }
}

/// Priority subscription eligibility (tourists who liked the shop before the ITO was proposed).
/// PDA `["elig", ito, wallet]`.
#[account]
#[derive(InitSpace)]
pub struct Eligibility {
    pub ito: Pubkey,
    pub wallet: Pubkey,
    pub bump: u8,
}

/// One subscription. PDA `["sub", ito, subscriber, [phase as u8]]`.
#[account]
#[derive(InitSpace)]
pub struct Subscription {
    pub ito: Pubkey,
    pub owner: Pubkey,
    /// Period the subscription was made in (Priority or General).
    pub phase: Phase,
    /// Requested quantity (KRW deposited = requested * price_krw).
    pub requested: u64,
    /// Allocated quantity, set by `settle` (0 when cancelled).
    pub allocated: u64,
    pub settled: bool,
    pub bump: u8,
}

impl Config {
    /// 관리자 중 서명한 사람(중복 제외)이 threshold 이상인지
    pub fn require_quorum(&self, signers: &[AccountInfo]) -> Result<()> {
        let mut seen = [false; ADMIN_COUNT];
        let mut n: u8 = 0;
        for a in signers.iter().filter(|a| a.is_signer) {
            for (i, k) in self.admins.iter().enumerate() {
                if !seen[i] && a.key == k {
                    seen[i] = true;
                    n += 1;
                }
            }
        }
        require!(n >= self.threshold, BusanPickError::Unauthorized);
        Ok(())
    }
}
