/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/busan_market.json`.
 */
export type BusanMarket = {
  "address": "EU8eC8Upq1NiUVMQ457GFqKp3js3iCF1epUSvDfUEYY3",
  "metadata": {
    "name": "busanMarket",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Busan Pick permissioned market: constant-product AMM (Uniswap V2 math, 0.3% fee) for KYC-restricted Token-2022 shares"
  },
  "instructions": [
    {
      "name": "createPool",
      "docs": [
        "운영자: 가게 토큰/KRW 풀을 연다(금고 둘은 풀 PDA의 ATA). 유동성은 seed_liquidity로 넣는다.",
        "금고 계좌는 명부에서 \"거래 장소\" 보유 계좌로 따로 열어야 토큰을 받을 수 있다."
      ],
      "discriminator": [
        233,
        146,
        209,
        142,
        207,
        104,
        64,
        188
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "authority",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "lpProvider"
        },
        {
          "name": "krwMint"
        },
        {
          "name": "shareMint"
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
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
          "name": "shareVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "pool"
              },
              {
                "kind": "account",
                "path": "token2022Program"
              },
              {
                "kind": "account",
                "path": "shareMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "krwVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "pool"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "krwMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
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
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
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
        "시장 설정. `authority`는 시장 운영자(DB증권)."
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
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "krwMint"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "authority",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "seedLiquidity",
      "docs": [
        "유동성 공급자: 빈 풀에 처음 유동성을 넣는다(가격 = krw_amount ÷ share_amount)."
      ],
      "discriminator": [
        180,
        57,
        94,
        35,
        73,
        48,
        13,
        11
      ],
      "accounts": [
        {
          "name": "lpProvider",
          "signer": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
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
          "name": "shareMint"
        },
        {
          "name": "shareVault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "krwVault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "lpShare",
          "writable": true
        },
        {
          "name": "lpKrw",
          "writable": true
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
      "args": [
        {
          "name": "shareAmount",
          "type": "u64"
        },
        {
          "name": "krwAmount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "swap",
      "docs": [
        "매수(krw_to_share)·매도, 정한 수량 받기(exact_out)·정한 수량 내기(exact in), limit은 슬리피지 한도."
      ],
      "discriminator": [
        248,
        198,
        158,
        145,
        225,
        117,
        135,
        200
      ],
      "accounts": [
        {
          "name": "user",
          "signer": true
        },
        {
          "name": "pool",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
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
          "name": "shareMint"
        },
        {
          "name": "shareVault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "krwVault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "userShare",
          "writable": true
        },
        {
          "name": "userKrw",
          "writable": true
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
      "args": [
        {
          "name": "krwToShare",
          "type": "bool"
        },
        {
          "name": "exactOut",
          "type": "bool"
        },
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "limit",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "marketConfig",
      "discriminator": [
        119,
        255,
        200,
        88,
        252,
        82,
        128,
        24
      ]
    },
    {
      "name": "pool",
      "discriminator": [
        241,
        154,
        109,
        4,
        17,
        177,
        109,
        188
      ]
    }
  ],
  "events": [
    {
      "name": "liquiditySeeded",
      "discriminator": [
        147,
        232,
        14,
        56,
        38,
        188,
        80,
        31
      ]
    },
    {
      "name": "poolCreated",
      "discriminator": [
        202,
        44,
        41,
        88,
        104,
        220,
        157,
        82
      ]
    },
    {
      "name": "swapped",
      "discriminator": [
        217,
        52,
        52,
        83,
        147,
        135,
        96,
        109
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "unauthorized",
      "msg": "Signer is not the market operator or the liquidity provider"
    },
    {
      "code": 6001,
      "name": "invalidMint",
      "msg": "Token account mint does not match"
    },
    {
      "code": 6002,
      "name": "invalidOwner",
      "msg": "Token account owner does not match"
    },
    {
      "code": 6003,
      "name": "sameMint",
      "msg": "Share mint and KRW mint must differ"
    },
    {
      "code": 6004,
      "name": "invalidPool",
      "msg": "Vault does not belong to this pool"
    },
    {
      "code": 6005,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6006,
      "name": "alreadySeeded",
      "msg": "Pool already has liquidity"
    },
    {
      "code": 6007,
      "name": "insufficientLiquidity",
      "msg": "Pool reserves are insufficient"
    },
    {
      "code": 6008,
      "name": "slippageExceeded",
      "msg": "Slippage limit exceeded"
    },
    {
      "code": 6009,
      "name": "zeroOutput",
      "msg": "Swap output would be zero"
    },
    {
      "code": 6010,
      "name": "invariantViolated",
      "msg": "Constant product invariant violated"
    },
    {
      "code": 6011,
      "name": "mathOverflow",
      "msg": "Arithmetic overflow"
    }
  ],
  "types": [
    {
      "name": "liquiditySeeded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "shareAmount",
            "type": "u64"
          },
          {
            "name": "krwAmount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "marketConfig",
      "docs": [
        "`[\"market\"]`"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "docs": [
              "시장 운영자(DB증권)"
            ],
            "type": "pubkey"
          },
          {
            "name": "krwMint",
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
      "name": "pool",
      "docs": [
        "`[\"pool\", share_mint]` — 공급자 한 명, LP 토큰 없음"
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
            "name": "shareVault",
            "docs": [
              "풀 PDA의 가게 토큰 ATA(Token-2022)"
            ],
            "type": "pubkey"
          },
          {
            "name": "krwVault",
            "docs": [
              "풀 PDA의 KRW ATA"
            ],
            "type": "pubkey"
          },
          {
            "name": "lpProvider",
            "docs": [
              "수수료와 (명부에서) 풀 몫의 배당을 받는 쪽"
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
      "name": "poolCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "shareMint",
            "type": "pubkey"
          },
          {
            "name": "lpProvider",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "swapped",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "krwToShare",
            "type": "bool"
          },
          {
            "name": "amountIn",
            "type": "u64"
          },
          {
            "name": "amountOut",
            "type": "u64"
          },
          {
            "name": "reserveShare",
            "type": "u64"
          },
          {
            "name": "reserveKrw",
            "type": "u64"
          }
        ]
      }
    }
  ],
  "constants": [
    {
      "name": "marketSeed",
      "type": "bytes",
      "value": "[109, 97, 114, 107, 101, 116]"
    },
    {
      "name": "poolSeed",
      "type": "bytes",
      "value": "[112, 111, 111, 108]"
    },
    {
      "name": "swapFeeDenominator",
      "type": "u64",
      "value": "1000"
    },
    {
      "name": "swapFeeNumerator",
      "docs": [
        "수수료 0.3%: amount_in × 997/1000 (Uniswap V2). 수수료는 풀에 남는다."
      ],
      "type": "u64",
      "value": "997"
    }
  ]
};
