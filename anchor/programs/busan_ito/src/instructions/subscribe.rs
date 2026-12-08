use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};
use busan_registry::{Holding, Investor};

use crate::{
    constants::{ESCROW_SEED, SUBSCRIPTION_SEED},
    error::BusanPickError,
    events::Subscribed,
    math::mul,
    state::{Eligibility, Ito, Phase, Subscription},
};

#[derive(Accounts)]
pub struct Subscribe<'info> {
    /// Pays rent and fees (the server); subscribers hold no SOL.
    #[account(mut)]
    pub fee_payer: Signer<'info>,
    pub subscriber: Signer<'info>,
    #[account(mut)]
    pub ito: Box<Account<'info, Ito>>,
    /// Required in the priority period: PDA `["elig", ito, subscriber]`.
    pub eligibility: Option<Account<'info, Eligibility>>,
    /// PDA `["sub", ito, subscriber, [ito.phase as u8]]` (Priority=0, General=1).
    /// Not auto-resolvable from the IDL; derive it on the client.
    #[account(
        init,
        payer = fee_payer,
        space = 8 + Subscription::INIT_SPACE,
        seeds = [
            SUBSCRIPTION_SEED,
            ito.key().as_ref(),
            subscriber.key().as_ref(),
            &[ito.phase as u8],
        ],
        bump
    )]
    pub subscription: Box<Account<'info, Subscription>>,
    #[account(
        mut,
        constraint = subscriber_krw.owner == subscriber.key() @ BusanPickError::InvalidOwner,
        constraint = subscriber_krw.mint == ito.krw_mint @ BusanPickError::InvalidMint,
    )]
    pub subscriber_krw: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [ESCROW_SEED, ito.key().as_ref()],
        bump = ito.escrow_bump,
    )]
    pub escrow: Box<Account<'info, TokenAccount>>,
    /// 명부의 투자자(KYC): 활성이어야 한다
    #[account(
        constraint = investor.wallet == subscriber.key() && investor.active @ BusanPickError::NotKyc,
    )]
    pub investor: Box<Account<'info, Investor>>,
    /// 명부의 보유 계좌: 이 가게 토큰을 받을 계좌가 열려 있고 동결되지 않아야 한다(배정 때 여기로 발행)
    #[account(
        constraint = holding.owner == subscriber.key()
            && holding.mint == ito.share_mint
            && !holding.frozen @ BusanPickError::NotKyc,
    )]
    pub holding: Box<Account<'info, Holding>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_subscribe(ctx: Context<Subscribe>, qty: u64) -> Result<()> {
    require!(qty > 0, BusanPickError::ZeroAmount);
    let ito_key = ctx.accounts.ito.key();
    let subscriber_key = ctx.accounts.subscriber.key();
    let phase = ctx.accounts.ito.phase;

    match phase {
        Phase::Priority => {
            let eligibility = ctx
                .accounts
                .eligibility
                .as_ref()
                .ok_or(BusanPickError::NotEligible)?;
            require_keys_eq!(eligibility.ito, ito_key, BusanPickError::NotEligible);
            require_keys_eq!(
                eligibility.wallet,
                subscriber_key,
                BusanPickError::NotEligible
            );
        }
        Phase::General => {}
        _ => return err!(BusanPickError::SubscriptionClosed),
    }

    let amount_krw = mul(qty, ctx.accounts.ito.price_krw)?;
    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.subscriber_krw.to_account_info(),
                to: ctx.accounts.escrow.to_account_info(),
                authority: ctx.accounts.subscriber.to_account_info(),
            },
        ),
        amount_krw,
    )?;

    let ito = &mut ctx.accounts.ito;
    if phase == Phase::Priority {
        ito.priority_requested = ito
            .priority_requested
            .checked_add(qty)
            .ok_or(BusanPickError::MathOverflow)?;
    } else {
        ito.general_requested = ito
            .general_requested
            .checked_add(qty)
            .ok_or(BusanPickError::MathOverflow)?;
    }
    ito.sub_count = ito
        .sub_count
        .checked_add(1)
        .ok_or(BusanPickError::MathOverflow)?;

    let subscription = &mut ctx.accounts.subscription;
    subscription.ito = ito_key;
    subscription.owner = subscriber_key;
    subscription.phase = phase;
    subscription.requested = qty;
    subscription.allocated = 0;
    subscription.settled = false;
    subscription.bump = ctx.bumps.subscription;

    msg!(
        "subscribe: phase={:?} qty={} krw={}",
        phase,
        qty,
        amount_krw
    );
    emit!(Subscribed {
        ito: ito_key,
        subscriber: subscriber_key,
        phase,
        qty,
        amount_krw,
    });
    Ok(())
}
