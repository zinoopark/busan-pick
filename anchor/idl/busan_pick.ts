/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/busan_pick.json`.
 */
export type BusanPick = {
  "address": "G7nRYF6PRog5pxZkNc8PtoKCMN9aWmFC1n3uPqqfSMNg",
  "metadata": {
    "name": "busanPick",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Busan Pick: ITO escrow, STO issuance, constant-product AMM and dividends"
  },
  "instructions": [
    {
      "name": "advance",
      "docs": [
        "Admin: Priority -> General -> Settling | Cancelled."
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
          "name": "admin",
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
        "Admin: opens an ITO (phase Priority). The share mint authority must already be the ITO PDA."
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
          "name": "admin",
          "writable": true,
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
            "Created by the server (with Metaplex metadata) whose mint authority was then handed to",
            "the ito PDA, so only this program can issue the share token."
          ]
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
      "name": "createPool",
      "docs": [
        "lp_provider (+ fee payer): creates the share/KRW pool with the given reserves."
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
          "name": "feePayer",
          "docs": [
            "Pays rent and fees (the server)."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "lpProvider",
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
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108,
                  95,
                  115,
                  104,
                  97,
                  114,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              }
            ]
          }
        },
        {
          "name": "krwVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108,
                  95,
                  107,
                  114,
                  119
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              }
            ]
          }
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
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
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
      "name": "declareDividend",
      "docs": [
        "Shop (+ fee payer): funds a dividend round with `per_token * supply` KRW."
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
          "name": "feePayer",
          "docs": [
            "Pays rent and fees (the server)."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "shop",
          "docs": [
            "Pays the dividend in KRW."
          ],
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
          "name": "shareMint"
        },
        {
          "name": "dividend",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  118
                ]
              },
              {
                "kind": "account",
                "path": "shareMint"
              },
              {
                "kind": "arg",
                "path": "round"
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
                "path": "dividend"
              }
            ]
          }
        },
        {
          "name": "shopKrw",
          "writable": true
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
          "name": "round",
          "type": "u16"
        },
        {
          "name": "perToken",
          "type": "u64"
        }
      ]
    },
    {
      "name": "grantPriority",
      "docs": [
        "Admin: marks a wallet as eligible for the priority subscription."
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
          "name": "admin",
          "writable": true,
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
          "name": "wallet",
          "docs": [
            "only its address is recorded."
          ]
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
        "Creates the global config. Signer = admin (also payer)."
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
          "name": "admin",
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
          "name": "krwMint",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "list",
      "docs": [
        "Admin: after every subscription is settled, issue the liquidity portion and pay out the escrow."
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
          "name": "admin",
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
          "docs": [
            "May be the same account as `lp_provider_krw` (direct supply: shop == lp_provider)."
          ],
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
      "name": "payDividend",
      "docs": [
        "Crank for one holder account: pays `amount * per_token` KRW once."
      ],
      "discriminator": [
        83,
        88,
        75,
        60,
        118,
        104,
        51,
        42
      ],
      "accounts": [
        {
          "name": "payer",
          "docs": [
            "Pays the receipt rent and fees (the server)."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "dividend",
          "writable": true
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
                "path": "dividend"
              }
            ]
          }
        },
        {
          "name": "holderShare",
          "docs": [
            "Any holder's share token account (including the pool's share vault)."
          ]
        },
        {
          "name": "recipientKrw",
          "docs": [
            "Must be owned by `holder_share.owner`, or by `pool.lp_provider` when",
            "`holder_share` is the pool's share vault."
          ],
          "writable": true
        },
        {
          "name": "receipt",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  97,
                  105,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "dividend"
              },
              {
                "kind": "account",
                "path": "holderShare"
              }
            ]
          }
        },
        {
          "name": "pool",
          "docs": [
            "Required when `holder_share` is the pool's share vault."
          ],
          "optional": true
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
      "args": []
    },
    {
      "name": "settle",
      "docs": [
        "Crank for one subscription: mint the allocation and refund the rest (or everything when cancelled)."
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
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "subscribe",
      "docs": [
        "Subscriber (+ separate fee payer): deposits `qty * price_krw` KRW into the escrow."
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
      "name": "swap",
      "docs": [
        "User: constant-product swap, exact in or exact out, with a slippage limit."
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
          "docs": [
            "Trader. The transaction fee payer (the server) is set on the transaction, not here."
          ],
          "signer": true
        },
        {
          "name": "shareMint"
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
          "name": "shareVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108,
                  95,
                  115,
                  104,
                  97,
                  114,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              }
            ]
          }
        },
        {
          "name": "krwVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108,
                  95,
                  107,
                  114,
                  119
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              }
            ]
          }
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
    },
    {
      "name": "updateConfig",
      "docs": [
        "Admin: replaces the admin and/or KRW mint (escape hatch, not in the original spec)."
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
          "name": "admin",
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
          "name": "newAdmin",
          "type": "pubkey"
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
      "name": "dividend",
      "discriminator": [
        145,
        220,
        242,
        245,
        253,
        161,
        159,
        220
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
    },
    {
      "name": "receipt",
      "discriminator": [
        39,
        154,
        73,
        106,
        80,
        102,
        145,
        153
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
      "name": "dividendPaid",
      "discriminator": [
        110,
        105,
        120,
        179,
        70,
        190,
        199,
        35
      ]
    },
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
      "name": "insufficientLiquidity",
      "msg": "Pool reserves are insufficient"
    },
    {
      "code": 6016,
      "name": "slippageExceeded",
      "msg": "Slippage limit exceeded"
    },
    {
      "code": 6017,
      "name": "zeroOutput",
      "msg": "Swap output would be zero"
    },
    {
      "code": 6018,
      "name": "invariantViolated",
      "msg": "Constant product invariant violated"
    },
    {
      "code": 6019,
      "name": "invalidPool",
      "msg": "Pool account is required for the pool vault and must match it"
    },
    {
      "code": 6020,
      "name": "invalidRecipient",
      "msg": "Recipient KRW account owner is not entitled to this dividend"
    },
    {
      "code": 6021,
      "name": "nothingToPay",
      "msg": "Holder account has no tokens to be paid"
    },
    {
      "code": 6022,
      "name": "zeroSupply",
      "msg": "Share mint supply is zero"
    },
    {
      "code": 6023,
      "name": "dividendOverpaid",
      "msg": "Dividend payments would exceed the funded amount"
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
            "name": "admin",
            "type": "pubkey"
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
              "Wallet that receives the proceeds."
            ],
            "type": "pubkey"
          },
          {
            "name": "lpProvider",
            "docs": [
              "Wallet that receives the liquidity portion and supplies the pool."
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
          }
        ]
      }
    },
    {
      "name": "dividend",
      "docs": [
        "One dividend round. PDA `[\"div\", share_mint, round as u16 LE]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "shareMint",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u16"
          },
          {
            "name": "perToken",
            "docs": [
              "KRW per share token."
            ],
            "type": "u64"
          },
          {
            "name": "funded",
            "docs": [
              "`per_token * share_mint.supply` deposited into the vault."
            ],
            "type": "u64"
          },
          {
            "name": "paid",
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
      "name": "dividendDeclared",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "dividend",
            "type": "pubkey"
          },
          {
            "name": "shareMint",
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
            "name": "funded",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "dividendPaid",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "dividend",
            "type": "pubkey"
          },
          {
            "name": "holderAccount",
            "type": "pubkey"
          },
          {
            "name": "recipient",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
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
      "name": "pool",
      "docs": [
        "Constant-product pool (share token / KRW), single liquidity provider, no LP token.",
        "PDA `[\"pool\", share_mint]`."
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
              "`[\"pool_share\", pool]`"
            ],
            "type": "pubkey"
          },
          {
            "name": "krwVault",
            "docs": [
              "`[\"pool_krw\", pool]`"
            ],
            "type": "pubkey"
          },
          {
            "name": "lpProvider",
            "docs": [
              "Receives the pool's share of dividends (fees accrue in the reserves)."
            ],
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "shareVaultBump",
            "type": "u8"
          },
          {
            "name": "krwVaultBump",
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
      "name": "receipt",
      "docs": [
        "Payment receipt; its existence prevents paying the same holder account twice.",
        "PDA `[\"paid\", dividend, holder_share_account]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "dividend",
            "type": "pubkey"
          },
          {
            "name": "holder",
            "docs": [
              "Holder share token account that was paid for."
            ],
            "type": "pubkey"
          },
          {
            "name": "recipient",
            "docs": [
              "KRW token account that received the payment."
            ],
            "type": "pubkey"
          },
          {
            "name": "amount",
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
            "docs": [
              "Reserves after the swap (price = reserve_krw / reserve_share)."
            ],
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
      "name": "dividendSeed",
      "docs": [
        "`[\"div\", share_mint, round as u16 little-endian]` — one dividend round."
      ],
      "type": "bytes",
      "value": "[100, 105, 118]"
    },
    {
      "name": "dividendVaultSeed",
      "docs": [
        "`[\"div_vault\", dividend]` — KRW funded for a dividend round (authority = dividend PDA)."
      ],
      "type": "bytes",
      "value": "[100, 105, 118, 95, 118, 97, 117, 108, 116]"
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
      "name": "poolKrwSeed",
      "docs": [
        "`[\"pool_krw\", pool]` — pool KRW vault (authority = pool PDA)."
      ],
      "type": "bytes",
      "value": "[112, 111, 111, 108, 95, 107, 114, 119]"
    },
    {
      "name": "poolSeed",
      "docs": [
        "`[\"pool\", share_mint]` — constant-product pool (share token / KRW)."
      ],
      "type": "bytes",
      "value": "[112, 111, 111, 108]"
    },
    {
      "name": "poolShareSeed",
      "docs": [
        "`[\"pool_share\", pool]` — pool share-token vault (authority = pool PDA)."
      ],
      "type": "bytes",
      "value": "[112, 111, 111, 108, 95, 115, 104, 97, 114, 101]"
    },
    {
      "name": "receiptSeed",
      "docs": [
        "`[\"paid\", dividend, holder_share_account]` — receipt preventing double payment."
      ],
      "type": "bytes",
      "value": "[112, 97, 105, 100]"
    },
    {
      "name": "subscriptionSeed",
      "docs": [
        "`[\"sub\", ito, subscriber, [phase as u8]]` — one subscription per wallet per period."
      ],
      "type": "bytes",
      "value": "[115, 117, 98]"
    },
    {
      "name": "swapFeeDenominator",
      "type": "u64",
      "value": "1000"
    },
    {
      "name": "swapFeeNumerator",
      "docs": [
        "Swap fee 0.3%: amount_in is multiplied by 997/1000 (Uniswap V2). The fee stays in the reserves."
      ],
      "type": "u64",
      "value": "997"
    }
  ]
};
