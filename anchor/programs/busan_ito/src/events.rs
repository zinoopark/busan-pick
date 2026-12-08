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
pub struct ItoExpired {
    pub ito: Pubkey,
    pub close_at: i64,
}
