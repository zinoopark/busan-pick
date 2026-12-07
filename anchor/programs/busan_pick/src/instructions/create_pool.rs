use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::{
    constants::{CONFIG_SEED, POOL_KRW_SEED, POOL_SEED, POOL_SHARE_SEED},
    error::BusanPickError,
    events::PoolCreated,
    state::{Config, Pool},
};

/// Creates the share/KRW pool and seeds it from the lp_provider's token accounts.
/// Used right after `list` and for pre-seeded shops.
#[derive(Accounts)]
pub struct CreatePool<'info> {
    /// Pays rent and fees (the server).
    #[account(mut)]
    pub fee_payer: Signer<'info>,
    pub lp_provider: Signer<'info>,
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
        space = 8 + Pool::INIT_SPACE,
        seeds = [POOL_SEED, share_mint.key().as_ref()],
        bump
    )]
    pub pool: Box<Account<'info, Pool>>,
    #[account(
        init,
        payer = fee_payer,
        seeds = [POOL_SHARE_SEED, pool.key().as_ref()],
        bump,
        token::mint = share_mint,
        token::authority = pool,
    )]
    pub share_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = fee_payer,
        seeds = [POOL_KRW_SEED, pool.key().as_ref()],
        bump,
        token::mint = krw_mint,
        token::authority = pool,
    )]
    pub krw_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = lp_share.owner == lp_provider.key() @ BusanPickError::InvalidOwner,
        constraint = lp_share.mint == share_mint.key() @ BusanPickError::InvalidMint,
    )]
    pub lp_share: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = lp_krw.owner == lp_provider.key() @ BusanPickError::InvalidOwner,
        constraint = lp_krw.mint == krw_mint.key() @ BusanPickError::InvalidMint,
    )]
    pub lp_krw: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_pool(
    ctx: Context<CreatePool>,
    share_amount: u64,
    krw_amount: u64,
) -> Result<()> {
    require!(
        share_amount > 0 && krw_amount > 0,
        BusanPickError::ZeroAmount
    );
    require_keys_neq!(
        ctx.accounts.share_mint.key(),
        ctx.accounts.krw_mint.key(),
        BusanPickError::SameMint
    );

    let token_program = ctx.accounts.token_program.key();
    token::transfer(
        CpiContext::new(
            token_program,
            Transfer {
                from: ctx.accounts.lp_share.to_account_info(),
                to: ctx.accounts.share_vault.to_account_info(),
                authority: ctx.accounts.lp_provider.to_account_info(),
            },
        ),
        share_amount,
    )?;
    token::transfer(
        CpiContext::new(
            token_program,
            Transfer {
                from: ctx.accounts.lp_krw.to_account_info(),
                to: ctx.accounts.krw_vault.to_account_info(),
                authority: ctx.accounts.lp_provider.to_account_info(),
            },
        ),
        krw_amount,
    )?;

    let pool_key = ctx.accounts.pool.key();
    let pool = &mut ctx.accounts.pool;
    pool.share_mint = ctx.accounts.share_mint.key();
    pool.krw_mint = ctx.accounts.krw_mint.key();
    pool.share_vault = ctx.accounts.share_vault.key();
    pool.krw_vault = ctx.accounts.krw_vault.key();
    pool.lp_provider = ctx.accounts.lp_provider.key();
    pool.bump = ctx.bumps.pool;
    pool.share_vault_bump = ctx.bumps.share_vault;
    pool.krw_vault_bump = ctx.bumps.krw_vault;

    msg!(
        "pool created: share={} krw={} (price {} KRW)",
        share_amount,
        krw_amount,
        krw_amount / share_amount
    );
    emit!(PoolCreated {
        pool: pool_key,
        share_mint: pool.share_mint,
        lp_provider: pool.lp_provider,
        share_amount,
        krw_amount,
    });
    Ok(())
}
