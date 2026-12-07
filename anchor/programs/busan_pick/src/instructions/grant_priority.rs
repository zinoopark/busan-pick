use anchor_lang::prelude::*;

use crate::{
    constants::{CONFIG_SEED, ELIGIBILITY_SEED},
    error::BusanPickError,
    state::{Config, Eligibility, Ito},
};

#[derive(Accounts)]
pub struct GrantPriority<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ BusanPickError::Unauthorized,
    )]
    pub config: Account<'info, Config>,
    pub ito: Box<Account<'info, Ito>>,
    /// CHECK: any wallet (a tourist who liked the shop before the ITO was proposed);
    /// only its address is recorded.
    pub wallet: UncheckedAccount<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + Eligibility::INIT_SPACE,
        seeds = [ELIGIBILITY_SEED, ito.key().as_ref(), wallet.key().as_ref()],
        bump
    )]
    pub eligibility: Account<'info, Eligibility>,
    pub system_program: Program<'info, System>,
}

pub fn handle_grant_priority(ctx: Context<GrantPriority>) -> Result<()> {
    let eligibility = &mut ctx.accounts.eligibility;
    eligibility.ito = ctx.accounts.ito.key();
    eligibility.wallet = ctx.accounts.wallet.key();
    eligibility.bump = ctx.bumps.eligibility;
    Ok(())
}
