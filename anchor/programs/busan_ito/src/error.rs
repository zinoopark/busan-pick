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
    #[msg("Subscriber is not a KYC-approved investor with an open holding")]
    NotKyc, // 6015
    #[msg("Refund deadline has not passed")]
    DeadlineNotPassed, // 6016
    #[msg("Admins must be distinct and threshold between 1 and the admin count")]
    InvalidAdmins, // 6017
}
