use anchor_lang::{prelude::*, solana_program::program_option::COption};
use anchor_spl::{
    token::{Mint as SplMint, Token, TokenAccount as SplTokenAccount},
    token_interface::Mint,
};
use busan_registry::{
    cpi::{accounts::RegisterSecurity, register_security},
    program::BusanRegistry,
};

use crate::{
    constants::{BPS_DENOMINATOR, CONFIG_SEED, ESCROW_SEED, ITO_SEED},
    error::BusanPickError,
    events::ItoCreated,
    math::mul,
    state::{Config, Ito, Phase},
};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct CreateItoParams {
    /// Wallet that receives the proceeds (and declares dividends in the registry).
    pub shop: Pubkey,
    /// Wallet that receives the liquidity portion and supplies the market pool.
    pub lp_provider: Pubkey,
    pub price_krw: u64,
    pub offer_qty: u64,
    pub priority_qty: u64,
    pub liquidity_qty: u64,
    pub min_raise_bps: u16,
    /// Planned end of the subscription (unix seconds). After it + 7 days anyone can cancel.
    pub close_at: i64,
}

#[derive(Accounts)]
pub struct CreateIto<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = krw_mint @ BusanPickError::InvalidMint,
    )]
    pub config: Box<Account<'info, Config>>,
    pub krw_mint: Box<Account<'info, SplMint>>,
    /// Token-2022 mint (transfer hook = registry) whose mint authority was handed to the ito PDA.
    #[account(mut, mint::token_program = token_2022_program)]
    pub share_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        init,
        payer = payer,
        space = 8 + Ito::INIT_SPACE,
        seeds = [ITO_SEED, share_mint.key().as_ref()],
        bump
    )]
    pub ito: Box<Account<'info, Ito>>,
    #[account(
        init,
        payer = payer,
        seeds = [ESCROW_SEED, ito.key().as_ref()],
        bump,
        token::mint = krw_mint,
        token::authority = ito,
        token::token_program = token_program,
    )]
    pub escrow: Box<Account<'info, SplTokenAccount>>,
    // ─── registry.register_security ───
    /// CHECK: registry 설정(registry가 확인)
    pub registry_config: UncheckedAccount<'info>,
    /// CHECK: registry가 만든다
    #[account(mut)]
    pub security: UncheckedAccount<'info>,
    /// CHECK: registry가 만든다
    #[account(mut)]
    pub dividend_vault: UncheckedAccount<'info>,
    /// CHECK: registry가 만든다(hook 추가 계정 목록)
    #[account(mut)]
    pub extra_account_meta_list: UncheckedAccount<'info>,
    pub registry_program: Program<'info, BusanRegistry>,
    pub token_program: Program<'info, Token>,
    /// CHECK: Token-2022 프로그램
    #[account(address = anchor_spl::token_2022::ID)]
    pub token_2022_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_ito<'info>(
    ctx: Context<'info, CreateIto<'info>>,
    params: CreateItoParams,
) -> Result<()> {
    ctx.accounts.config.require_quorum(ctx.remaining_accounts)?;
    let ito_key = ctx.accounts.ito.key();
    let share_mint = &ctx.accounts.share_mint;
    require!(
        share_mint.mint_authority == COption::Some(ito_key) && share_mint.supply == 0 && share_mint.decimals == 0,
        BusanPickError::InvalidShareMint
    );
    require_keys_neq!(share_mint.key(), ctx.accounts.krw_mint.key(), BusanPickError::SameMint);
    require!(
        params.price_krw > 0
            && params.offer_qty > 0
            && params.priority_qty <= params.offer_qty
            && params.min_raise_bps as u64 <= BPS_DENOMINATOR,
        BusanPickError::InvalidParams
    );
    // Make sure the KRW amounts used later cannot overflow.
    mul(params.offer_qty, params.price_krw)?;
    mul(params.liquidity_qty, params.price_krw)?;
    params.offer_qty.checked_add(params.liquidity_qty).ok_or(BusanPickError::MathOverflow)?;

    // 명부에 증권으로 등록(민트 권한자인 ITO PDA가 서명). 발행사 = 가게(배당을 낸다).
    let share_mint_key = share_mint.key();
    let bump = ctx.bumps.ito;
    let seeds: &[&[u8]] = &[ITO_SEED, share_mint_key.as_ref(), &[bump]];
    register_security(
        CpiContext::new_with_signer(
            ctx.accounts.registry_program.key(),
            RegisterSecurity {
                payer: ctx.accounts.payer.to_account_info(),
                mint_authority: ctx.accounts.ito.to_account_info(),
                config: ctx.accounts.registry_config.to_account_info(),
                mint: ctx.accounts.share_mint.to_account_info(),
                krw_mint: ctx.accounts.krw_mint.to_account_info(),
                security: ctx.accounts.security.to_account_info(),
                dividend_vault: ctx.accounts.dividend_vault.to_account_info(),
                extra_account_meta_list: ctx.accounts.extra_account_meta_list.to_account_info(),
                token_program: ctx.accounts.token_program.to_account_info(),
                token_2022_program: ctx.accounts.token_2022_program.to_account_info(),
                system_program: ctx.accounts.system_program.to_account_info(),
            },
            &[seeds],
        ),
        params.shop,
    )?;

    let ito = &mut ctx.accounts.ito;
    ito.share_mint = share_mint_key;
    ito.krw_mint = ctx.accounts.krw_mint.key();
    ito.shop = params.shop;
    ito.lp_provider = params.lp_provider;
    ito.price_krw = params.price_krw;
    ito.offer_qty = params.offer_qty;
    ito.priority_qty = params.priority_qty;
    ito.liquidity_qty = params.liquidity_qty;
    ito.min_raise_bps = params.min_raise_bps;
    ito.close_at = params.close_at;
    ito.phase = Phase::Priority;
    ito.priority_requested = 0;
    ito.general_requested = 0;
    ito.general_cap = 0;
    ito.sub_count = 0;
    ito.settled_count = 0;
    ito.allocated_total = 0;
    ito.bump = bump;
    ito.escrow_bump = ctx.bumps.escrow;

    msg!(
        "ITO created: price={} KRW, offer={}, priority={}, liquidity={}, close_at={}",
        params.price_krw,
        params.offer_qty,
        params.priority_qty,
        params.liquidity_qty,
        params.close_at
    );
    emit!(ItoCreated {
        ito: ito_key,
        share_mint: ito.share_mint,
        shop: ito.shop,
        lp_provider: ito.lp_provider,
        price_krw: ito.price_krw,
        offer_qty: ito.offer_qty,
        priority_qty: ito.priority_qty,
        liquidity_qty: ito.liquidity_qty,
    });
    Ok(())
}
