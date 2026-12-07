//! Pure integer math (u128 intermediates, checked). Shared by the program and the tests.

use anchor_lang::prelude::*;

use crate::{
    constants::{SWAP_FEE_DENOMINATOR, SWAP_FEE_NUMERATOR},
    error::BusanPickError,
};

fn overflow() -> anchor_lang::error::Error {
    error!(BusanPickError::MathOverflow)
}

fn to_u64(v: u128) -> Result<u64> {
    u64::try_from(v).map_err(|_| overflow())
}

/// Pro-rata allocation for one subscription:
/// `if total_req <= cap { req } else { floor(req * cap / total_req) }`.
pub fn alloc(req: u64, total_req: u64, cap: u64) -> Result<u64> {
    if total_req <= cap {
        return Ok(req);
    }
    // total_req > cap >= 0, so the divisor is at least 1.
    let v = (req as u128)
        .checked_mul(cap as u128)
        .ok_or_else(overflow)?
        / (total_req as u128);
    to_u64(v)
}

/// `a * b` in u64 (e.g. quantity * price), failing on overflow.
pub fn mul(a: u64, b: u64) -> Result<u64> {
    a.checked_mul(b).ok_or_else(overflow)
}

/// Exact-in swap output (Uniswap V2 `getAmountOut`):
/// `out = in*997*R_out / (R_in*1000 + in*997)`.
pub fn amount_out_exact_in(amount_in: u64, reserve_in: u64, reserve_out: u64) -> Result<u64> {
    require!(
        reserve_in > 0 && reserve_out > 0,
        BusanPickError::InsufficientLiquidity
    );
    let in_with_fee = (amount_in as u128)
        .checked_mul(SWAP_FEE_NUMERATOR as u128)
        .ok_or_else(overflow)?;
    let numerator = in_with_fee
        .checked_mul(reserve_out as u128)
        .ok_or_else(overflow)?;
    let denominator = (reserve_in as u128)
        .checked_mul(SWAP_FEE_DENOMINATOR as u128)
        .and_then(|v| v.checked_add(in_with_fee))
        .ok_or_else(overflow)?;
    to_u64(numerator / denominator)
}

/// Exact-out swap input (Uniswap V2 `getAmountIn`):
/// `in = R_in*out*1000 / ((R_out-out)*997) + 1`, requires `out < R_out`.
pub fn amount_in_exact_out(amount_out: u64, reserve_in: u64, reserve_out: u64) -> Result<u64> {
    require!(
        reserve_in > 0 && reserve_out > 0,
        BusanPickError::InsufficientLiquidity
    );
    require!(
        amount_out < reserve_out,
        BusanPickError::InsufficientLiquidity
    );
    let numerator = (reserve_in as u128)
        .checked_mul(amount_out as u128)
        .and_then(|v| v.checked_mul(SWAP_FEE_DENOMINATOR as u128))
        .ok_or_else(overflow)?;
    let denominator = ((reserve_out - amount_out) as u128)
        .checked_mul(SWAP_FEE_NUMERATOR as u128)
        .ok_or_else(overflow)?;
    to_u64(numerator / denominator + 1)
}

/// True when `(R_in + in) * (R_out - out) >= R_in * R_out`.
pub fn k_not_decreased(
    reserve_in: u64,
    reserve_out: u64,
    amount_in: u64,
    amount_out: u64,
) -> Result<bool> {
    let k_before = (reserve_in as u128)
        .checked_mul(reserve_out as u128)
        .ok_or_else(overflow)?;
    let new_in = (reserve_in as u128)
        .checked_add(amount_in as u128)
        .ok_or_else(overflow)?;
    let new_out = (reserve_out as u128)
        .checked_sub(amount_out as u128)
        .ok_or_else(overflow)?;
    let k_after = new_in.checked_mul(new_out).ok_or_else(overflow)?;
    Ok(k_after >= k_before)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alloc_under_cap_gets_full_request() {
        assert_eq!(alloc(20, 18_000, 18_000).unwrap(), 20);
        assert_eq!(alloc(7_200, 72_000, 72_000).unwrap(), 7_200);
        assert_eq!(alloc(10_000, 10_000, 18_000).unwrap(), 10_000);
    }

    #[test]
    fn alloc_over_cap_is_pro_rata_floor() {
        // 36,000 requested against an 18,000 cap: everyone gets floor(half).
        assert_eq!(alloc(12_001, 36_000, 18_000).unwrap(), 6_000);
        assert_eq!(alloc(12_000, 36_000, 18_000).unwrap(), 6_000);
        assert_eq!(alloc(11_999, 36_000, 18_000).unwrap(), 5_999);
        // cap 0 means nothing is allocated.
        assert_eq!(alloc(5, 10, 0).unwrap(), 0);
    }

    #[test]
    fn demo_buy_of_1229_tokens_moves_price_to_about_13000() {
        let (r_share, r_krw) = (10_000u64, 100_000_000u64);
        let paid = amount_in_exact_out(1_229, r_krw, r_share).unwrap();
        assert_eq!(paid, 14_054_249);
        let price = (r_krw + paid) as f64 / (r_share - 1_229) as f64;
        assert!(price > 12_950.0 && price < 13_050.0, "price {price}");
    }

    #[test]
    fn exact_out_never_undercharges_and_exact_in_never_overpays() {
        // Deterministic pseudo-random walk over reserves and trade sizes.
        let mut seed: u64 = 0x9E37_79B9_7F4A_7C15;
        let mut next = |m: u64| {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            seed % m
        };
        for _ in 0..20_000 {
            let r_in = 1 + next(1_000_000_000);
            let r_out = 2 + next(1_000_000);
            let amount_in = 1 + next(r_in);
            let out = amount_out_exact_in(amount_in, r_in, r_out).unwrap();
            assert!(out < r_out);
            assert!(k_not_decreased(r_in, r_out, amount_in, out).unwrap());

            let want = 1 + next(r_out - 1);
            let need = amount_in_exact_out(want, r_in, r_out).unwrap();
            assert!(k_not_decreased(r_in, r_out, need, want).unwrap());
            // Paying `need` exact-in must yield at least `want`.
            assert!(amount_out_exact_in(need, r_in, r_out).unwrap() >= want);
        }
    }

    #[test]
    fn exact_out_rejects_draining_the_pool() {
        assert!(amount_in_exact_out(10, 1_000, 10).is_err());
        assert!(amount_in_exact_out(11, 1_000, 10).is_err());
        assert!(amount_out_exact_in(1, 0, 10).is_err());
    }
}
