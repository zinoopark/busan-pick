use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::{
    constants::{DIVIDEND_SEED, DIVIDEND_VAULT_SEED, POOL_SEED, RECEIPT_SEED},
    error::BusanPickError,
    events::DividendPaid,
    math::mul,
    state::{Dividend, Pool, Receipt},
};

/// Permissionless crank paying ONE holder account; clients batch several per transaction.
#[derive(Accounts)]
pub struct PayDividend<'info> {
    /// Pays the receipt rent and fees (the server).
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut)]
    pub dividend: Box<Account<'info, Dividend>>,
    #[account(
        mut,
        seeds = [DIVIDEND_VAULT_SEED, dividend.key().as_ref()],
        bump = dividend.vault_bump,
    )]
    pub dividend_vault: Box<Account<'info, TokenAccount>>,
    /// Any holder's share token account (including the pool's share vault).
    #[account(
        constraint = holder_share.mint == dividend.share_mint @ BusanPickError::InvalidMint,
    )]
    pub holder_share: Box<Account<'info, TokenAccount>>,
    /// Must be owned by `holder_share.owner`, or by `pool.lp_provider` when
    /// `holder_share` is the pool's share vault.
    #[account(
        mut,
        constraint = recipient_krw.mint == dividend_vault.mint @ BusanPickError::InvalidMint,
    )]
    pub recipient_krw: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = payer,
        space = 8 + Receipt::INIT_SPACE,
        seeds = [RECEIPT_SEED, dividend.key().as_ref(), holder_share.key().as_ref()],
        bump
    )]
    pub receipt: Box<Account<'info, Receipt>>,
    /// Required when `holder_share` is the pool's share vault.
    pub pool: Option<Box<Account<'info, Pool>>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_pay_dividend(ctx: Context<PayDividend>) -> Result<()> {
    let dividend = &ctx.accounts.dividend;
    let holder = &ctx.accounts.holder_share;
    let amount = mul(holder.amount, dividend.per_token)?;
    require!(amount > 0, BusanPickError::NothingToPay);

    // PRD 7.7: the pool's share of the dividend goes to whoever supplied the pool.
    let (pool_pda, _) =
        Pubkey::find_program_address(&[POOL_SEED, dividend.share_mint.as_ref()], ctx.program_id);
    let entitled = if holder.owner == pool_pda {
        let pool = ctx
            .accounts
            .pool
            .as_ref()
            .ok_or(BusanPickError::InvalidPool)?;
        require_keys_eq!(pool.key(), pool_pda, BusanPickError::InvalidPool);
        require_keys_eq!(holder.key(), pool.share_vault, BusanPickError::InvalidPool);
        pool.lp_provider
    } else {
        holder.owner
    };
    require_keys_eq!(
        ctx.accounts.recipient_krw.owner,
        entitled,
        BusanPickError::InvalidRecipient
    );

    let paid = dividend
        .paid
        .checked_add(amount)
        .ok_or(BusanPickError::MathOverflow)?;
    require!(paid <= dividend.funded, BusanPickError::DividendOverpaid);

    let share_mint_key = dividend.share_mint;
    let round_bytes = dividend.round.to_le_bytes();
    let dividend_seeds: &[&[u8]] = &[
        DIVIDEND_SEED,
        share_mint_key.as_ref(),
        &round_bytes,
        &[dividend.bump],
    ];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.dividend_vault.to_account_info(),
                to: ctx.accounts.recipient_krw.to_account_info(),
                authority: ctx.accounts.dividend.to_account_info(),
            },
            &[dividend_seeds],
        ),
        amount,
    )?;

    let dividend_key = ctx.accounts.dividend.key();
    let holder_key = ctx.accounts.holder_share.key();
    let recipient_key = ctx.accounts.recipient_krw.key();
    ctx.accounts.dividend.paid = paid;

    let receipt = &mut ctx.accounts.receipt;
    receipt.dividend = dividend_key;
    receipt.holder = holder_key;
    receipt.recipient = recipient_key;
    receipt.amount = amount;
    receipt.bump = ctx.bumps.receipt;

    msg!("dividend paid: {} KRW", amount);
    emit!(DividendPaid {
        dividend: dividend_key,
        holder_account: holder_key,
        recipient: recipient_key,
        amount,
    });
    Ok(())
}
