use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount, Transfer};

use crate::{
    constants::{CONFIG_SEED, ESCROW_SEED, ITO_SEED},
    error::BusanPickError,
    events::ItoListed,
    math::mul,
    state::{Config, Ito, Phase},
};

#[derive(Accounts)]
pub struct List<'info> {
    pub admin: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ BusanPickError::Unauthorized,
    )]
    pub config: Account<'info, Config>,
    #[account(mut, has_one = share_mint @ BusanPickError::InvalidMint)]
    pub ito: Box<Account<'info, Ito>>,
    #[account(mut)]
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        seeds = [ESCROW_SEED, ito.key().as_ref()],
        bump = ito.escrow_bump,
    )]
    pub escrow: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = lp_provider_share.owner == ito.lp_provider @ BusanPickError::InvalidOwner,
        constraint = lp_provider_share.mint == ito.share_mint @ BusanPickError::InvalidMint,
    )]
    pub lp_provider_share: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = lp_provider_krw.owner == ito.lp_provider @ BusanPickError::InvalidOwner,
        constraint = lp_provider_krw.mint == ito.krw_mint @ BusanPickError::InvalidMint,
    )]
    pub lp_provider_krw: Box<Account<'info, TokenAccount>>,
    /// May be the same account as `lp_provider_krw` (direct supply: shop == lp_provider).
    #[account(
        mut,
        dup,
        constraint = shop_krw.owner == ito.shop @ BusanPickError::InvalidOwner,
        constraint = shop_krw.mint == ito.krw_mint @ BusanPickError::InvalidMint,
    )]
    pub shop_krw: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

/// Issues the liquidity portion to the lp_provider, pays it the matching KRW
/// (`liquidity_qty * price`) and sends the rest of the escrow to the shop.
pub fn handle_list(ctx: Context<List>) -> Result<()> {
    let ito = &ctx.accounts.ito;
    require!(ito.phase == Phase::Settling, BusanPickError::InvalidPhase);
    require!(
        ito.settled_count == ito.sub_count,
        BusanPickError::NotAllSettled
    );

    let liquidity_qty = ito.liquidity_qty;
    let liquidity_krw = mul(liquidity_qty, ito.price_krw)?;
    let escrow_amount = ctx.accounts.escrow.amount;
    let shop_krw = escrow_amount
        .checked_sub(liquidity_krw)
        .ok_or(BusanPickError::InsufficientEscrow)?;

    let share_mint_key = ito.share_mint;
    let ito_seeds: &[&[u8]] = &[ITO_SEED, share_mint_key.as_ref(), &[ito.bump]];
    let signer = &[ito_seeds];
    let token_program = ctx.accounts.token_program.key();
    let ito_info = ctx.accounts.ito.to_account_info();

    if liquidity_qty > 0 {
        token::mint_to(
            CpiContext::new_with_signer(
                token_program,
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.lp_provider_share.to_account_info(),
                    authority: ito_info.clone(),
                },
                signer,
            ),
            liquidity_qty,
        )?;
    }
    if liquidity_krw > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                token_program,
                Transfer {
                    from: ctx.accounts.escrow.to_account_info(),
                    to: ctx.accounts.lp_provider_krw.to_account_info(),
                    authority: ito_info.clone(),
                },
                signer,
            ),
            liquidity_krw,
        )?;
    }
    if shop_krw > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                token_program,
                Transfer {
                    from: ctx.accounts.escrow.to_account_info(),
                    to: ctx.accounts.shop_krw.to_account_info(),
                    authority: ito_info,
                },
                signer,
            ),
            shop_krw,
        )?;
    }

    let ito_key = ctx.accounts.ito.key();
    let ito = &mut ctx.accounts.ito;
    ito.phase = Phase::Listed;

    msg!(
        "listed: allocated={} liquidity={} liquidity_krw={} shop_krw={}",
        ito.allocated_total,
        liquidity_qty,
        liquidity_krw,
        shop_krw
    );
    emit!(ItoListed {
        ito: ito_key,
        allocated_total: ito.allocated_total,
        liquidity_qty,
        liquidity_krw,
        shop_krw,
    });
    Ok(())
}
