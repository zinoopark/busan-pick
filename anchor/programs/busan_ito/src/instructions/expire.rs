use anchor_lang::prelude::*;

use crate::{
    constants::REFUND_GRACE_SECS,
    error::BusanPickError,
    events::ItoExpired,
    state::{Ito, Phase},
};

/// 누구나 부를 수 있다: 관리자가 기간을 마감하지 않아도 청약금이 묶이지 않게.
#[derive(Accounts)]
pub struct Expire<'info> {
    #[account(mut)]
    pub ito: Box<Account<'info, Ito>>,
}

pub fn handle_expire(ctx: Context<Expire>) -> Result<()> {
    let ito_key = ctx.accounts.ito.key();
    let ito = &mut ctx.accounts.ito;
    require!(matches!(ito.phase, Phase::Priority | Phase::General), BusanPickError::InvalidPhase);
    let deadline = ito.close_at.checked_add(REFUND_GRACE_SECS).ok_or(BusanPickError::MathOverflow)?;
    require!(Clock::get()?.unix_timestamp >= deadline, BusanPickError::DeadlineNotPassed);
    ito.phase = Phase::Cancelled;
    msg!("ITO expired: close_at={} -> Cancelled (refund via settle)", ito.close_at);
    emit!(ItoExpired { ito: ito_key, close_at: ito.close_at });
    Ok(())
}
