//! Pure integer math (u128 intermediates, checked). Shared by the program and the tests.

use anchor_lang::prelude::*;

use crate::error::BusanPickError;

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

}
