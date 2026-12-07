//! 부산픽 (Busan Pick) on-chain program: ITO escrow with priority/general subscription and
//! pro-rata allocation, STO issuance (the ITO PDA is the share mint authority), a Uniswap V2
//! style constant-product AMM (0.3% fee kept in the reserves) and per-token dividends.
//!
//! All token amounts are integers: the KRW mint and the share mints have 0 decimals.

pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod math;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use error::*;
pub use events::*;
pub use instructions::*;
pub use state::*;

declare_id!("G7nRYF6PRog5pxZkNc8PtoKCMN9aWmFC1n3uPqqfSMNg");

#[program]
pub mod busan_pick {
    use super::*;

    /// Creates the global config. Signer = admin (also payer).
    pub fn initialize(ctx: Context<Initialize>, krw_mint: Pubkey) -> Result<()> {
        crate::instructions::initialize::handle_initialize(ctx, krw_mint)
    }

    /// Admin: replaces the admin and/or KRW mint (escape hatch, not in the original spec).
    pub fn update_config(
        ctx: Context<UpdateConfig>,
        new_admin: Pubkey,
        krw_mint: Pubkey,
    ) -> Result<()> {
        crate::instructions::update_config::handle_update_config(ctx, new_admin, krw_mint)
    }

    /// Admin: opens an ITO (phase Priority). The share mint authority must already be the ITO PDA.
    pub fn create_ito(ctx: Context<CreateIto>, params: CreateItoParams) -> Result<()> {
        crate::instructions::create_ito::handle_create_ito(ctx, params)
    }

    /// Admin: marks a wallet as eligible for the priority subscription.
    pub fn grant_priority(ctx: Context<GrantPriority>) -> Result<()> {
        crate::instructions::grant_priority::handle_grant_priority(ctx)
    }

    /// Subscriber (+ separate fee payer): deposits `qty * price_krw` KRW into the escrow.
    pub fn subscribe(ctx: Context<Subscribe>, qty: u64) -> Result<()> {
        crate::instructions::subscribe::handle_subscribe(ctx, qty)
    }

    /// Admin: Priority -> General -> Settling | Cancelled.
    pub fn advance(ctx: Context<Advance>) -> Result<()> {
        crate::instructions::advance::handle_advance(ctx)
    }

    /// Crank for one subscription: mint the allocation and refund the rest (or everything when cancelled).
    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        crate::instructions::settle::handle_settle(ctx)
    }

    /// Admin: after every subscription is settled, issue the liquidity portion and pay out the escrow.
    pub fn list(ctx: Context<List>) -> Result<()> {
        crate::instructions::list::handle_list(ctx)
    }

    /// lp_provider (+ fee payer): creates the share/KRW pool with the given reserves.
    pub fn create_pool(ctx: Context<CreatePool>, share_amount: u64, krw_amount: u64) -> Result<()> {
        crate::instructions::create_pool::handle_create_pool(ctx, share_amount, krw_amount)
    }

    /// User: constant-product swap, exact in or exact out, with a slippage limit.
    pub fn swap(
        ctx: Context<Swap>,
        krw_to_share: bool,
        exact_out: bool,
        amount: u64,
        limit: u64,
    ) -> Result<()> {
        crate::instructions::swap::handle_swap(ctx, krw_to_share, exact_out, amount, limit)
    }

    /// Shop (+ fee payer): funds a dividend round with `per_token * supply` KRW.
    pub fn declare_dividend(
        ctx: Context<DeclareDividend>,
        round: u16,
        per_token: u64,
    ) -> Result<()> {
        crate::instructions::declare_dividend::handle_declare_dividend(ctx, round, per_token)
    }

    /// Crank for one holder account: pays `amount * per_token` KRW once.
    pub fn pay_dividend(ctx: Context<PayDividend>) -> Result<()> {
        crate::instructions::pay_dividend::handle_pay_dividend(ctx)
    }
}
