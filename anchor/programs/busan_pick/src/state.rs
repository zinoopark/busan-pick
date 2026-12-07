use anchor_lang::prelude::*;

use crate::{constants::BPS_DENOMINATOR, error::BusanPickError};

/// Global settings. PDA `["config"]`.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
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

/// Constant-product pool (share token / KRW), single liquidity provider, no LP token.
/// PDA `["pool", share_mint]`.
#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub share_mint: Pubkey,
    pub krw_mint: Pubkey,
    /// `["pool_share", pool]`
    pub share_vault: Pubkey,
    /// `["pool_krw", pool]`
    pub krw_vault: Pubkey,
    /// Receives the pool's share of dividends (fees accrue in the reserves).
    pub lp_provider: Pubkey,
    pub bump: u8,
    pub share_vault_bump: u8,
    pub krw_vault_bump: u8,
}

/// One dividend round. PDA `["div", share_mint, round as u16 LE]`.
#[account]
#[derive(InitSpace)]
pub struct Dividend {
    pub share_mint: Pubkey,
    pub round: u16,
    /// KRW per share token.
    pub per_token: u64,
    /// `per_token * share_mint.supply` deposited into the vault.
    pub funded: u64,
    pub paid: u64,
    pub bump: u8,
    pub vault_bump: u8,
}

/// Payment receipt; its existence prevents paying the same holder account twice.
/// PDA `["paid", dividend, holder_share_account]`.
#[account]
#[derive(InitSpace)]
pub struct Receipt {
    pub dividend: Pubkey,
    /// Holder share token account that was paid for.
    pub holder: Pubkey,
    /// KRW token account that received the payment.
    pub recipient: Pubkey,
    pub amount: u64,
    pub bump: u8,
}
