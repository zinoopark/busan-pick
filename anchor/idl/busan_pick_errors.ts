
export const BusanPickErrorCode = {
  Unauthorized: 6000,
  InvalidParams: 6001,
  InvalidShareMint: 6002,
  InvalidMint: 6003,
  InvalidOwner: 6004,
  ZeroAmount: 6005,
  MathOverflow: 6006,
  InvalidPhase: 6007,
  SubscriptionClosed: 6008,
  NotEligible: 6009,
  InvalidSubscription: 6010,
  AlreadySettled: 6011,
  NotAllSettled: 6012,
  InsufficientEscrow: 6013,
  SameMint: 6014,
  InsufficientLiquidity: 6015,
  SlippageExceeded: 6016,
  ZeroOutput: 6017,
  InvariantViolated: 6018,
  InvalidPool: 6019,
  InvalidRecipient: 6020,
  NothingToPay: 6021,
  ZeroSupply: 6022,
  DividendOverpaid: 6023
};

export type BusanPickErrorName = keyof typeof BusanPickErrorCode;
