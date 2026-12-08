use anchor_lang::prelude::*;

use crate::{
    constants::{ADMIN_COUNT, CONFIG_SEED},
    error::BusanPickError,
    state::Config,
};

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(init, payer = payer, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

pub fn check_admins(admins: &[Pubkey; ADMIN_COUNT], threshold: u8) -> Result<()> {
    require!(threshold >= 1 && threshold as usize <= ADMIN_COUNT, BusanPickError::InvalidAdmins);
    for i in 0..ADMIN_COUNT {
        for j in (i + 1)..ADMIN_COUNT {
            require_keys_neq!(admins[i], admins[j], BusanPickError::InvalidAdmins);
        }
    }
    Ok(())
}

pub fn handle_initialize(
    ctx: Context<Initialize>,
    admins: [Pubkey; ADMIN_COUNT],
    threshold: u8,
    krw_mint: Pubkey,
) -> Result<()> {
    check_admins(&admins, threshold)?;
    let config = &mut ctx.accounts.config;
    config.admins = admins;
    config.threshold = threshold;
    config.krw_mint = krw_mint;
    config.bump = ctx.bumps.config;
    msg!("busan_ito initialized: {}-of-{} admins, krw_mint={}", threshold, ADMIN_COUNT, krw_mint);
    Ok(())
}
