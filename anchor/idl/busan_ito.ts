/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/busan_ito.json`.
 */
export type BusanIto = {
  "address": "Hh8b1UqbNRjtiWBLD88m3qEwAJ8fFtvcA8KWAXtCnSfb",
  "metadata": {
    "name": "busanIto",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Busan Pick issuance: ITO escrow with priority/general subscription, pro-rata allocation and STO issuance of KYC-restricted Token-2022 shares (2-of-3 admin quorum, deadline refund)"
  },
  "instructions": [
    {
      "name": "advance",
      "docs": [
        "관리자 정족수: 우선 → 일반 → 배정(80% 이상) 또는 취소."
      ],
      "discriminator": [
        7,
        56,
        108,
        201,
        36,
        20,
        57,
        89
      ],
      "accounts": [
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "ito",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "createIto",
      "docs": [
        "관리자 정족수: ITO 공고(우선 청약 기간). 가게 토큰 민트의 권한이 이미 ITO PDA여야 하고, 명부에 증권으로 등록한다."
      ],
      "discriminator": [
        149,
        92,
        139,
        181,
        203,
        45,
        87,
        33
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "krwMint",
          "relations": [
            "config"
          ]
        },
        {
          "name": "shareMint",
          "docs": [
            "Token-2022 mint (transfer hook = registry) whose mint authority was handed to the ito PDA."
          ],
          "writable": true
        },
        {
          "name": "ito",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  116,
                  111
                ]
              },
              {
                "kind": "account",
                "path": "shareMint"
              }
            ]
          }
        },
        {
          "name": "escrow",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  115,
                  99,
                  114,
                  111,
                  119
                ]
              },
              {
                "kind": "account",
                "path": "ito"
              }
            ]
          }
        },
        {
          "name": "registryConfig"
        },
        {
          "name": "security",
          "writable": true
        },
        {
          "name": "dividendVault",
          "writable": true
        },
        {
          "name": "extraAccountMetaList",
          "writable": true
        },
        {
          "name": "registryProgram",
          "address": "H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "token2022Program",
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "createItoParams"
            }
          }
        }
      ]
    },
    {
      "name": "expire",
      "docs": [
        "누구나: 마감 예정 시각 + 7일이 지나도 기간이 열려 있으면 취소(그 뒤 settle이 전액 환불)."
      ],
      "discriminator": [
        243,
        83,
        205,
        58,
        57,
        201,
        247,
        146
      ],
      "accounts": [
        {
          "name": "ito",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "grantPriority",
      "docs": [
        "관리자 정족수: 우선 청약 대상(공고 전에 좋아요를 누른 관광객) 지정."
      ],
      "discriminator": [
        126,
        253,
        64,
        34,
        84,
        44,
        168,
        158
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "ito"
        },
        {
          "name": "wallet"
        },
        {
          "name": "eligibility",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  108,
                  105,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "ito"
              },
              {
                "kind": "account",
                "path": "wallet"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "initialize",
      "docs": [
        "설정을 만든다(관리자 셋과 필요한 서명 수, KRW 민트). 배포한 키가 한 번 부른다."
      ],
      "discriminator": [
        175,
        175,
        109,
        31,
        13,
        152,
        155,
        237
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "admins",
          "type": {
            "array": [
              "pubkey",
              3
            ]
          }
        },
        {
          "name": "threshold",
          "type": "u8"
        },
        {
          "name": "krwMint",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "list",
      "docs": [
        "관리자 정족수: 모두 배정한 뒤 유동성 몫 발행(공급자에게)과 대금 나누기(유동성 몫 KRW는 공급자, 나머지는 가게)."
      ],
      "discriminator": [
        54,
        174,
        193,
        67,
        17,
        41,
        132,
        38
      ],
      "accounts": [
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "ito",
          "writable": true
        },
        {
          "name": "shareMint",
          "writable": true,
          "relations": [
            "ito"
          ]
        },
        {
          "name": "escrow",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  115,
                  99,
                  114,
                  111,
                  119
                ]
              },
              {
                "kind": "account",
                "path": "ito"
              }
            ]
          }
        },
        {
          "name": "lpProviderShare",
          "writable": true
        },
        {
          "name": "lpProviderKrw",
          "writable": true
        },
        {
          "name": "shopKrw",
          "writable": true
        },
        {
          "name": "security",
          "writable": true
        },
        {
          "name": "lpHolding",
          "writable": true
        },
        {
          "name": "registryProgram",
          "address": "H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "token2022Program",
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        }
      ],
      "args": []
    },
    {
      "name": "settle",
      "docs": [
        "누구나(청약 하나씩): 배정한 만큼 토큰 발행 + 명부 기록, 나머지 환불(취소면 전액 환불)."
      ],
      "discriminator": [
        175,
        42,
        185,
        87,
        144,
        131,
        102,
        212
      ],
      "accounts": [
        {
          "name": "ito",
          "writable": true,
          "relations": [
            "subscription"
          ]
        },
        {
          "name": "subscription",
          "writable": true
        },
        {
          "name": "subscriberKrw",
          "writable": true
        },
        {
          "name": "subscriberShare",
          "writable": true
        },
        {
          "name": "escrow",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  115,
                  99,
                  114,
                  111,
                  119
                ]
              },
              {
                "kind": "account",
                "path": "ito"
              }
            ]
          }
        },
        {
          "name": "shareMint",
          "writable": true,
          "relations": [
            "ito"
          ]
        },
        {
          "name": "security",
          "writable": true
        },
        {
          "name": "holding",
          "writable": true
        },
        {
          "name": "registryProgram",
          "address": "H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "token2022Program",
          "address": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
        }
      ],
      "args": []
    },
    {
      "name": "subscribe",
      "docs": [
        "청약자(+ 수수료 내는 서버): 수량 × 공모가의 KRW를 에스크로에. KYC된 투자자(명부에 보유 계좌)만."
      ],
      "discriminator": [
        254,
        28,
        191,
        138,
        156,
        179,
        183,
        53
      ],
      "accounts": [
        {
          "name": "feePayer",
          "docs": [
            "Pays rent and fees (the server); subscribers hold no SOL."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "subscriber",
          "signer": true
        },
        {
          "name": "ito",
          "writable": true
        },
        {
          "name": "eligibility",
          "docs": [
            "Required in the priority period: PDA `[\"elig\", ito, subscriber]`."
          ],
          "optional": true
        },
        {
          "name": "subscription",
          "docs": [
            "PDA `[\"sub\", ito, subscriber, [ito.phase as u8]]` (Priority=0, General=1).",
            "Not auto-resolvable from the IDL; derive it on the client."
          ],
          "writable": true
        },
        {
          "name": "subscriberKrw",
          "writable": true
        },
        {
          "name": "escrow",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  115,
                  99,
                  114,
                  111,
                  119
                ]
              },
              {
                "kind": "account",
                "path": "ito"
              }
            ]
          }
        },
        {
          "name": "investor",
          "docs": [
            "명부의 투자자(KYC): 활성이어야 한다"
          ]
        },
        {
          "name": "holding",
          "docs": [
            "명부의 보유 계좌: 이 가게 토큰을 받을 계좌가 열려 있고 동결되지 않아야 한다(배정 때 여기로 발행)"
          ]
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "qty",
          "type": "u64"
        }
      ]
    },
    {
      "name": "updateConfig",
      "docs": [
        "관리자 정족수: 관리자 셋과 서명 수, KRW 민트를 바꾼다."
      ],
      "discriminator": [
        29,
        158,
        252,
        191,
        10,
        83,
        219,
        99
      ],
      "accounts": [
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "admins",
          "type": {
            "array": [
              "pubkey",
              3
            ]
          }
        },
        {
          "name": "threshold",
          "type": "u8"
        },
        {
          "name": "krwMint",
          "type": "pubkey"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "eligibility",
      "discriminator": [
        53,
        74,
        180,
        116,
        197,
        25,
        67,
        67
      ]
    },
    {
      "name": "ito",
      "discriminator": [
        213,
        127,
        87,
        101,
        177,
        15,
        6,
        139
      ]
    },
    {
      "name": "subscription",
      "discriminator": [
        64,
        7,
        26,
        135,
        102,
        132,
        98,
        33
      ]
    }
  ],
  "events": [
    {
      "name": "itoCreated",
      "discriminator": [
        130,
        228,
        148,
        59,
        102,
        104,
        144,
        78
      ]
    },
    {
      "name": "itoExpired",
      "discriminator": [
        94,
        44,
        201,
        40,
        38,
        208,
        83,
        241
      ]
    },
    {
      "name": "itoListed",
      "discriminator": [
        188,
        190,
        42,
        178,
        96,
        38,
        211,
        58
      ]
    },
    {
      "name": "phaseAdvanced",
      "discriminator": [
        123,
        52,
        118,
        23,
        154,
        234,
        206,
        41
      ]
    },
    {
      "name": "settled",
      "discriminator": [
        232,
        210,
        40,
        17,
        142,
        124,
        145,
        238
      ]
    },
    {
      "name": "subscribed",
      "discriminator": [
        135,
        59,
        105,
        76,
        190,
        236,
        138,
        228
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "unauthorized",
      "msg": "Signer is not the configured admin"
    },
    {
      "code": 6001,
      "name": "invalidParams",
      "msg": "Invalid parameters"
    },
    {
      "code": 6002,
      "name": "invalidShareMint",
      "msg": "Share mint must have the ITO PDA as mint authority, zero supply and zero decimals"
    },
    {
      "code": 6003,
      "name": "invalidMint",
      "msg": "Token account mint does not match"
    },
    {
      "code": 6004,
      "name": "invalidOwner",
      "msg": "Token account owner does not match"
    },
    {
      "code": 6005,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6006,
      "name": "mathOverflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6007,
      "name": "invalidPhase",
      "msg": "Not allowed in the current ITO phase"
    },
    {
      "code": 6008,
      "name": "subscriptionClosed",
      "msg": "Subscription period is closed"
    },
    {
      "code": 6009,
      "name": "notEligible",
      "msg": "Wallet is not eligible for the priority subscription"
    },
    {
      "code": 6010,
      "name": "invalidSubscription",
      "msg": "Subscription does not belong to this ITO"
    },
    {
      "code": 6011,
      "name": "alreadySettled",
      "msg": "Subscription is already settled"
    },
    {
      "code": 6012,
      "name": "notAllSettled",
      "msg": "All subscriptions must be settled before listing"
    },
    {
      "code": 6013,
      "name": "insufficientEscrow",
      "msg": "Escrow balance is insufficient"
    },
    {
      "code": 6014,
      "name": "sameMint",
      "msg": "Share mint and KRW mint must differ"
    },
    {
      "code": 6015,
      "name": "notKyc",
      "msg": "Subscriber is not a KYC-approved investor with an open holding"
    },
    {
      "code": 6016,
      "name": "deadlineNotPassed",
      "msg": "Refund deadline has not passed"
    },
    {
      "code": 6017,
      "name": "invalidAdmins",
      "msg": "Admins must be distinct and threshold between 1 and the admin count"
    }
  ],
  "types": [
    {
      "name": "config",
      "docs": [
        "Global settings. PDA `[\"config\"]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admins",
            "docs": [
              "관리자 셋(DB증권 운영, 준법감시, 비상용). 관리 명령은 그중 `threshold`명이 함께 서명해야 한다."
            ],
            "type": {
              "array": [
                "pubkey",
                3
              ]
            }
          },
          {
            "name": "threshold",
            "type": "u8"
          },
          {
            "name": "krwMint",
            "docs": [
              "KRW won stablecoin mint (0 decimals)."
            ],
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "createItoParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "shop",
            "docs": [
              "Wallet that receives the proceeds (and declares dividends in the registry)."
            ],
            "type": "pubkey"
          },
          {
            "name": "lpProvider",
            "docs": [
              "Wallet that receives the liquidity portion and supplies the market pool."
            ],
            "type": "pubkey"
          },
          {
            "name": "priceKrw",
            "type": "u64"
          },
          {
            "name": "offerQty",
            "type": "u64"
          },
          {
            "name": "priorityQty",
            "type": "u64"
          },
          {
            "name": "liquidityQty",
            "type": "u64"
          },
          {
            "name": "minRaiseBps",
            "type": "u16"
          },
          {
            "name": "closeAt",
            "docs": [
              "Planned end of the subscription (unix seconds). After it + 7 days anyone can cancel."
            ],
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "eligibility",
      "docs": [
        "Priority subscription eligibility (tourists who liked the shop before the ITO was proposed).",
        "PDA `[\"elig\", ito, wallet]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "ito",
            "type": "pubkey"
          },
          {
            "name": "wallet",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "holding",
      "docs": [
        "`[\"holding\", token_account]` — 명부의 한 줄"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "tokenAccount",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "beneficiary",
            "docs": [
              "배당 받을 사람(보통 owner, 풀이면 유동성 공급자)"
            ],
            "type": "pubkey"
          },
          {
            "name": "venue",
            "type": "bool"
          },
          {
            "name": "frozen",
            "type": "bool"
          },
          {
            "name": "balance",
            "docs": [
              "명부상 보유량(토큰 계좌 잔액과 같다)"
            ],
            "type": "u64"
          },
          {
            "name": "debt",
            "docs": [
              "balance × acc_per_token(마지막 확정 때)"
            ],
            "type": "u128"
          },
          {
            "name": "owed",
            "docs": [
              "확정됐지만 아직 안 받은 배당"
            ],
            "type": "u64"
          },
          {
            "name": "claimed",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "investor",
      "docs": [
        "`[\"investor\", wallet]`"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "wallet",
            "type": "pubkey"
          },
          {
            "name": "active",
            "type": "bool"
          },
          {
            "name": "venue",
            "docs": [
              "거래 장소(풀 PDA). 배당 받을 사람을 따로 정할 수 있다."
            ],
            "type": "bool"
          },
          {
            "name": "approvedAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "ito",
      "docs": [
        "One public offering (ITO) of a shop's share token. PDA `[\"ito\", share_mint]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "shareMint",
            "type": "pubkey"
          },
          {
            "name": "krwMint",
            "type": "pubkey"
          },
          {
            "name": "shop",
            "docs": [
              "Wallet that receives the proceeds (minus the liquidity portion)."
            ],
            "type": "pubkey"
          },
          {
            "name": "lpProvider",
            "docs": [
              "Wallet that receives the liquidity portion and supplies the pool",
              "(DB securities for the lending method, the shop itself for the direct method)."
            ],
            "type": "pubkey"
          },
          {
            "name": "priceKrw",
            "docs": [
              "Offer price per share token in KRW."
            ],
            "type": "u64"
          },
          {
            "name": "offerQty",
            "docs": [
              "Quantity sold by subscription (priority + general)."
            ],
            "type": "u64"
          },
          {
            "name": "priorityQty",
            "docs": [
              "Priority portion of `offer_qty` (e.g. 20%)."
            ],
            "type": "u64"
          },
          {
            "name": "liquidityQty",
            "docs": [
              "Share tokens minted to `lp_provider` at listing for the pool."
            ],
            "type": "u64"
          },
          {
            "name": "minRaiseBps",
            "docs": [
              "Minimum raise in basis points of `offer_qty` (8000 = 80%)."
            ],
            "type": "u16"
          },
          {
            "name": "closeAt",
            "docs": [
              "청약 마감 예정 시각(unix). 이 시각 + 7일이 지나도 기간이 열려 있으면 누구나 취소할 수 있다."
            ],
            "type": "i64"
          },
          {
            "name": "phase",
            "type": {
              "defined": {
                "name": "phase"
              }
            }
          },
          {
            "name": "priorityRequested",
            "type": "u64"
          },
          {
            "name": "generalRequested",
            "type": "u64"
          },
          {
            "name": "generalCap",
            "docs": [
              "Set when the priority period closes: `offer_qty - min(priority_requested, priority_qty)`."
            ],
            "type": "u64"
          },
          {
            "name": "subCount",
            "type": "u32"
          },
          {
            "name": "settledCount",
            "type": "u32"
          },
          {
            "name": "allocatedTotal",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "escrowBump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "itoCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "ito",
            "type": "pubkey"
          },
          {
            "name": "shareMint",
            "type": "pubkey"
          },
          {
            "name": "shop",
            "type": "pubkey"
          },
          {
            "name": "lpProvider",
            "type": "pubkey"
          },
          {
            "name": "priceKrw",
            "type": "u64"
          },
          {
            "name": "offerQty",
            "type": "u64"
          },
          {
            "name": "priorityQty",
            "type": "u64"
          },
          {
            "name": "liquidityQty",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "itoExpired",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "ito",
            "type": "pubkey"
          },
          {
            "name": "closeAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "itoListed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "ito",
            "type": "pubkey"
          },
          {
            "name": "allocatedTotal",
            "type": "u64"
          },
          {
            "name": "liquidityQty",
            "type": "u64"
          },
          {
            "name": "liquidityKrw",
            "type": "u64"
          },
          {
            "name": "shopKrw",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "phase",
      "docs": [
        "ITO lifecycle. Borsh encodes it as one byte: Priority=0, General=1, Settling=2,",
        "Cancelled=3, Listed=4 (the same byte is used in the subscription PDA seed)."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "priority"
          },
          {
            "name": "general"
          },
          {
            "name": "settling"
          },
          {
            "name": "cancelled"
          },
          {
            "name": "listed"
          }
        ]
      }
    },
    {
      "name": "phaseAdvanced",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "ito",
            "type": "pubkey"
          },
          {
            "name": "phase",
            "type": {
              "defined": {
                "name": "phase"
              }
            }
          },
          {
            "name": "generalCap",
            "type": "u64"
          },
          {
            "name": "raisedQty",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "settled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "ito",
            "type": "pubkey"
          },
          {
            "name": "subscriber",
            "type": "pubkey"
          },
          {
            "name": "phase",
            "type": {
              "defined": {
                "name": "phase"
              }
            }
          },
          {
            "name": "requested",
            "type": "u64"
          },
          {
            "name": "allocated",
            "type": "u64"
          },
          {
            "name": "refundKrw",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "subscribed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "ito",
            "type": "pubkey"
          },
          {
            "name": "subscriber",
            "type": "pubkey"
          },
          {
            "name": "phase",
            "type": {
              "defined": {
                "name": "phase"
              }
            }
          },
          {
            "name": "qty",
            "type": "u64"
          },
          {
            "name": "amountKrw",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "subscription",
      "docs": [
        "One subscription. PDA `[\"sub\", ito, subscriber, [phase as u8]]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "ito",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "phase",
            "docs": [
              "Period the subscription was made in (Priority or General)."
            ],
            "type": {
              "defined": {
                "name": "phase"
              }
            }
          },
          {
            "name": "requested",
            "docs": [
              "Requested quantity (KRW deposited = requested * price_krw)."
            ],
            "type": "u64"
          },
          {
            "name": "allocated",
            "docs": [
              "Allocated quantity, set by `settle` (0 when cancelled)."
            ],
            "type": "u64"
          },
          {
            "name": "settled",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    }
  ],
  "constants": [
    {
      "name": "bpsDenominator",
      "docs": [
        "Basis-point denominator for `min_raise_bps`."
      ],
      "type": "u64",
      "value": "10000"
    },
    {
      "name": "configSeed",
      "docs": [
        "`[\"config\"]` — global settings (admin, KRW mint)."
      ],
      "type": "bytes",
      "value": "[99, 111, 110, 102, 105, 103]"
    },
    {
      "name": "eligibilitySeed",
      "docs": [
        "`[\"elig\", ito, wallet]` — priority subscription eligibility."
      ],
      "type": "bytes",
      "value": "[101, 108, 105, 103]"
    },
    {
      "name": "escrowSeed",
      "docs": [
        "`[\"escrow\", ito]` — KRW token account holding subscription money (authority = ito PDA)."
      ],
      "type": "bytes",
      "value": "[101, 115, 99, 114, 111, 119]"
    },
    {
      "name": "itoSeed",
      "docs": [
        "`[\"ito\", share_mint]` — one public offering per shop share mint."
      ],
      "type": "bytes",
      "value": "[105, 116, 111]"
    },
    {
      "name": "refundGraceSecs",
      "docs": [
        "마감 시각(`close_at`)이 지나고 이만큼 더 지나도 기간이 열려 있으면 누구나 취소(전액 환불)할 수 있다."
      ],
      "type": "i64",
      "value": "604800"
    },
    {
      "name": "subscriptionSeed",
      "docs": [
        "`[\"sub\", ito, subscriber, [phase as u8]]` — one subscription per wallet per period."
      ],
      "type": "bytes",
      "value": "[115, 117, 98]"
    }
  ]
};
