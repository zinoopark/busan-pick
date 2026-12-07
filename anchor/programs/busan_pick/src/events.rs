use anchor_lang::prelude::*;

use crate::state::Phase;

#[event]
pub struct ItoCreated {
    pub ito: Pubkey,
    pub share_mint: Pubkey,
    pub shop: Pubkey,
    pub lp_provider: Pubkey,
    pub price_krw: u64,
    pub offer_qty: u64,
    pub priority_qty: u64,
    pub liquidity_qty: u64,
}

#[event]
pub struct Subscribed {
    pub ito: Pubkey,
    pub subscriber: Pubkey,
    pub phase: Phase,
    pub qty: u64,
    pub amount_krw: u64,
}

#[event]
pub struct PhaseAdvanced {
    pub ito: Pubkey,
    pub phase: Phase,
    pub general_cap: u64,
    pub raised_qty: u64,
}

#[event]
pub struct Settled {
    pub ito: Pubkey,
    pub subscriber: Pubkey,
    pub phase: Phase,
    pub requested: u64,
    pub allocated: u64,
    pub refund_krw: u64,
}

#[event]
pub struct ItoListed {
    pub ito: Pubkey,
    pub allocated_total: u64,
    pub liquidity_qty: u64,
    pub liquidity_krw: u64,
    pub shop_krw: u64,
}

#[event]
pub struct PoolCreated {
    pub pool: Pubkey,
    pub share_mint: Pubkey,
    pub lp_provider: Pubkey,
    pub share_amount: u64,
    pub krw_amount: u64,
}

#[event]
pub struct Swapped {
    pub pool: Pubkey,
    pub user: Pubkey,
    pub krw_to_share: bool,
    pub amount_in: u64,
    pub amount_out: u64,
    /// Reserves after the swap (price = reserve_krw / reserve_share).
    pub reserve_share: u64,
    pub reserve_krw: u64,
}

#[event]
pub struct DividendDeclared {
    pub dividend: Pubkey,
    pub share_mint: Pubkey,
    pub round: u16,
    pub per_token: u64,
    pub funded: u64,
}

#[event]
pub struct DividendPaid {
    pub dividend: Pubkey,
    pub holder_account: Pubkey,
    pub recipient: Pubkey,
    pub amount: u64,
}
