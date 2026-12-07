use anchor_lang::prelude::*;

/// Custom error codes start at 6000 in this order (do not reorder; clients match on them).
#[error_code]
pub enum BusanPickError {
    #[msg("Signer is not the configured admin")]
    Unauthorized, // 6000
    #[msg("Invalid parameters")]
    InvalidParams, // 6001
    #[msg("Share mint must have the ITO PDA as mint authority, zero supply and zero decimals")]
    InvalidShareMint, // 6002
    #[msg("Token account mint does not match")]
    InvalidMint, // 6003
    #[msg("Token account owner does not match")]
    InvalidOwner, // 6004
    #[msg("Amount must be greater than zero")]
    ZeroAmount, // 6005
    #[msg("Arithmetic overflow")]
    MathOverflow, // 6006
    #[msg("Not allowed in the current ITO phase")]
    InvalidPhase, // 6007
    #[msg("Subscription period is closed")]
    SubscriptionClosed, // 6008
    #[msg("Wallet is not eligible for the priority subscription")]
    NotEligible, // 6009
    #[msg("Subscription does not belong to this ITO")]
    InvalidSubscription, // 6010
    #[msg("Subscription is already settled")]
    AlreadySettled, // 6011
    #[msg("All subscriptions must be settled before listing")]
    NotAllSettled, // 6012
    #[msg("Escrow balance is insufficient")]
    InsufficientEscrow, // 6013
    #[msg("Share mint and KRW mint must differ")]
    SameMint, // 6014
    #[msg("Pool reserves are insufficient")]
    InsufficientLiquidity, // 6015
    #[msg("Slippage limit exceeded")]
    SlippageExceeded, // 6016
    #[msg("Swap output would be zero")]
    ZeroOutput, // 6017
    #[msg("Constant product invariant violated")]
    InvariantViolated, // 6018
    #[msg("Pool account is required for the pool vault and must match it")]
    InvalidPool, // 6019
    #[msg("Recipient KRW account owner is not entitled to this dividend")]
    InvalidRecipient, // 6020
    #[msg("Holder account has no tokens to be paid")]
    NothingToPay, // 6021
    #[msg("Share mint supply is zero")]
    ZeroSupply, // 6022
    #[msg("Dividend payments would exceed the funded amount")]
    DividendOverpaid, // 6023
}
