use anchor_lang::prelude::*;

use crate::{
    constants::{CONFIG_SEED, ELIGIBILITY_SEED},
    state::{Config, Eligibility, Ito},
};

#[derive(Accounts)]
pub struct GrantPriority<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    pub ito: Box<Account<'info, Ito>>,
    /// CHECK: 우선 청약 대상 지갑. 주소만 쓴다.
    pub wallet: UncheckedAccount<'info>,
    #[account(
        init,
        payer = payer,
        space = 8 + Eligibility::INIT_SPACE,
        seeds = [ELIGIBILITY_SEED, ito.key().as_ref(), wallet.key().as_ref()],
        bump
    )]
    pub eligibility: Account<'info, Eligibility>,
    pub system_program: Program<'info, System>,
}

pub fn handle_grant_priority<'info>(ctx: Context<'info, GrantPriority<'info>>) -> Result<()> {
    ctx.accounts.config.require_quorum(ctx.remaining_accounts)?;
    let eligibility = &mut ctx.accounts.eligibility;
    eligibility.ito = ctx.accounts.ito.key();
    eligibility.wallet = ctx.accounts.wallet.key();
    eligibility.bump = ctx.bumps.eligibility;
    Ok(())
}
