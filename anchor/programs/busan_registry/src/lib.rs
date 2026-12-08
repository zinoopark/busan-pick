//! 부산픽 명부(busan_registry): 증권 토큰의 투자자 명부와 양도 제한, 배당.
//!
//! - 투자자(Investor): 준법감시(compliance) 키가 KYC를 마친 지갑을 등록한다. 거래 장소(풀)도 "venue"로 등록한다.
//! - 증권(Security): 가게 토큰 민트 하나. Token-2022 민트이고 transfer hook이 이 프로그램이어야 한다.
//! - 보유 계좌(Holding): 토큰 계좌 하나의 명부 줄. 등록된 투자자만 열 수 있다.
//! - 양도 제한: Token-2022가 토큰을 옮길 때마다 `execute`(transfer hook)를 부른다. 보내는 쪽과 받는 쪽 모두
//!   열린 보유 계좌가 있어야 하고 동결되지 않아야 한다. 그래서 KYC된 투자자끼리만 토큰이 오간다.
//! - 배당: 누적 방식(토큰 1개당 누적 배당 `acc_per_token`). 양도·발행 때마다 hook이 그때까지의 몫을 확정해 두므로,
//!   배당을 선언한 순간의 보유량대로 나뉜다(지급 시점에 토큰을 옮겨도 두 번 받지 못한다).
//!
//! 모든 수량은 정수다(가게 토큰과 KRW 모두 소수 0자리).
#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
use anchor_spl::{
    token::{self, Mint as SplMint, Token, TokenAccount as SplTokenAccount, Transfer},
    token_2022::spl_token_2022::{
        extension::{
            transfer_hook::{TransferHook, TransferHookAccount},
            BaseStateWithExtensions, StateWithExtensions,
        },
        state::{Account as RawAccount, Mint as RawMint},
    },
    token_interface::{Mint, TokenAccount},
};
use spl_discriminator::SplDiscriminate;
use spl_tlv_account_resolution::{account::ExtraAccountMeta, seeds::Seed, state::ExtraAccountMetaList};
use spl_transfer_hook_interface::instruction::ExecuteInstruction;

declare_id!("H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv");

#[constant]
pub const REGISTRY_SEED: &[u8] = b"registry";
#[constant]
pub const INVESTOR_SEED: &[u8] = b"investor";
#[constant]
pub const SECURITY_SEED: &[u8] = b"security";
#[constant]
pub const HOLDING_SEED: &[u8] = b"holding";
#[constant]
pub const DIVIDEND_VAULT_SEED: &[u8] = b"div_vault";
/// Transfer hook 표준 PDA: `["extra-account-metas", mint]`
#[constant]
pub const EXTRA_METAS_SEED: &[u8] = b"extra-account-metas";

#[program]
pub mod busan_registry {
    use super::*;

    /// 명부 설정을 만든다. `authority`는 준법감시(KYC) 키.
    pub fn initialize(ctx: Context<Initialize>, authority: Pubkey) -> Result<()> {
        let c = &mut ctx.accounts.config;
        c.authority = authority;
        c.krw_mint = ctx.accounts.krw_mint.key();
        c.bump = ctx.bumps.config;
        Ok(())
    }

    /// 준법감시: 키를 넘긴다.
    pub fn set_authority(ctx: Context<AuthorityOnly>, new_authority: Pubkey) -> Result<()> {
        ctx.accounts.config.authority = new_authority;
        Ok(())
    }

    /// 준법감시: KYC를 마친 지갑(또는 거래 장소 `venue`)을 투자자로 등록한다.
    pub fn approve_investor(ctx: Context<ApproveInvestor>, venue: bool) -> Result<()> {
        let i = &mut ctx.accounts.investor;
        i.wallet = ctx.accounts.wallet.key();
        i.active = true;
        i.venue = venue;
        i.approved_at = Clock::get()?.unix_timestamp;
        i.bump = ctx.bumps.investor;
        emit!(InvestorApproved { wallet: i.wallet, venue });
        Ok(())
    }

    /// 준법감시: 투자자 등록을 멈추거나 되살린다(멈춘 투자자는 새 보유 계좌를 열 수 없다).
    pub fn set_investor_active(ctx: Context<SetInvestorActive>, active: bool) -> Result<()> {
        ctx.accounts.investor.active = active;
        Ok(())
    }

    /// 증권 등록: 민트 권한자(ITO PDA 또는 발행사)가 서명한다. 배당 금고와 hook의 추가 계정 목록을 만든다.
    pub fn register_security(ctx: Context<RegisterSecurity>, issuer: Pubkey) -> Result<()> {
        let mint = &ctx.accounts.mint;
        require!(
            mint.mint_authority == Some(ctx.accounts.mint_authority.key()).into(),
            RegistryError::NotMintAuthority
        );
        require!(mint.supply == 0 && mint.decimals == 0, RegistryError::InvalidMint);
        {
            let info = mint.to_account_info();
            let data = info.try_borrow_data()?;
            let state = StateWithExtensions::<RawMint>::unpack(&data)?;
            let hook = state.get_extension::<TransferHook>().map_err(|_| error!(RegistryError::InvalidMint))?;
            let program: Option<Pubkey> = hook.program_id.into();
            require!(program == Some(crate::ID), RegistryError::InvalidMint);
        }

        // hook이 받을 추가 계정: [증권, 보내는 보유 계좌, 받는 보유 계좌]
        let metas = extra_metas()?;
        let info = ctx.accounts.extra_account_meta_list.to_account_info();
        let mut data = info.try_borrow_mut_data()?;
        ExtraAccountMetaList::init::<ExecuteInstruction>(&mut data, &metas)?;

        let s = &mut ctx.accounts.security;
        s.mint = mint.key();
        s.issuer = issuer;
        s.supply = 0;
        s.acc_per_token = 0;
        s.rounds = 0;
        s.declared_total = 0;
        s.claimed_total = 0;
        s.bump = ctx.bumps.security;
        s.vault_bump = ctx.bumps.dividend_vault;
        emit!(SecurityRegistered { mint: s.mint, issuer });
        Ok(())
    }

    /// 보유 계좌 열기: 등록된(멈추지 않은) 투자자의 빈 토큰 계좌만. 누구나 수수료를 내고 부를 수 있다.
    pub fn open_holding(ctx: Context<OpenHolding>) -> Result<()> {
        require!(ctx.accounts.investor.active, RegistryError::NotApproved);
        require!(ctx.accounts.token_account.amount == 0, RegistryError::NotEmpty);
        let h = &mut ctx.accounts.holding;
        h.mint = ctx.accounts.security.mint;
        h.token_account = ctx.accounts.token_account.key();
        h.owner = ctx.accounts.investor.wallet;
        h.beneficiary = h.owner;
        h.venue = ctx.accounts.investor.venue;
        h.frozen = false;
        h.balance = 0;
        h.debt = 0;
        h.owed = 0;
        h.claimed = 0;
        h.bump = ctx.bumps.holding;
        emit!(HoldingOpened { mint: h.mint, token_account: h.token_account, owner: h.owner });
        Ok(())
    }

    /// 준법감시: 거래 장소(풀) 보유 계좌의 배당을 받을 사람(유동성 공급자)을 정한다.
    pub fn set_beneficiary(ctx: Context<HoldingAdmin>, beneficiary: Pubkey) -> Result<()> {
        require!(ctx.accounts.holding.venue, RegistryError::NotVenue);
        ctx.accounts.holding.beneficiary = beneficiary;
        Ok(())
    }

    /// 준법감시: 보유 계좌를 동결하거나 풀어 준다(동결되면 보내지도 받지도 못한다).
    pub fn set_frozen(ctx: Context<HoldingAdmin>, frozen: bool) -> Result<()> {
        ctx.accounts.holding.frozen = frozen;
        Ok(())
    }

    /// 발행 기록: 민트 권한자가 토큰을 찍은 바로 뒤에 부른다(발행은 transfer hook을 거치지 않으므로).
    /// 민트의 실제 발행량이 명부 발행량 + amount와 같아야 한다.
    pub fn record_mint(ctx: Context<RecordMint>, amount: u64) -> Result<()> {
        let mint = &ctx.accounts.mint;
        require!(
            mint.mint_authority == Some(ctx.accounts.mint_authority.key()).into(),
            RegistryError::NotMintAuthority
        );
        let s = &mut ctx.accounts.security;
        let supply = s.supply.checked_add(amount).ok_or(RegistryError::MathOverflow)?;
        require!(mint.supply == supply, RegistryError::SupplyMismatch);
        let h = &mut ctx.accounts.holding;
        require!(!h.frozen, RegistryError::Frozen);
        let next = h.balance.checked_add(amount).ok_or(RegistryError::MathOverflow)?;
        h.set_balance(next, s.acc_per_token)?;
        s.supply = supply;
        Ok(())
    }

    /// Transfer hook: Token-2022가 가게 토큰을 옮길 때마다 부른다. KYC된 보유 계좌끼리만, 배당 몫을 확정하고 명부를 옮긴다.
    #[instruction(discriminator = ExecuteInstruction::SPL_DISCRIMINATOR_SLICE)]
    pub fn execute(ctx: Context<Execute>, amount: u64) -> Result<()> {
        // Token-2022가 옮기는 중에만(누가 hook을 직접 불러 명부를 흔들지 못하게)
        {
            let info = ctx.accounts.source.to_account_info();
            let data = info.try_borrow_data()?;
            let state = StateWithExtensions::<RawAccount>::unpack(&data)?;
            let ext = state.get_extension::<TransferHookAccount>()?;
            require!(bool::from(ext.transferring), RegistryError::NotTransferring);
        }
        let src_key = ctx.accounts.source.key();
        let dst_key = ctx.accounts.destination.key();
        let acc = ctx.accounts.security.acc_per_token;
        let src = &mut ctx.accounts.holding_src;
        require_keys_eq!(src.token_account, src_key, RegistryError::HoldingMismatch);
        require!(!src.frozen, RegistryError::Frozen);
        if src_key == dst_key {
            return Ok(());
        }
        let next = src.balance.checked_sub(amount).ok_or(RegistryError::LedgerMismatch)?;
        src.set_balance(next, acc)?;
        let dst = &mut ctx.accounts.holding_dst;
        require_keys_eq!(dst.token_account, dst_key, RegistryError::HoldingMismatch);
        require!(!dst.frozen, RegistryError::Frozen);
        let next = dst.balance.checked_add(amount).ok_or(RegistryError::MathOverflow)?;
        dst.set_balance(next, acc)?;
        Ok(())
    }

    /// 배당 선언: 발행사(가게)가 (1개당 배당 × 발행량)의 KRW를 배당 금고에 넣는다. 그 순간의 보유량대로 나뉜다.
    pub fn declare_dividend(ctx: Context<DeclareDividend>, per_token: u64) -> Result<()> {
        require!(per_token > 0, RegistryError::ZeroAmount);
        let s = &mut ctx.accounts.security;
        require!(s.supply > 0, RegistryError::ZeroSupply);
        let amount = per_token.checked_mul(s.supply).ok_or(RegistryError::MathOverflow)?;
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.issuer_krw.to_account_info(),
                    to: ctx.accounts.dividend_vault.to_account_info(),
                    authority: ctx.accounts.issuer.to_account_info(),
                },
            ),
            amount,
        )?;
        s.acc_per_token = s.acc_per_token.checked_add(per_token).ok_or(RegistryError::MathOverflow)?;
        s.rounds = s.rounds.checked_add(1).ok_or(RegistryError::MathOverflow)?;
        s.declared_total = s.declared_total.checked_add(amount).ok_or(RegistryError::MathOverflow)?;
        emit!(DividendDeclared { mint: s.mint, round: s.rounds, per_token, supply: s.supply, amount });
        Ok(())
    }

    /// 배당 받기: 보유 계좌에 쌓인 몫을 받을 사람(보유자, 풀이면 유동성 공급자)의 KRW 계좌로. 누구나 부를 수 있다.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let s = &mut ctx.accounts.security;
        let h = &mut ctx.accounts.holding;
        h.accrue(s.acc_per_token)?;
        let amount = h.owed;
        require!(amount > 0, RegistryError::NothingToClaim);
        let mint = s.mint;
        let seeds: &[&[u8]] = &[SECURITY_SEED, mint.as_ref(), &[s.bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.dividend_vault.to_account_info(),
                    to: ctx.accounts.recipient_krw.to_account_info(),
                    authority: s.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        h.owed = 0;
        h.claimed = h.claimed.checked_add(amount).ok_or(RegistryError::MathOverflow)?;
        s.claimed_total = s.claimed_total.checked_add(amount).ok_or(RegistryError::MathOverflow)?;
        emit!(DividendClaimed {
            mint,
            token_account: h.token_account,
            beneficiary: h.beneficiary,
            recipient: ctx.accounts.recipient_krw.key(),
            balance: h.balance,
            amount,
        });
        Ok(())
    }
}

/// hook의 추가 계정 3개(모두 이 프로그램의 PDA). 인덱스: 0 보내는 토큰 계좌, 1 민트, 2 받는 토큰 계좌.
pub fn extra_metas() -> Result<Vec<ExtraAccountMeta>> {
    Ok(vec![
        ExtraAccountMeta::new_with_seeds(
            &[Seed::Literal { bytes: SECURITY_SEED.to_vec() }, Seed::AccountKey { index: 1 }],
            false,
            false,
        )?,
        ExtraAccountMeta::new_with_seeds(
            &[Seed::Literal { bytes: HOLDING_SEED.to_vec() }, Seed::AccountKey { index: 0 }],
            false,
            true,
        )?,
        ExtraAccountMeta::new_with_seeds(
            &[Seed::Literal { bytes: HOLDING_SEED.to_vec() }, Seed::AccountKey { index: 2 }],
            false,
            true,
        )?,
    ])
}

// ─── 계정 ────────────────────────────────────────────────────

/// `["registry"]`
#[account]
#[derive(InitSpace)]
pub struct RegistryConfig {
    /// 준법감시(KYC) 키
    pub authority: Pubkey,
    /// 배당에 쓰는 원화 스테이블코인(SPL Token, 소수 0자리)
    pub krw_mint: Pubkey,
    pub bump: u8,
}

/// `["investor", wallet]`
#[account]
#[derive(InitSpace)]
pub struct Investor {
    pub wallet: Pubkey,
    pub active: bool,
    /// 거래 장소(풀 PDA). 배당 받을 사람을 따로 정할 수 있다.
    pub venue: bool,
    pub approved_at: i64,
    pub bump: u8,
}

/// `["security", mint]`
#[account]
#[derive(InitSpace)]
pub struct Security {
    pub mint: Pubkey,
    /// 배당을 내는 발행사(가게)
    pub issuer: Pubkey,
    /// 명부의 발행량(record_mint로만 는다). 민트의 실제 발행량과 같다.
    pub supply: u64,
    /// 토큰 1개당 누적 배당(KRW)
    pub acc_per_token: u64,
    pub rounds: u16,
    pub declared_total: u64,
    pub claimed_total: u64,
    pub bump: u8,
    pub vault_bump: u8,
}

/// `["holding", token_account]` — 명부의 한 줄
#[account]
#[derive(InitSpace)]
pub struct Holding {
    pub mint: Pubkey,
    pub token_account: Pubkey,
    pub owner: Pubkey,
    /// 배당 받을 사람(보통 owner, 풀이면 유동성 공급자)
    pub beneficiary: Pubkey,
    pub venue: bool,
    pub frozen: bool,
    /// 명부상 보유량(토큰 계좌 잔액과 같다)
    pub balance: u64,
    /// balance × acc_per_token(마지막 확정 때)
    pub debt: u128,
    /// 확정됐지만 아직 안 받은 배당
    pub owed: u64,
    pub claimed: u64,
    pub bump: u8,
}

impl Holding {
    /// 지금까지의 배당 몫을 owed로 확정
    pub fn accrue(&mut self, acc: u64) -> Result<()> {
        let now = (self.balance as u128).checked_mul(acc as u128).ok_or(RegistryError::MathOverflow)?;
        let pending = now.checked_sub(self.debt).ok_or(RegistryError::MathOverflow)?;
        self.owed = self
            .owed
            .checked_add(u64::try_from(pending).map_err(|_| RegistryError::MathOverflow)?)
            .ok_or(RegistryError::MathOverflow)?;
        self.debt = now;
        Ok(())
    }

    /// 몫을 확정한 뒤 보유량을 바꾼다
    pub fn set_balance(&mut self, balance: u64, acc: u64) -> Result<()> {
        self.accrue(acc)?;
        self.balance = balance;
        self.debt = (balance as u128).checked_mul(acc as u128).ok_or(RegistryError::MathOverflow)?;
        Ok(())
    }
}

// ─── 명령의 계정 ──────────────────────────────────────────────

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(init, payer = payer, space = 8 + RegistryConfig::INIT_SPACE, seeds = [REGISTRY_SEED], bump)]
    pub config: Account<'info, RegistryConfig>,
    pub krw_mint: Account<'info, SplMint>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AuthorityOnly<'info> {
    pub authority: Signer<'info>,
    #[account(mut, seeds = [REGISTRY_SEED], bump = config.bump, has_one = authority @ RegistryError::Unauthorized)]
    pub config: Account<'info, RegistryConfig>,
}

#[derive(Accounts)]
pub struct ApproveInvestor<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub authority: Signer<'info>,
    #[account(seeds = [REGISTRY_SEED], bump = config.bump, has_one = authority @ RegistryError::Unauthorized)]
    pub config: Account<'info, RegistryConfig>,
    /// CHECK: KYC를 마친 지갑(또는 풀 PDA). 주소만 쓴다.
    pub wallet: UncheckedAccount<'info>,
    #[account(
        init,
        payer = payer,
        space = 8 + Investor::INIT_SPACE,
        seeds = [INVESTOR_SEED, wallet.key().as_ref()],
        bump
    )]
    pub investor: Account<'info, Investor>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetInvestorActive<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [REGISTRY_SEED], bump = config.bump, has_one = authority @ RegistryError::Unauthorized)]
    pub config: Account<'info, RegistryConfig>,
    #[account(mut, seeds = [INVESTOR_SEED, investor.wallet.as_ref()], bump = investor.bump)]
    pub investor: Account<'info, Investor>,
}

#[derive(Accounts)]
pub struct RegisterSecurity<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub mint_authority: Signer<'info>,
    #[account(seeds = [REGISTRY_SEED], bump = config.bump)]
    pub config: Box<Account<'info, RegistryConfig>>,
    #[account(mint::token_program = token_2022_program)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(address = config.krw_mint @ RegistryError::InvalidMint)]
    pub krw_mint: Box<Account<'info, SplMint>>,
    #[account(
        init,
        payer = payer,
        space = 8 + Security::INIT_SPACE,
        seeds = [SECURITY_SEED, mint.key().as_ref()],
        bump
    )]
    pub security: Box<Account<'info, Security>>,
    #[account(
        init,
        payer = payer,
        seeds = [DIVIDEND_VAULT_SEED, security.key().as_ref()],
        bump,
        token::mint = krw_mint,
        token::authority = security,
        token::token_program = token_program,
    )]
    pub dividend_vault: Box<Account<'info, SplTokenAccount>>,
    /// CHECK: hook 표준의 추가 계정 목록. 여기서 만들고 채운다.
    #[account(
        init,
        payer = payer,
        space = ExtraAccountMetaList::size_of(3).unwrap(),
        seeds = [EXTRA_METAS_SEED, mint.key().as_ref()],
        bump
    )]
    pub extra_account_meta_list: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    /// CHECK: Token-2022 프로그램 주소만 확인
    #[account(address = anchor_spl::token_2022::ID)]
    pub token_2022_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OpenHolding<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [INVESTOR_SEED, investor.wallet.as_ref()], bump = investor.bump)]
    pub investor: Box<Account<'info, Investor>>,
    #[account(seeds = [SECURITY_SEED, security.mint.as_ref()], bump = security.bump)]
    pub security: Box<Account<'info, Security>>,
    #[account(
        constraint = token_account.mint == security.mint @ RegistryError::InvalidMint,
        constraint = token_account.owner == investor.wallet @ RegistryError::InvalidOwner,
    )]
    pub token_account: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init,
        payer = payer,
        space = 8 + Holding::INIT_SPACE,
        seeds = [HOLDING_SEED, token_account.key().as_ref()],
        bump
    )]
    pub holding: Box<Account<'info, Holding>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct HoldingAdmin<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [REGISTRY_SEED], bump = config.bump, has_one = authority @ RegistryError::Unauthorized)]
    pub config: Account<'info, RegistryConfig>,
    #[account(mut, seeds = [HOLDING_SEED, holding.token_account.as_ref()], bump = holding.bump)]
    pub holding: Account<'info, Holding>,
}

#[derive(Accounts)]
pub struct RecordMint<'info> {
    pub mint_authority: Signer<'info>,
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut, seeds = [SECURITY_SEED, mint.key().as_ref()], bump = security.bump)]
    pub security: Box<Account<'info, Security>>,
    #[account(
        mut,
        seeds = [HOLDING_SEED, holding.token_account.as_ref()],
        bump = holding.bump,
        constraint = holding.mint == mint.key() @ RegistryError::InvalidMint,
    )]
    pub holding: Box<Account<'info, Holding>>,
}

/// Transfer hook 표준 계정 순서: 보내는 계좌, 민트, 받는 계좌, 권한자, 추가 계정 목록, (추가 계정 3개)
#[derive(Accounts)]
pub struct Execute<'info> {
    #[account(token::mint = mint)]
    pub source: Box<InterfaceAccount<'info, TokenAccount>>,
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(token::mint = mint)]
    pub destination: Box<InterfaceAccount<'info, TokenAccount>>,
    /// CHECK: 보내는 계좌의 주인 또는 위임자(Token-2022가 이미 확인)
    pub owner: UncheckedAccount<'info>,
    /// CHECK: 주소만 확인
    #[account(seeds = [EXTRA_METAS_SEED, mint.key().as_ref()], bump)]
    pub extra_account_meta_list: UncheckedAccount<'info>,
    #[account(seeds = [SECURITY_SEED, mint.key().as_ref()], bump = security.bump)]
    pub security: Box<Account<'info, Security>>,
    #[account(mut, seeds = [HOLDING_SEED, source.key().as_ref()], bump = holding_src.bump)]
    pub holding_src: Box<Account<'info, Holding>>,
    #[account(mut, dup, seeds = [HOLDING_SEED, destination.key().as_ref()], bump = holding_dst.bump)]
    pub holding_dst: Box<Account<'info, Holding>>,
}

#[derive(Accounts)]
pub struct DeclareDividend<'info> {
    pub issuer: Signer<'info>,
    #[account(
        mut,
        seeds = [SECURITY_SEED, security.mint.as_ref()],
        bump = security.bump,
        has_one = issuer @ RegistryError::Unauthorized,
    )]
    pub security: Box<Account<'info, Security>>,
    #[account(mut, seeds = [DIVIDEND_VAULT_SEED, security.key().as_ref()], bump = security.vault_bump)]
    pub dividend_vault: Box<Account<'info, SplTokenAccount>>,
    #[account(
        mut,
        constraint = issuer_krw.owner == issuer.key() @ RegistryError::InvalidOwner,
        constraint = issuer_krw.mint == dividend_vault.mint @ RegistryError::InvalidMint,
    )]
    pub issuer_krw: Box<Account<'info, SplTokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut, seeds = [SECURITY_SEED, security.mint.as_ref()], bump = security.bump)]
    pub security: Box<Account<'info, Security>>,
    #[account(
        mut,
        seeds = [HOLDING_SEED, holding.token_account.as_ref()],
        bump = holding.bump,
        constraint = holding.mint == security.mint @ RegistryError::InvalidMint,
    )]
    pub holding: Box<Account<'info, Holding>>,
    #[account(mut, seeds = [DIVIDEND_VAULT_SEED, security.key().as_ref()], bump = security.vault_bump)]
    pub dividend_vault: Box<Account<'info, SplTokenAccount>>,
    #[account(
        mut,
        constraint = recipient_krw.owner == holding.beneficiary @ RegistryError::InvalidRecipient,
        constraint = recipient_krw.mint == dividend_vault.mint @ RegistryError::InvalidMint,
    )]
    pub recipient_krw: Box<Account<'info, SplTokenAccount>>,
    pub token_program: Program<'info, Token>,
}

// ─── 이벤트 ──────────────────────────────────────────────────

#[event]
pub struct InvestorApproved {
    pub wallet: Pubkey,
    pub venue: bool,
}

#[event]
pub struct SecurityRegistered {
    pub mint: Pubkey,
    pub issuer: Pubkey,
}

#[event]
pub struct HoldingOpened {
    pub mint: Pubkey,
    pub token_account: Pubkey,
    pub owner: Pubkey,
}

#[event]
pub struct DividendDeclared {
    pub mint: Pubkey,
    pub round: u16,
    pub per_token: u64,
    pub supply: u64,
    pub amount: u64,
}

#[event]
pub struct DividendClaimed {
    pub mint: Pubkey,
    pub token_account: Pubkey,
    pub beneficiary: Pubkey,
    pub recipient: Pubkey,
    pub balance: u64,
    pub amount: u64,
}

/// 6000부터 이 순서(바꾸지 않는다)
#[error_code]
pub enum RegistryError {
    #[msg("Signer is not the registry authority or the issuer")]
    Unauthorized, // 6000
    #[msg("Signer is not the mint authority")]
    NotMintAuthority, // 6001
    #[msg("Mint must be Token-2022, zero decimals, zero supply, with this program as transfer hook")]
    InvalidMint, // 6002
    #[msg("Token account owner does not match")]
    InvalidOwner, // 6003
    #[msg("Investor is not approved (KYC)")]
    NotApproved, // 6004
    #[msg("Token account must be empty when its holding is opened")]
    NotEmpty, // 6005
    #[msg("Only a venue holding can have a separate beneficiary")]
    NotVenue, // 6006
    #[msg("Holding is frozen")]
    Frozen, // 6007
    #[msg("Hook called outside a token transfer")]
    NotTransferring, // 6008
    #[msg("Holding does not belong to this token account")]
    HoldingMismatch, // 6009
    #[msg("Ledger balance is lower than the transfer")]
    LedgerMismatch, // 6010
    #[msg("Mint supply does not match the registry")]
    SupplyMismatch, // 6011
    #[msg("Amount must be greater than zero")]
    ZeroAmount, // 6012
    #[msg("Security has no supply")]
    ZeroSupply, // 6013
    #[msg("Nothing to claim")]
    NothingToClaim, // 6014
    #[msg("Recipient is not the holding's beneficiary")]
    InvalidRecipient, // 6015
    #[msg("Arithmetic overflow")]
    MathOverflow, // 6016
}

#[cfg(test)]
mod tests {
    use super::*;

    fn holding(balance: u64) -> Holding {
        Holding {
            mint: Pubkey::default(),
            token_account: Pubkey::default(),
            owner: Pubkey::default(),
            beneficiary: Pubkey::default(),
            venue: false,
            frozen: false,
            balance,
            debt: 0,
            owed: 0,
            claimed: 0,
            bump: 0,
        }
    }

    #[test]
    fn dividend_follows_balance_at_declaration() {
        // A 20개, B 0개. 배당 100원 선언 뒤 A가 B에게 20개를 넘겨도 A가 2,000원, B는 0원
        let mut acc = 0u64;
        let (mut a, mut b) = (holding(20), holding(0));
        acc += 100;
        a.set_balance(0, acc).unwrap();
        b.set_balance(20, acc).unwrap();
        a.accrue(acc).unwrap();
        b.accrue(acc).unwrap();
        assert_eq!((a.owed, b.owed), (2_000, 0));
        // 다음 배당(50원)은 B가 받는다
        acc += 50;
        a.accrue(acc).unwrap();
        b.accrue(acc).unwrap();
        assert_eq!((a.owed, b.owed), (2_000, 1_000));
    }

    #[test]
    fn accrue_is_idempotent_and_minting_does_not_earn_past_dividends() {
        let mut acc = 0u64;
        let mut h = holding(0);
        acc += 100; // 발행 전 배당
        h.set_balance(1_000, acc).unwrap(); // 그 뒤 1,000개 발행
        h.accrue(acc).unwrap();
        h.accrue(acc).unwrap();
        assert_eq!(h.owed, 0);
        acc += 7;
        h.accrue(acc).unwrap();
        h.accrue(acc).unwrap();
        assert_eq!(h.owed, 7_000);
    }

    #[test]
    fn sum_of_owed_equals_declared_total() {
        // 발행량 100,000을 여러 보유자에게 나누고 옮겨도, 받을 몫의 합 = 1개당 배당 × 발행량
        let mut acc = 0u64;
        let mut hs: Vec<Holding> = [90_000u64, 7_000, 2_980, 20].iter().map(|&b| holding(b)).collect();
        acc += 100;
        // 1,229개가 0번에서 3번으로
        let (from, to) = (hs[0].balance - 1_229, hs[3].balance + 1_229);
        hs[0].set_balance(from, acc).unwrap();
        hs[3].set_balance(to, acc).unwrap();
        let total: u64 = hs.iter_mut().map(|h| { h.accrue(acc).unwrap(); h.owed }).sum();
        assert_eq!(total, 100 * 100_000);
    }
}
