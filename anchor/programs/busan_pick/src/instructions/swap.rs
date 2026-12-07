use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::{
    constants::{POOL_KRW_SEED, POOL_SEED, POOL_SHARE_SEED},
    error::BusanPickError,
    events::Swapped,
    math::{amount_in_exact_out, amount_out_exact_in, k_not_decreased},
    state::Pool,
};

#[derive(Accounts)]
pub struct Swap<'info> {
    /// Trader. The transaction fee payer (the server) is set on the transaction, not here.
    pub user: Signer<'info>,
    /// CHECK: only used to derive the pool PDA (`pool.share_mint` equals it by construction).
    pub share_mint: UncheckedAccount<'info>,
    #[account(seeds = [POOL_SEED, share_mint.key().as_ref()], bump = pool.bump)]
    pub pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        seeds = [POOL_SHARE_SEED, pool.key().as_ref()],
        bump = pool.share_vault_bump,
    )]
    pub share_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [POOL_KRW_SEED, pool.key().as_ref()],
        bump = pool.krw_vault_bump,
    )]
    pub krw_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = user_share.owner == user.key() @ BusanPickError::InvalidOwner,
        constraint = user_share.mint == pool.share_mint @ BusanPickError::InvalidMint,
    )]
    pub user_share: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = user_krw.owner == user.key() @ BusanPickError::InvalidOwner,
        constraint = user_krw.mint == pool.krw_mint @ BusanPickError::InvalidMint,
    )]
    pub user_krw: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

/// Uniswap V2 style swap with a fixed 0.3% fee that stays in the reserves.
/// - `krw_to_share`: true = buy share tokens with KRW, false = sell share tokens for KRW.
/// - `exact_out == false`: `amount` is the exact input, `limit` the minimum output.
/// - `exact_out == true`: `amount` is the exact output, `limit` the maximum input.
pub fn handle_swap(
    ctx: Context<Swap>,
    krw_to_share: bool,
    exact_out: bool,
    amount: u64,
    limit: u64,
) -> Result<()> {
    require!(amount > 0, BusanPickError::ZeroAmount);
    let reserve_share = ctx.accounts.share_vault.amount;
    let reserve_krw = ctx.accounts.krw_vault.amount;
    let (reserve_in, reserve_out) = if krw_to_share {
        (reserve_krw, reserve_share)
    } else {
        (reserve_share, reserve_krw)
    };
    require!(
        reserve_in > 0 && reserve_out > 0,
        BusanPickError::InsufficientLiquidity
    );

    let (amount_in, amount_out) = if exact_out {
        require!(amount < reserve_out, BusanPickError::InsufficientLiquidity);
        let amount_in = amount_in_exact_out(amount, reserve_in, reserve_out)?;
        require!(amount_in <= limit, BusanPickError::SlippageExceeded);
        (amount_in, amount)
    } else {
        let amount_out = amount_out_exact_in(amount, reserve_in, reserve_out)?;
        require!(amount_out >= limit, BusanPickError::SlippageExceeded);
        require!(amount_out > 0, BusanPickError::ZeroOutput);
        (amount, amount_out)
    };
    require!(
        k_not_decreased(reserve_in, reserve_out, amount_in, amount_out)?,
        BusanPickError::InvariantViolated
    );

    let accounts = &ctx.accounts;
    let (user_from, vault_in, vault_out, user_to) = if krw_to_share {
        (
            accounts.user_krw.to_account_info(),
            accounts.krw_vault.to_account_info(),
            accounts.share_vault.to_account_info(),
            accounts.user_share.to_account_info(),
        )
    } else {
        (
            accounts.user_share.to_account_info(),
            accounts.share_vault.to_account_info(),
            accounts.krw_vault.to_account_info(),
            accounts.user_krw.to_account_info(),
        )
    };
    let token_program = accounts.token_program.key();

    token::transfer(
        CpiContext::new(
            token_program,
            Transfer {
                from: user_from,
                to: vault_in,
                authority: accounts.user.to_account_info(),
            },
        ),
        amount_in,
    )?;

    let share_mint_key = accounts.pool.share_mint;
    let pool_seeds: &[&[u8]] = &[POOL_SEED, share_mint_key.as_ref(), &[accounts.pool.bump]];
    token::transfer(
        CpiContext::new_with_signer(
            token_program,
            Transfer {
                from: vault_out,
                to: user_to,
                authority: accounts.pool.to_account_info(),
            },
            &[pool_seeds],
        ),
        amount_out,
    )?;

    // The transfers above already succeeded, so these cannot overflow; stay checked anyway.
    let (new_share, new_krw) = if krw_to_share {
        (
            reserve_share.checked_sub(amount_out),
            reserve_krw.checked_add(amount_in),
        )
    } else {
        (
            reserve_share.checked_add(amount_in),
            reserve_krw.checked_sub(amount_out),
        )
    };
    let new_share = new_share.ok_or(BusanPickError::MathOverflow)?;
    let new_krw = new_krw.ok_or(BusanPickError::MathOverflow)?;
    msg!(
        "swap: {} in={} out={} reserves share={} krw={}",
        if krw_to_share { "buy" } else { "sell" },
        amount_in,
        amount_out,
        new_share,
        new_krw
    );
    emit!(Swapped {
        pool: accounts.pool.key(),
        user: accounts.user.key(),
        krw_to_share,
        amount_in,
        amount_out,
        reserve_share: new_share,
        reserve_krw: new_krw,
    });
    Ok(())
}
