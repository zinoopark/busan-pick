use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::{
    constants::{CONFIG_SEED, DIVIDEND_SEED, DIVIDEND_VAULT_SEED},
    error::BusanPickError,
    events::DividendDeclared,
    math::mul,
    state::{Config, Dividend},
};

#[derive(Accounts)]
#[instruction(round: u16, per_token: u64)]
pub struct DeclareDividend<'info> {
    /// Pays rent and fees (the server).
    #[account(mut)]
    pub fee_payer: Signer<'info>,
    /// Pays the dividend in KRW.
    pub shop: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = krw_mint @ BusanPickError::InvalidMint,
    )]
    pub config: Account<'info, Config>,
    pub krw_mint: Box<Account<'info, Mint>>,
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(
        init,
        payer = fee_payer,
        space = 8 + Dividend::INIT_SPACE,
        seeds = [DIVIDEND_SEED, share_mint.key().as_ref(), &round.to_le_bytes()],
        bump
    )]
    pub dividend: Box<Account<'info, Dividend>>,
    #[account(
        init,
        payer = fee_payer,
        seeds = [DIVIDEND_VAULT_SEED, dividend.key().as_ref()],
        bump,
        token::mint = krw_mint,
        token::authority = dividend,
    )]
    pub dividend_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = shop_krw.owner == shop.key() @ BusanPickError::InvalidOwner,
        constraint = shop_krw.mint == krw_mint.key() @ BusanPickError::InvalidMint,
    )]
    pub shop_krw: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// Funds a dividend round with `per_token * share_mint.supply` KRW from the shop.
pub fn handle_declare_dividend(
    ctx: Context<DeclareDividend>,
    round: u16,
    per_token: u64,
) -> Result<()> {
    require!(per_token > 0, BusanPickError::ZeroAmount);
    let supply = ctx.accounts.share_mint.supply;
    require!(supply > 0, BusanPickError::ZeroSupply);
    let funded = mul(per_token, supply)?;

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.shop_krw.to_account_info(),
                to: ctx.accounts.dividend_vault.to_account_info(),
                authority: ctx.accounts.shop.to_account_info(),
            },
        ),
        funded,
    )?;

    let dividend_key = ctx.accounts.dividend.key();
    let dividend = &mut ctx.accounts.dividend;
    dividend.share_mint = ctx.accounts.share_mint.key();
    dividend.round = round;
    dividend.per_token = per_token;
    dividend.funded = funded;
    dividend.paid = 0;
    dividend.bump = ctx.bumps.dividend;
    dividend.vault_bump = ctx.bumps.dividend_vault;

    msg!(
        "dividend declared: round={} per_token={} supply={} funded={}",
        round,
        per_token,
        supply,
        funded
    );
    emit!(DividendDeclared {
        dividend: dividend_key,
        share_mint: dividend.share_mint,
        round,
        per_token,
        funded,
    });
    Ok(())
}
