//! 부산픽 시장(busan_market): DB증권이 운영하는 허가형 장외 시장.
//! 가게 토큰(Token-2022, 명부의 transfer hook으로 KYC된 투자자끼리만 오감)과 KRW의 상수곱 풀.
//! 공식은 Uniswap V2 그대로(x·y=k, 수수료 0.3%는 풀에 남아 유동성 공급자 몫).
//!
//! 풀은 운영자(authority)만 연다. 가게 토큰을 옮길 때마다 Token-2022가 명부 hook을 부르므로,
//! 매수·매도·유동성 공급 명령은 hook의 추가 계정을 remaining accounts로 받아 그대로 넘긴다.
#![allow(unexpected_cfgs)]

pub mod math;

use anchor_lang::{
    prelude::*,
    solana_program::{instruction::AccountMeta, program::invoke_signed},
};
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint as SplMint, Token, TokenAccount as SplTokenAccount, Transfer},
    token_2022::spl_token_2022,
    token_interface::{Mint, TokenAccount},
};

use crate::math::{amount_in_exact_out, amount_out_exact_in, k_not_decreased};

declare_id!("EU8eC8Upq1NiUVMQ457GFqKp3js3iCF1epUSvDfUEYY3");

#[constant]
pub const MARKET_SEED: &[u8] = b"market";
#[constant]
pub const POOL_SEED: &[u8] = b"pool";
/// 수수료 0.3%: amount_in × 997/1000 (Uniswap V2). 수수료는 풀에 남는다.
#[constant]
pub const SWAP_FEE_NUMERATOR: u64 = 997;
#[constant]
pub const SWAP_FEE_DENOMINATOR: u64 = 1_000;

#[program]
pub mod busan_market {
    use super::*;

    /// 시장 설정. `authority`는 시장 운영자(DB증권).
    pub fn initialize(ctx: Context<Initialize>, authority: Pubkey) -> Result<()> {
        let c = &mut ctx.accounts.config;
        c.authority = authority;
        c.krw_mint = ctx.accounts.krw_mint.key();
        c.bump = ctx.bumps.config;
        Ok(())
    }

    /// 운영자: 가게 토큰/KRW 풀을 연다(금고 둘은 풀 PDA의 ATA). 유동성은 seed_liquidity로 넣는다.
    /// 금고 계좌는 명부에서 "거래 장소" 보유 계좌로 따로 열어야 토큰을 받을 수 있다.
    pub fn create_pool(ctx: Context<CreatePool>) -> Result<()> {
        require_keys_neq!(ctx.accounts.share_mint.key(), ctx.accounts.krw_mint.key(), MarketError::SameMint);
        let p = &mut ctx.accounts.pool;
        p.share_mint = ctx.accounts.share_mint.key();
        p.krw_mint = ctx.accounts.krw_mint.key();
        p.share_vault = ctx.accounts.share_vault.key();
        p.krw_vault = ctx.accounts.krw_vault.key();
        p.lp_provider = ctx.accounts.lp_provider.key();
        p.bump = ctx.bumps.pool;
        emit!(PoolCreated { pool: p.key(), share_mint: p.share_mint, lp_provider: p.lp_provider });
        Ok(())
    }

    /// 유동성 공급자: 빈 풀에 처음 유동성을 넣는다(가격 = krw_amount ÷ share_amount).
    pub fn seed_liquidity<'info>(
        ctx: Context<'info, SeedLiquidity<'info>>,
        share_amount: u64,
        krw_amount: u64,
    ) -> Result<()> {
        require!(share_amount > 0 && krw_amount > 0, MarketError::ZeroAmount);
        let a = &ctx.accounts;
        require!(a.share_vault.amount == 0 && a.krw_vault.amount == 0, MarketError::AlreadySeeded);
        transfer_share(
            &a.token_2022_program.to_account_info(),
            &a.lp_share.to_account_info(),
            &a.share_mint.to_account_info(),
            &a.share_vault.to_account_info(),
            &a.lp_provider.to_account_info(),
            ctx.remaining_accounts,
            share_amount,
            a.share_mint.decimals,
            &[],
        )?;
        token::transfer(
            CpiContext::new(
                a.token_program.key(),
                Transfer {
                    from: a.lp_krw.to_account_info(),
                    to: a.krw_vault.to_account_info(),
                    authority: a.lp_provider.to_account_info(),
                },
            ),
            krw_amount,
        )?;
        emit!(LiquiditySeeded { pool: a.pool.key(), share_amount, krw_amount });
        Ok(())
    }

    /// 매수(krw_to_share)·매도, 정한 수량 받기(exact_out)·정한 수량 내기(exact in), limit은 슬리피지 한도.
    pub fn swap<'info>(
        ctx: Context<'info, Swap<'info>>,
        krw_to_share: bool,
        exact_out: bool,
        amount: u64,
        limit: u64,
    ) -> Result<()> {
        require!(amount > 0, MarketError::ZeroAmount);
        let a = &ctx.accounts;
        let reserve_share = a.share_vault.amount;
        let reserve_krw = a.krw_vault.amount;
        let (reserve_in, reserve_out) = if krw_to_share { (reserve_krw, reserve_share) } else { (reserve_share, reserve_krw) };
        require!(reserve_in > 0 && reserve_out > 0, MarketError::InsufficientLiquidity);

        let (amount_in, amount_out) = if exact_out {
            require!(amount < reserve_out, MarketError::InsufficientLiquidity);
            let amount_in = amount_in_exact_out(amount, reserve_in, reserve_out)?;
            require!(amount_in <= limit, MarketError::SlippageExceeded);
            (amount_in, amount)
        } else {
            let amount_out = amount_out_exact_in(amount, reserve_in, reserve_out)?;
            require!(amount_out >= limit, MarketError::SlippageExceeded);
            require!(amount_out > 0, MarketError::ZeroOutput);
            (amount, amount_out)
        };
        require!(k_not_decreased(reserve_in, reserve_out, amount_in, amount_out)?, MarketError::InvariantViolated);

        let share_mint_key = a.pool.share_mint;
        let pool_seeds: &[&[u8]] = &[POOL_SEED, share_mint_key.as_ref(), &[a.pool.bump]];
        let t22 = a.token_2022_program.to_account_info();
        let mint = a.share_mint.to_account_info();
        let decimals = a.share_mint.decimals;
        if krw_to_share {
            // 사용자 KRW → 풀, 풀 토큰 → 사용자
            token::transfer(
                CpiContext::new(
                    a.token_program.key(),
                    Transfer {
                        from: a.user_krw.to_account_info(),
                        to: a.krw_vault.to_account_info(),
                        authority: a.user.to_account_info(),
                    },
                ),
                amount_in,
            )?;
            transfer_share(
                &t22,
                &a.share_vault.to_account_info(),
                &mint,
                &a.user_share.to_account_info(),
                &a.pool.to_account_info(),
                ctx.remaining_accounts,
                amount_out,
                decimals,
                &[pool_seeds],
            )?;
        } else {
            // 사용자 토큰 → 풀, 풀 KRW → 사용자
            transfer_share(
                &t22,
                &a.user_share.to_account_info(),
                &mint,
                &a.share_vault.to_account_info(),
                &a.user.to_account_info(),
                ctx.remaining_accounts,
                amount_in,
                decimals,
                &[],
            )?;
            token::transfer(
                CpiContext::new_with_signer(
                    a.token_program.key(),
                    Transfer {
                        from: a.krw_vault.to_account_info(),
                        to: a.user_krw.to_account_info(),
                        authority: a.pool.to_account_info(),
                    },
                    &[pool_seeds],
                ),
                amount_out,
            )?;
        }

        let (new_share, new_krw) = if krw_to_share {
            (reserve_share.checked_sub(amount_out), reserve_krw.checked_add(amount_in))
        } else {
            (reserve_share.checked_add(amount_in), reserve_krw.checked_sub(amount_out))
        };
        let new_share = new_share.ok_or(MarketError::MathOverflow)?;
        let new_krw = new_krw.ok_or(MarketError::MathOverflow)?;
        msg!(
            "swap: {} in={} out={} reserves share={} krw={}",
            if krw_to_share { "buy" } else { "sell" },
            amount_in,
            amount_out,
            new_share,
            new_krw
        );
        emit!(Swapped {
            pool: a.pool.key(),
            user: a.user.key(),
            krw_to_share,
            amount_in,
            amount_out,
            reserve_share: new_share,
            reserve_krw: new_krw,
        });
        Ok(())
    }
}

/// Token-2022 transfer_checked + transfer hook의 추가 계정(remaining accounts를 그대로 덧붙인다).
/// Token-2022가 그 가운데서 hook 프로그램, 추가 계정 목록, 명부 계정을 찾아 hook을 부른다.
#[allow(clippy::too_many_arguments)]
fn transfer_share<'info>(
    token_2022_program: &AccountInfo<'info>,
    from: &AccountInfo<'info>,
    mint: &AccountInfo<'info>,
    to: &AccountInfo<'info>,
    authority: &AccountInfo<'info>,
    extra: &[AccountInfo<'info>],
    amount: u64,
    decimals: u8,
    signer: &[&[&[u8]]],
) -> Result<()> {
    let mut ix = spl_token_2022::instruction::transfer_checked(
        token_2022_program.key,
        from.key,
        mint.key,
        to.key,
        authority.key,
        &[],
        amount,
        decimals,
    )?;
    let mut infos = vec![from.clone(), mint.clone(), to.clone(), authority.clone()];
    for a in extra {
        ix.accounts.push(AccountMeta { pubkey: *a.key, is_signer: false, is_writable: a.is_writable });
        infos.push(a.clone());
    }
    infos.push(token_2022_program.clone());
    invoke_signed(&ix, &infos, signer)?;
    Ok(())
}

// ─── 계정 ────────────────────────────────────────────────────

/// `["market"]`
#[account]
#[derive(InitSpace)]
pub struct MarketConfig {
    /// 시장 운영자(DB증권)
    pub authority: Pubkey,
    pub krw_mint: Pubkey,
    pub bump: u8,
}

/// `["pool", share_mint]` — 공급자 한 명, LP 토큰 없음
#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub share_mint: Pubkey,
    pub krw_mint: Pubkey,
    /// 풀 PDA의 가게 토큰 ATA(Token-2022)
    pub share_vault: Pubkey,
    /// 풀 PDA의 KRW ATA
    pub krw_vault: Pubkey,
    /// 수수료와 (명부에서) 풀 몫의 배당을 받는 쪽
    pub lp_provider: Pubkey,
    pub bump: u8,
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(init, payer = payer, space = 8 + MarketConfig::INIT_SPACE, seeds = [MARKET_SEED], bump)]
    pub config: Account<'info, MarketConfig>,
    pub krw_mint: Account<'info, SplMint>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreatePool<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub authority: Signer<'info>,
    #[account(seeds = [MARKET_SEED], bump = config.bump, has_one = authority @ MarketError::Unauthorized)]
    pub config: Box<Account<'info, MarketConfig>>,
    /// CHECK: 유동성 공급자 주소만 적는다
    pub lp_provider: UncheckedAccount<'info>,
    #[account(address = config.krw_mint @ MarketError::InvalidMint)]
    pub krw_mint: Box<Account<'info, SplMint>>,
    #[account(mint::token_program = token_2022_program)]
    pub share_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(init, payer = payer, space = 8 + Pool::INIT_SPACE, seeds = [POOL_SEED, share_mint.key().as_ref()], bump)]
    pub pool: Box<Account<'info, Pool>>,
    #[account(
        init,
        payer = payer,
        associated_token::mint = share_mint,
        associated_token::authority = pool,
        associated_token::token_program = token_2022_program,
    )]
    pub share_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init,
        payer = payer,
        associated_token::mint = krw_mint,
        associated_token::authority = pool,
        associated_token::token_program = token_program,
    )]
    pub krw_vault: Box<Account<'info, SplTokenAccount>>,
    pub token_program: Program<'info, Token>,
    /// CHECK: Token-2022 프로그램
    #[account(address = anchor_spl::token_2022::ID)]
    pub token_2022_program: UncheckedAccount<'info>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SeedLiquidity<'info> {
    pub lp_provider: Signer<'info>,
    #[account(
        seeds = [POOL_SEED, share_mint.key().as_ref()],
        bump = pool.bump,
        has_one = lp_provider @ MarketError::Unauthorized,
        has_one = share_vault @ MarketError::InvalidPool,
        has_one = krw_vault @ MarketError::InvalidPool,
    )]
    pub pool: Box<Account<'info, Pool>>,
    pub share_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub share_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub krw_vault: Box<Account<'info, SplTokenAccount>>,
    #[account(mut, token::mint = share_mint, token::authority = lp_provider)]
    pub lp_share: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, constraint = lp_krw.owner == lp_provider.key() @ MarketError::InvalidOwner, constraint = lp_krw.mint == pool.krw_mint @ MarketError::InvalidMint)]
    pub lp_krw: Box<Account<'info, SplTokenAccount>>,
    pub token_program: Program<'info, Token>,
    /// CHECK: Token-2022 프로그램
    #[account(address = anchor_spl::token_2022::ID)]
    pub token_2022_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Swap<'info> {
    pub user: Signer<'info>,
    #[account(
        seeds = [POOL_SEED, share_mint.key().as_ref()],
        bump = pool.bump,
        has_one = share_vault @ MarketError::InvalidPool,
        has_one = krw_vault @ MarketError::InvalidPool,
    )]
    pub pool: Box<Account<'info, Pool>>,
    pub share_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub share_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub krw_vault: Box<Account<'info, SplTokenAccount>>,
    #[account(mut, token::mint = share_mint, token::authority = user)]
    pub user_share: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, constraint = user_krw.owner == user.key() @ MarketError::InvalidOwner, constraint = user_krw.mint == pool.krw_mint @ MarketError::InvalidMint)]
    pub user_krw: Box<Account<'info, SplTokenAccount>>,
    pub token_program: Program<'info, Token>,
    /// CHECK: Token-2022 프로그램
    #[account(address = anchor_spl::token_2022::ID)]
    pub token_2022_program: UncheckedAccount<'info>,
}

// ─── 이벤트 ──────────────────────────────────────────────────

#[event]
pub struct PoolCreated {
    pub pool: Pubkey,
    pub share_mint: Pubkey,
    pub lp_provider: Pubkey,
}

#[event]
pub struct LiquiditySeeded {
    pub pool: Pubkey,
    pub share_amount: u64,
    pub krw_amount: u64,
}

#[event]
pub struct Swapped {
    pub pool: Pubkey,
    pub user: Pubkey,
    pub krw_to_share: bool,
    pub amount_in: u64,
    pub amount_out: u64,
    pub reserve_share: u64,
    pub reserve_krw: u64,
}

/// 6000부터 이 순서(바꾸지 않는다)
#[error_code]
pub enum MarketError {
    #[msg("Signer is not the market operator or the liquidity provider")]
    Unauthorized, // 6000
    #[msg("Token account mint does not match")]
    InvalidMint, // 6001
    #[msg("Token account owner does not match")]
    InvalidOwner, // 6002
    #[msg("Share mint and KRW mint must differ")]
    SameMint, // 6003
    #[msg("Vault does not belong to this pool")]
    InvalidPool, // 6004
    #[msg("Amount must be greater than zero")]
    ZeroAmount, // 6005
    #[msg("Pool already has liquidity")]
    AlreadySeeded, // 6006
    #[msg("Pool reserves are insufficient")]
    InsufficientLiquidity, // 6007
    #[msg("Slippage limit exceeded")]
    SlippageExceeded, // 6008
    #[msg("Swap output would be zero")]
    ZeroOutput, // 6009
    #[msg("Constant product invariant violated")]
    InvariantViolated, // 6010
    #[msg("Arithmetic overflow")]
    MathOverflow, // 6011
}
