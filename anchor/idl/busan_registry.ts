/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/busan_registry.json`.
 */
export type BusanRegistry = {
  "address": "H6rymgrmm5jtmj4Ao1gqaFDw1Ph935SBU4APFhgpHPUv",
  "metadata": {
    "name": "busanRegistry",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Busan Pick securities registry: KYC investors, holder ledger, transfer hook (KYC-only transfers) and dividends"
  },
  "instructions": [
    {
      "name": "approveInvestor",
      "docs": [
        "준법감시: KYC를 마친 지갑(또는 거래 장소 `venue`)을 투자자로 등록한다."
      ],
      "discriminator": [
        54,
        39,
        39,
        78,
        3,
        23,
        157,
        160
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
                  114,
                  101,
                  103,
                  105,
                  115,
                  116,
                  114,
                  121
                ]
              }
            ]
          }
        },
        {
          "name": "wallet"
        },
        {
          "name": "investor",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  118,
                  101,
                  115,
                  116,
                  111,
                  114
                ]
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
      "args": [
        {
          "name": "venue",
          "type": "bool"
        }
      ]
    },
    {
      "name": "claim",
      "docs": [
        "배당 받기: 보유 계좌에 쌓인 몫을 받을 사람(보유자, 풀이면 유동성 공급자)의 KRW 계좌로. 누구나 부를 수 있다."
      ],
      "discriminator": [
        62,
        198,
        214,
        193,
        213,
        159,
        108,
        210
      ],
      "accounts": [
        {
          "name": "security",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  99,
                  117,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "security.mint",
                "account": "security"
              }
            ]
          }
        },
        {
          "name": "holding",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  111,
                  108,
                  100,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "holding.tokenAccount",
                "account": "holding"
              }
            ]
          }
        },
        {
          "name": "dividendVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  118,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "security"
              }
            ]
          }
        },
        {
          "name": "recipientKrw",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "declareDividend",
      "docs": [
        "배당 선언: 발행사(가게)가 (1개당 배당 × 발행량)의 KRW를 배당 금고에 넣는다. 그 순간의 보유량대로 나뉜다."
      ],
      "discriminator": [
        206,
        106,
        30,
        236,
        34,
        108,
        240,
        167
      ],
      "accounts": [
        {
          "name": "issuer",
          "signer": true,
          "relations": [
            "security"
          ]
        },
        {
          "name": "security",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  99,
                  117,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "security.mint",
                "account": "security"
              }
            ]
          }
        },
        {
          "name": "dividendVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  118,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "security"
              }
            ]
          }
        },
        {
          "name": "issuerKrw",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "perToken",
          "type": "u64"
        }
      ]
    },
    {
      "name": "execute",
      "docs": [
        "Transfer hook: Token-2022가 가게 토큰을 옮길 때마다 부른다. KYC된 보유 계좌끼리만, 배당 몫을 확정하고 명부를 옮긴다."
      ],
      "discriminator": [
        105,
        37,
        101,
        197,
        75,
        251,
        102,
        26
      ],
      "accounts": [
        {
          "name": "source"
        },
        {
          "name": "mint"
        },
        {
          "name": "destination"
        },
        {
          "name": "owner"
        },
        {
          "name": "extraAccountMetaList",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  116,
                  114,
                  97,
                  45,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116,
                  45,
                  109,
                  101,
                  116,
                  97,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "security",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  99,
                  117,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "holdingSrc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  111,
                  108,
                  100,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "source"
              }
            ]
          }
        },
        {
          "name": "holdingDst",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  111,
                  108,
                  100,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "destination"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initialize",
      "docs": [
        "명부 설정을 만든다. `authority`는 준법감시(KYC) 키."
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
                  114,
                  101,
                  103,
                  105,
                  115,
                  116,
                  114,
                  121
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
      "name": "openHolding",
      "docs": [
        "보유 계좌 열기: 등록된(멈추지 않은) 투자자의 빈 토큰 계좌만. 누구나 수수료를 내고 부를 수 있다."
      ],
      "discriminator": [
        156,
        48,
        185,
        83,
        244,
        185,
        72,
        115
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "investor",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  118,
                  101,
                  115,
                  116,
                  111,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "investor.wallet",
                "account": "investor"
              }
            ]
          }
        },
        {
          "name": "security",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  99,
                  117,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "security.mint",
                "account": "security"
              }
            ]
          }
        },
        {
          "name": "tokenAccount"
        },
        {
          "name": "holding",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  111,
                  108,
                  100,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "tokenAccount"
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
      "name": "recordMint",
      "docs": [
        "발행 기록: 민트 권한자가 토큰을 찍은 바로 뒤에 부른다(발행은 transfer hook을 거치지 않으므로).",
        "민트의 실제 발행량이 명부 발행량 + amount와 같아야 한다."
      ],
      "discriminator": [
        162,
        92,
        105,
        126,
        18,
        1,
        158,
        242
      ],
      "accounts": [
        {
          "name": "mintAuthority",
          "signer": true
        },
        {
          "name": "mint"
        },
        {
          "name": "security",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  99,
                  117,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "holding",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  111,
                  108,
                  100,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "holding.tokenAccount",
                "account": "holding"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "registerSecurity",
      "docs": [
        "증권 등록: 민트 권한자(ITO PDA 또는 발행사)가 서명한다. 배당 금고와 hook의 추가 계정 목록을 만든다."
      ],
      "discriminator": [
        202,
        35,
        140,
        58,
        166,
        213,
        77,
        169
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "mintAuthority",
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  103,
                  105,
                  115,
                  116,
                  114,
                  121
                ]
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "krwMint"
        },
        {
          "name": "security",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  99,
                  117,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "dividendVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  118,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "security"
              }
            ]
          }
        },
        {
          "name": "extraAccountMetaList",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  116,
                  114,
                  97,
                  45,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116,
                  45,
                  109,
                  101,
                  116,
                  97,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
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
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "issuer",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "setAuthority",
      "docs": [
        "준법감시: 키를 넘긴다."
      ],
      "discriminator": [
        133,
        250,
        37,
        21,
        110,
        163,
        26,
        121
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  103,
                  105,
                  115,
                  116,
                  114,
                  121
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "newAuthority",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "setBeneficiary",
      "docs": [
        "준법감시: 거래 장소(풀) 보유 계좌의 배당을 받을 사람(유동성 공급자)을 정한다."
      ],
      "discriminator": [
        10,
        81,
        219,
        4,
        237,
        149,
        57,
        242
      ],
      "accounts": [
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
                  114,
                  101,
                  103,
                  105,
                  115,
                  116,
                  114,
                  121
                ]
              }
            ]
          }
        },
        {
          "name": "holding",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  111,
                  108,
                  100,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "holding.tokenAccount",
                "account": "holding"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "beneficiary",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "setFrozen",
      "docs": [
        "준법감시: 보유 계좌를 동결하거나 풀어 준다(동결되면 보내지도 받지도 못한다)."
      ],
      "discriminator": [
        62,
        87,
        99,
        96,
        206,
        47,
        204,
        18
      ],
      "accounts": [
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
                  114,
                  101,
                  103,
                  105,
                  115,
                  116,
                  114,
                  121
                ]
              }
            ]
          }
        },
        {
          "name": "holding",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  111,
                  108,
                  100,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "holding.tokenAccount",
                "account": "holding"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "frozen",
          "type": "bool"
        }
      ]
    },
    {
      "name": "setInvestorActive",
      "docs": [
        "준법감시: 투자자 등록을 멈추거나 되살린다(멈춘 투자자는 새 보유 계좌를 열 수 없다)."
      ],
      "discriminator": [
        121,
        227,
        93,
        63,
        69,
        43,
        215,
        103
      ],
      "accounts": [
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
                  114,
                  101,
                  103,
                  105,
                  115,
                  116,
                  114,
                  121
                ]
              }
            ]
          }
        },
        {
          "name": "investor",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  118,
                  101,
                  115,
                  116,
                  111,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "investor.wallet",
                "account": "investor"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "active",
          "type": "bool"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "holding",
      "discriminator": [
        23,
        96,
        64,
        250,
        235,
        191,
        0,
        144
      ]
    },
    {
      "name": "investor",
      "discriminator": [
        174,
        129,
        17,
        83,
        36,
        116,
        26,
        196
      ]
    },
    {
      "name": "registryConfig",
      "discriminator": [
        23,
        118,
        10,
        246,
        173,
        231,
        243,
        156
      ]
    },
    {
      "name": "security",
      "discriminator": [
        42,
        116,
        80,
        35,
        124,
        17,
        68,
        246
      ]
    }
  ],
  "events": [
    {
      "name": "dividendClaimed",
      "discriminator": [
        32,
        47,
        71,
        8,
        176,
        235,
        196,
        216
      ]
    },
    {
      "name": "dividendDeclared",
      "discriminator": [
        117,
        166,
        113,
        76,
        235,
        100,
        120,
        76
      ]
    },
    {
      "name": "holdingOpened",
      "discriminator": [
        255,
        141,
        135,
        163,
        231,
        164,
        148,
        69
      ]
    },
    {
      "name": "investorApproved",
      "discriminator": [
        210,
        218,
        26,
        36,
        147,
        106,
        142,
        180
      ]
    },
    {
      "name": "securityRegistered",
      "discriminator": [
        27,
        89,
        17,
        195,
        167,
        131,
        214,
        16
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "unauthorized",
      "msg": "Signer is not the registry authority or the issuer"
    },
    {
      "code": 6001,
      "name": "notMintAuthority",
      "msg": "Signer is not the mint authority"
    },
    {
      "code": 6002,
      "name": "invalidMint",
      "msg": "Mint must be Token-2022, zero decimals, zero supply, with this program as transfer hook"
    },
    {
      "code": 6003,
      "name": "invalidOwner",
      "msg": "Token account owner does not match"
    },
    {
      "code": 6004,
      "name": "notApproved",
      "msg": "Investor is not approved (KYC)"
    },
    {
      "code": 6005,
      "name": "notEmpty",
      "msg": "Token account must be empty when its holding is opened"
    },
    {
      "code": 6006,
      "name": "notVenue",
      "msg": "Only a venue holding can have a separate beneficiary"
    },
    {
      "code": 6007,
      "name": "frozen",
      "msg": "Holding is frozen"
    },
    {
      "code": 6008,
      "name": "notTransferring",
      "msg": "Hook called outside a token transfer"
    },
    {
      "code": 6009,
      "name": "holdingMismatch",
      "msg": "Holding does not belong to this token account"
    },
    {
      "code": 6010,
      "name": "ledgerMismatch",
      "msg": "Ledger balance is lower than the transfer"
    },
    {
      "code": 6011,
      "name": "supplyMismatch",
      "msg": "Mint supply does not match the registry"
    },
    {
      "code": 6012,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6013,
      "name": "zeroSupply",
      "msg": "Security has no supply"
    },
    {
      "code": 6014,
      "name": "nothingToClaim",
      "msg": "Nothing to claim"
    },
    {
      "code": 6015,
      "name": "invalidRecipient",
      "msg": "Recipient is not the holding's beneficiary"
    },
    {
      "code": 6016,
      "name": "mathOverflow",
      "msg": "Arithmetic overflow"
    }
  ],
  "types": [
    {
      "name": "dividendClaimed",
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
            "name": "beneficiary",
            "type": "pubkey"
          },
          {
            "name": "recipient",
            "type": "pubkey"
          },
          {
            "name": "balance",
            "type": "u64"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "dividendDeclared",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u16"
          },
          {
            "name": "perToken",
            "type": "u64"
          },
          {
            "name": "supply",
            "type": "u64"
          },
          {
            "name": "amount",
            "type": "u64"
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
      "name": "holdingOpened",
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
      "name": "investorApproved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "wallet",
            "type": "pubkey"
          },
          {
            "name": "venue",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "registryConfig",
      "docs": [
        "`[\"registry\"]`"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "docs": [
              "준법감시(KYC) 키"
            ],
            "type": "pubkey"
          },
          {
            "name": "krwMint",
            "docs": [
              "배당에 쓰는 원화 스테이블코인(SPL Token, 소수 0자리)"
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
      "name": "security",
      "docs": [
        "`[\"security\", mint]`"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "issuer",
            "docs": [
              "배당을 내는 발행사(가게)"
            ],
            "type": "pubkey"
          },
          {
            "name": "supply",
            "docs": [
              "명부의 발행량(record_mint로만 는다). 민트의 실제 발행량과 같다."
            ],
            "type": "u64"
          },
          {
            "name": "accPerToken",
            "docs": [
              "토큰 1개당 누적 배당(KRW)"
            ],
            "type": "u64"
          },
          {
            "name": "rounds",
            "type": "u16"
          },
          {
            "name": "declaredTotal",
            "type": "u64"
          },
          {
            "name": "claimedTotal",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "vaultBump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "securityRegistered",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "issuer",
            "type": "pubkey"
          }
        ]
      }
    }
  ],
  "constants": [
    {
      "name": "dividendVaultSeed",
      "type": "bytes",
      "value": "[100, 105, 118, 95, 118, 97, 117, 108, 116]"
    },
    {
      "name": "extraMetasSeed",
      "docs": [
        "Transfer hook 표준 PDA: `[\"extra-account-metas\", mint]`"
      ],
      "type": "bytes",
      "value": "[101, 120, 116, 114, 97, 45, 97, 99, 99, 111, 117, 110, 116, 45, 109, 101, 116, 97, 115]"
    },
    {
      "name": "holdingSeed",
      "type": "bytes",
      "value": "[104, 111, 108, 100, 105, 110, 103]"
    },
    {
      "name": "investorSeed",
      "type": "bytes",
      "value": "[105, 110, 118, 101, 115, 116, 111, 114]"
    },
    {
      "name": "registrySeed",
      "type": "bytes",
      "value": "[114, 101, 103, 105, 115, 116, 114, 121]"
    },
    {
      "name": "securitySeed",
      "type": "bytes",
      "value": "[115, 101, 99, 117, 114, 105, 116, 121]"
    }
  ]
};
