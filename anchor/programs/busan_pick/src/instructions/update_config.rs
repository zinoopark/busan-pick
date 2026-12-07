use anchor_lang::prelude::*;

use crate::{constants::CONFIG_SEED, error::BusanPickError, state::Config};

/// Admin-only escape hatch (not in the original spec): replace the admin and/or the KRW mint
/// used by future ITOs, pools and dividends, e.g. after re-running the seed script.
#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ BusanPickError::Unauthorized,
    )]
    pub config: Account<'info, Config>,
}

pub fn handle_update_config(
    ctx: Context<UpdateConfig>,
    new_admin: Pubkey,
    krw_mint: Pubkey,
) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.admin = new_admin;
    config.krw_mint = krw_mint;
    msg!("config updated: admin={} krw_mint={}", new_admin, krw_mint);
    Ok(())
}
