//! 부산픽 발행(busan_ito): 가게 토큰증권의 공모(ITO)와 발행(STO).
//! 우선·일반 청약, 청약금 에스크로, 넘치면 비례 배정, 80% 미만이면 취소와 전액 환불,
//! 배정한 만큼 토큰 발행(ITO PDA만 민트 권한), 상장 때 대금 나누기.
//!
//! - 가게 토큰은 Token-2022 민트이고 transfer hook이 명부(busan_registry)다: KYC된 투자자끼리만 오간다.
//!   발행할 때마다 명부에 기록(record_mint)해 배당 몫이 맞게 한다.
//! - 관리 명령(공고, 우선 청약 대상, 기간 마감, 상장, 설정)은 관리자 셋 중 둘이 함께 서명해야 한다.
//! - 마감 예정 시각 + 7일이 지나도 기간이 열려 있으면 누구나 취소해 청약금을 돌려받게 할 수 있다(expire).
//! - 시장(busan_market)과 배당(busan_registry)은 다른 프로그램이다.
//!
//! 모든 수량은 정수다(KRW와 가게 토큰 모두 소수 0자리).
#![allow(unexpected_cfgs)]

pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod math;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use error::*;
pub use events::*;
pub use instructions::*;
pub use state::*;

declare_id!("Hh8b1UqbNRjtiWBLD88m3qEwAJ8fFtvcA8KWAXtCnSfb");

#[program]
pub mod busan_ito {
    use super::*;

    /// 설정을 만든다(관리자 셋과 필요한 서명 수, KRW 민트). 배포한 키가 한 번 부른다.
    pub fn initialize(
        ctx: Context<Initialize>,
        admins: [Pubkey; ADMIN_COUNT],
        threshold: u8,
        krw_mint: Pubkey,
    ) -> Result<()> {
        crate::instructions::initialize::handle_initialize(ctx, admins, threshold, krw_mint)
    }

    /// 관리자 정족수: 관리자 셋과 서명 수, KRW 민트를 바꾼다.
    pub fn update_config<'info>(
        ctx: Context<'info, UpdateConfig<'info>>,
        admins: [Pubkey; ADMIN_COUNT],
        threshold: u8,
        krw_mint: Pubkey,
    ) -> Result<()> {
        crate::instructions::update_config::handle_update_config(ctx, admins, threshold, krw_mint)
    }

    /// 관리자 정족수: ITO 공고(우선 청약 기간). 가게 토큰 민트의 권한이 이미 ITO PDA여야 하고, 명부에 증권으로 등록한다.
    pub fn create_ito<'info>(
        ctx: Context<'info, CreateIto<'info>>,
        params: CreateItoParams,
    ) -> Result<()> {
        crate::instructions::create_ito::handle_create_ito(ctx, params)
    }

    /// 관리자 정족수: 우선 청약 대상(공고 전에 좋아요를 누른 관광객) 지정.
    pub fn grant_priority<'info>(ctx: Context<'info, GrantPriority<'info>>) -> Result<()> {
        crate::instructions::grant_priority::handle_grant_priority(ctx)
    }

    /// 청약자(+ 수수료 내는 서버): 수량 × 공모가의 KRW를 에스크로에. KYC된 투자자(명부에 보유 계좌)만.
    pub fn subscribe(ctx: Context<Subscribe>, qty: u64) -> Result<()> {
        crate::instructions::subscribe::handle_subscribe(ctx, qty)
    }

    /// 관리자 정족수: 우선 → 일반 → 배정(80% 이상) 또는 취소.
    pub fn advance<'info>(ctx: Context<'info, Advance<'info>>) -> Result<()> {
        crate::instructions::advance::handle_advance(ctx)
    }

    /// 누구나: 마감 예정 시각 + 7일이 지나도 기간이 열려 있으면 취소(그 뒤 settle이 전액 환불).
    pub fn expire(ctx: Context<Expire>) -> Result<()> {
        crate::instructions::expire::handle_expire(ctx)
    }

    /// 누구나(청약 하나씩): 배정한 만큼 토큰 발행 + 명부 기록, 나머지 환불(취소면 전액 환불).
    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        crate::instructions::settle::handle_settle(ctx)
    }

    /// 관리자 정족수: 모두 배정한 뒤 유동성 몫 발행(공급자에게)과 대금 나누기(유동성 몫 KRW는 공급자, 나머지는 가게).
    pub fn list<'info>(ctx: Context<'info, List<'info>>) -> Result<()> {
        crate::instructions::list::handle_list(ctx)
    }
}
