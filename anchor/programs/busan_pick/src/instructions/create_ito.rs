use anchor_lang::{prelude::*, solana_program::program_option::COption};
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::{BPS_DENOMINATOR, CONFIG_SEED, ESCROW_SEED, ITO_SEED},
    error::BusanPickError,
    events::ItoCreated,
    math::mul,
    state::{Config, Ito, Phase},
};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct CreateItoParams {
    /// Wallet that receives the proceeds.
    pub shop: Pubkey,
    /// Wallet that receives the liquidity portion and supplies the pool.
    pub lp_provider: Pubkey,
    pub price_krw: u64,
    pub offer_qty: u64,
    pub priority_qty: u64,
    pub liquidity_qty: u64,
    pub min_raise_bps: u16,
}

#[derive(Accounts)]
pub struct CreateIto<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ BusanPickError::Unauthorized,
        has_one = krw_mint @ BusanPickError::InvalidMint,
    )]
    pub config: Account<'info, Config>,
    pub krw_mint: Box<Account<'info, Mint>>,
    /// Created by the server (with Metaplex metadata) whose mint authority was then handed to
    /// the ito PDA, so only this program can issue the share token.
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(
        init,
        payer = admin,
        space = 8 + Ito::INIT_SPACE,
        seeds = [ITO_SEED, share_mint.key().as_ref()],
        bump
    )]
    pub ito: Box<Account<'info, Ito>>,
    #[account(
        init,
        payer = admin,
        seeds = [ESCROW_SEED, ito.key().as_ref()],
        bump,
        token::mint = krw_mint,
        token::authority = ito,
    )]
    pub escrow: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_ito(ctx: Context<CreateIto>, params: CreateItoParams) -> Result<()> {
    let ito_key = ctx.accounts.ito.key();
    let share_mint = &ctx.accounts.share_mint;
    require!(
        share_mint.mint_authority == COption::Some(ito_key)
            && share_mint.supply == 0
            && share_mint.decimals == 0,
        BusanPickError::InvalidShareMint
    );
    require_keys_neq!(
        share_mint.key(),
        ctx.accounts.krw_mint.key(),
        BusanPickError::SameMint
    );
    require!(
        params.price_krw > 0
            && params.offer_qty > 0
            && params.priority_qty <= params.offer_qty
            && params.min_raise_bps as u64 <= BPS_DENOMINATOR,
        BusanPickError::InvalidParams
    );
    // Make sure the KRW amounts used later cannot overflow.
    mul(params.offer_qty, params.price_krw)?;
    mul(params.liquidity_qty, params.price_krw)?;
    params
        .offer_qty
        .checked_add(params.liquidity_qty)
        .ok_or(BusanPickError::MathOverflow)?;

    let ito = &mut ctx.accounts.ito;
    ito.share_mint = share_mint.key();
    ito.krw_mint = ctx.accounts.krw_mint.key();
    ito.shop = params.shop;
    ito.lp_provider = params.lp_provider;
    ito.price_krw = params.price_krw;
    ito.offer_qty = params.offer_qty;
    ito.priority_qty = params.priority_qty;
    ito.liquidity_qty = params.liquidity_qty;
    ito.min_raise_bps = params.min_raise_bps;
    ito.phase = Phase::Priority;
    ito.priority_requested = 0;
    ito.general_requested = 0;
    ito.general_cap = 0;
    ito.sub_count = 0;
    ito.settled_count = 0;
    ito.allocated_total = 0;
    ito.bump = ctx.bumps.ito;
    ito.escrow_bump = ctx.bumps.escrow;

    msg!(
        "ITO created: price={} KRW, offer={}, priority={}, liquidity={}",
        params.price_krw,
        params.offer_qty,
        params.priority_qty,
        params.liquidity_qty
    );
    emit!(ItoCreated {
        ito: ito_key,
        share_mint: ito.share_mint,
        shop: ito.shop,
        lp_provider: ito.lp_provider,
        price_krw: ito.price_krw,
        offer_qty: ito.offer_qty,
        priority_qty: ito.priority_qty,
        liquidity_qty: ito.liquidity_qty,
    });
    Ok(())
}
