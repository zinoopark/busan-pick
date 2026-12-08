use anchor_lang::prelude::*;

use crate::{
    constants::{ADMIN_COUNT, CONFIG_SEED},
    instructions::initialize::check_admins,
    state::Config,
};

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
}

/// 서명한 관리자들은 remaining accounts로 받는다.
pub fn handle_update_config<'info>(
    ctx: Context<'info, UpdateConfig<'info>>,
    admins: [Pubkey; ADMIN_COUNT],
    threshold: u8,
    krw_mint: Pubkey,
) -> Result<()> {
    ctx.accounts.config.require_quorum(ctx.remaining_accounts)?;
    check_admins(&admins, threshold)?;
    let config = &mut ctx.accounts.config;
    config.admins = admins;
    config.threshold = threshold;
    config.krw_mint = krw_mint;
    Ok(())
}
