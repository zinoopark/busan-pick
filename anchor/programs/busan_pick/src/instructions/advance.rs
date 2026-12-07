use anchor_lang::prelude::*;

use crate::{
    constants::CONFIG_SEED,
    error::BusanPickError,
    events::PhaseAdvanced,
    state::{Config, Ito, Phase},
};

#[derive(Accounts)]
pub struct Advance<'info> {
    pub admin: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ BusanPickError::Unauthorized,
    )]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub ito: Box<Account<'info, Ito>>,
}

/// Priority -> General: unfilled priority quantity rolls into the general period
/// (quantity cut by priority pro-rata does not).
/// General -> Settling, or Cancelled when the raise is below `min_raise_bps` of `offer_qty`.
pub fn handle_advance(ctx: Context<Advance>) -> Result<()> {
    let ito_key = ctx.accounts.ito.key();
    let ito = &mut ctx.accounts.ito;
    match ito.phase {
        Phase::Priority => {
            ito.general_cap = ito
                .offer_qty
                .checked_sub(ito.priority_filled())
                .ok_or(BusanPickError::MathOverflow)?;
            ito.phase = Phase::General;
        }
        Phase::General => {
            ito.phase = if ito.meets_min_raise()? {
                Phase::Settling
            } else {
                Phase::Cancelled
            };
        }
        _ => return err!(BusanPickError::InvalidPhase),
    }
    let raised_qty = ito.raised_qty()?;
    msg!(
        "ITO phase -> {:?} (general_cap={}, raised={})",
        ito.phase,
        ito.general_cap,
        raised_qty
    );
    emit!(PhaseAdvanced {
        ito: ito_key,
        phase: ito.phase,
        general_cap: ito.general_cap,
        raised_qty,
    });
    Ok(())
}
