use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount, Transfer};

use crate::{
    constants::{ESCROW_SEED, ITO_SEED},
    error::BusanPickError,
    events::Settled,
    math::{alloc, mul},
    state::{Ito, Phase, Subscription},
};

/// Permissionless crank for ONE subscription; clients batch several per transaction.
/// The subscriber's KRW and share token accounts must already exist.
#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut, has_one = share_mint @ BusanPickError::InvalidMint)]
    pub ito: Box<Account<'info, Ito>>,
    #[account(mut, has_one = ito @ BusanPickError::InvalidSubscription)]
    pub subscription: Box<Account<'info, Subscription>>,
    #[account(
        mut,
        constraint = subscriber_krw.owner == subscription.owner @ BusanPickError::InvalidOwner,
        constraint = subscriber_krw.mint == ito.krw_mint @ BusanPickError::InvalidMint,
    )]
    pub subscriber_krw: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = subscriber_share.owner == subscription.owner @ BusanPickError::InvalidOwner,
        constraint = subscriber_share.mint == ito.share_mint @ BusanPickError::InvalidMint,
    )]
    pub subscriber_share: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [ESCROW_SEED, ito.key().as_ref()],
        bump = ito.escrow_bump,
    )]
    pub escrow: Box<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub share_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_settle(ctx: Context<Settle>) -> Result<()> {
    let ito = &ctx.accounts.ito;
    let subscription = &ctx.accounts.subscription;
    require!(!subscription.settled, BusanPickError::AlreadySettled);

    let requested = subscription.requested;
    let allocated = match ito.phase {
        Phase::Settling => {
            let (total_requested, cap) = match subscription.phase {
                Phase::Priority => (ito.priority_requested, ito.priority_qty),
                Phase::General => (ito.general_requested, ito.general_cap),
                _ => return err!(BusanPickError::InvalidSubscription),
            };
            alloc(requested, total_requested, cap)?
        }
        // Raise below the minimum: refund everything, issue nothing.
        Phase::Cancelled => 0,
        _ => return err!(BusanPickError::InvalidPhase),
    };
    let refund_krw = mul(requested - allocated, ito.price_krw)?;

    let share_mint_key = ito.share_mint;
    let ito_seeds: &[&[u8]] = &[ITO_SEED, share_mint_key.as_ref(), &[ito.bump]];
    let signer = &[ito_seeds];
    let token_program = ctx.accounts.token_program.key();
    let ito_info = ctx.accounts.ito.to_account_info();

    if allocated > 0 {
        token::mint_to(
            CpiContext::new_with_signer(
                token_program,
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.subscriber_share.to_account_info(),
                    authority: ito_info.clone(),
                },
                signer,
            ),
            allocated,
        )?;
    }
    if refund_krw > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                token_program,
                Transfer {
                    from: ctx.accounts.escrow.to_account_info(),
                    to: ctx.accounts.subscriber_krw.to_account_info(),
                    authority: ito_info,
                },
                signer,
            ),
            refund_krw,
        )?;
    }

    let ito_key = ctx.accounts.ito.key();
    let ito = &mut ctx.accounts.ito;
    ito.allocated_total = ito
        .allocated_total
        .checked_add(allocated)
        .ok_or(BusanPickError::MathOverflow)?;
    ito.settled_count = ito
        .settled_count
        .checked_add(1)
        .ok_or(BusanPickError::MathOverflow)?;

    let subscription = &mut ctx.accounts.subscription;
    subscription.allocated = allocated;
    subscription.settled = true;

    msg!(
        "settle: requested={} allocated={} refund_krw={}",
        requested,
        allocated,
        refund_krw
    );
    emit!(Settled {
        ito: ito_key,
        subscriber: subscription.owner,
        phase: subscription.phase,
        requested,
        allocated,
        refund_krw,
    });
    Ok(())
}
