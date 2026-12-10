/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/lock_in.json`.
 */
export type LockIn = {
  "address": "Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM",
  "metadata": {
    "name": "lockIn",
    "version": "0.1.0",
    "spec": "0.1.0"
  },
  "instructions": [
    {
      "name": "appeal",
      "discriminator": [
        250,
        91,
        1,
        244,
        179,
        52,
        75,
        236
      ],
      "accounts": [
        {
          "name": "learner",
          "signer": true,
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "appealV2",
      "discriminator": [
        229,
        218,
        92,
        215,
        243,
        51,
        168,
        25
      ],
      "accounts": [
        {
          "name": "learner",
          "signer": true,
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "cancelIncident",
      "discriminator": [
        150,
        99,
        68,
        107,
        33,
        77,
        202,
        175
      ],
      "accounts": [
        {
          "name": "operator",
          "signer": true,
          "relations": [
            "policy"
          ]
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "cancelIncidentV2",
      "discriminator": [
        209,
        40,
        95,
        103,
        190,
        116,
        152,
        105
      ],
      "accounts": [
        {
          "name": "operator",
          "signer": true,
          "relations": [
            "policy"
          ]
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "reasonHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "cancelTimedOut",
      "discriminator": [
        170,
        87,
        93,
        166,
        94,
        211,
        191,
        4
      ],
      "accounts": [
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "cancelTimedOutV2",
      "discriminator": [
        89,
        228,
        226,
        222,
        234,
        29,
        225,
        56
      ],
      "accounts": [
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "claimBonusV2",
      "discriminator": [
        204,
        25,
        131,
        212,
        79,
        13,
        89,
        237
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "policy",
          "relations": [
            "commitment",
            "bonusPool"
          ]
        },
        {
          "name": "commitment",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "learner",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "mint"
        },
        {
          "name": "learnerToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "learner"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "bonusClaim",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  99,
                  108,
                  97,
                  105,
                  109
                ]
              },
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "account",
                "path": "commitment"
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
      "args": []
    },
    {
      "name": "closeBonusPoolV2",
      "discriminator": [
        77,
        67,
        6,
        249,
        158,
        147,
        235,
        127
      ],
      "accounts": [
        {
          "name": "policy",
          "relations": [
            "bonusPool"
          ]
        },
        {
          "name": "mint"
        },
        {
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "reserveToken",
          "writable": true,
          "optional": true
        },
        {
          "name": "feeToken",
          "writable": true,
          "optional": true
        }
      ],
      "args": []
    },
    {
      "name": "extendSelfPacedCommitmentV2",
      "discriminator": [
        143,
        75,
        12,
        149,
        109,
        75,
        208,
        106
      ],
      "accounts": [
        {
          "name": "learner",
          "writable": true,
          "signer": true,
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "policy",
          "relations": [
            "schedule",
            "commitment"
          ]
        },
        {
          "name": "schedule",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  108,
                  102,
                  95,
                  112,
                  97,
                  99,
                  101,
                  100,
                  95,
                  115,
                  99,
                  104,
                  101,
                  100,
                  117,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "commitment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "extension",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116,
                  95,
                  101,
                  120,
                  116,
                  101,
                  110,
                  115,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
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
      "name": "finalizeBonusPoolV2",
      "discriminator": [
        186,
        162,
        77,
        224,
        125,
        88,
        24,
        23
      ],
      "accounts": [
        {
          "name": "policy",
          "relations": [
            "bonusPool"
          ]
        },
        {
          "name": "enrollment",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "finalizeUnappealedFail",
      "discriminator": [
        162,
        111,
        62,
        219,
        82,
        245,
        4,
        187
      ],
      "accounts": [
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "finalizeUnappealedFailV2",
      "discriminator": [
        56,
        89,
        233,
        44,
        91,
        102,
        40,
        207
      ],
      "accounts": [
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "grantPermit",
      "discriminator": [
        170,
        94,
        187,
        22,
        42,
        224,
        162,
        203
      ],
      "accounts": [
        {
          "name": "operator",
          "writable": true,
          "signer": true,
          "relations": [
            "policy"
          ]
        },
        {
          "name": "policy"
        },
        {
          "name": "permit",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  101,
                  114,
                  109,
                  105,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "arg",
                "path": "learner"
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
          "name": "learner",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "grantPermitV2",
      "discriminator": [
        159,
        137,
        52,
        97,
        22,
        246,
        193,
        167
      ],
      "accounts": [
        {
          "name": "operator",
          "writable": true,
          "signer": true,
          "relations": [
            "policy"
          ]
        },
        {
          "name": "policy"
        },
        {
          "name": "permit",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  101,
                  114,
                  109,
                  105,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "arg",
                "path": "learner"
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
          "name": "learner",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "initializeCohort",
      "discriminator": [
        231,
        89,
        105,
        106,
        200,
        219,
        214,
        43
      ],
      "accounts": [
        {
          "name": "operator",
          "writable": true,
          "signer": true
        },
        {
          "name": "policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "operator"
              },
              {
                "kind": "arg",
                "path": "config.cohortId"
              }
            ]
          }
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "config",
          "type": {
            "defined": {
              "name": "cohortConfig"
            }
          }
        }
      ]
    },
    {
      "name": "initializeCohortV2",
      "discriminator": [
        221,
        217,
        131,
        156,
        122,
        23,
        54,
        254
      ],
      "accounts": [
        {
          "name": "operator",
          "writable": true,
          "signer": true
        },
        {
          "name": "protocolConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  116,
                  111,
                  99,
                  111,
                  108,
                  95,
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
          "name": "mint"
        },
        {
          "name": "policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116,
                  95,
                  118,
                  50
                ]
              },
              {
                "kind": "account",
                "path": "operator"
              },
              {
                "kind": "arg",
                "path": "config.cohortId"
              }
            ]
          }
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "config",
          "type": {
            "defined": {
              "name": "cohortConfigV2"
            }
          }
        }
      ]
    },
    {
      "name": "initializeHybridCohortV2",
      "discriminator": [
        50,
        130,
        109,
        239,
        39,
        76,
        116,
        49
      ],
      "accounts": [
        {
          "name": "operator",
          "writable": true,
          "signer": true
        },
        {
          "name": "protocolConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  116,
                  111,
                  99,
                  111,
                  108,
                  95,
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
          "name": "mint"
        },
        {
          "name": "policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116,
                  95,
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  118,
                  50
                ]
              },
              {
                "kind": "account",
                "path": "operator"
              },
              {
                "kind": "arg",
                "path": "config.cohortId"
              }
            ]
          }
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "offer",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  111,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "purchaseVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  112,
                  117,
                  114,
                  99,
                  104,
                  97,
                  115,
                  101,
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
                "path": "offer"
              }
            ]
          }
        },
        {
          "name": "cashbackVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  99,
                  97,
                  115,
                  104,
                  98,
                  97,
                  99,
                  107,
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
                "path": "offer"
              }
            ]
          }
        },
        {
          "name": "creator"
        },
        {
          "name": "sponsor",
          "signer": true
        },
        {
          "name": "sponsorToken",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "config",
          "type": {
            "defined": {
              "name": "cohortConfigV2"
            }
          }
        },
        {
          "name": "price",
          "type": "u64"
        },
        {
          "name": "cashback",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initializeOpenCourseV2",
      "discriminator": [
        86,
        41,
        42,
        124,
        37,
        138,
        134,
        76
      ],
      "accounts": [
        {
          "name": "operator",
          "writable": true,
          "signer": true
        },
        {
          "name": "protocolConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  116,
                  111,
                  99,
                  111,
                  108,
                  95,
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
          "name": "mint"
        },
        {
          "name": "policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116,
                  95,
                  111,
                  112,
                  101,
                  110,
                  95,
                  118,
                  50
                ]
              },
              {
                "kind": "account",
                "path": "operator"
              },
              {
                "kind": "arg",
                "path": "config.cohortId"
              }
            ]
          }
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "schedule",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  108,
                  102,
                  95,
                  112,
                  97,
                  99,
                  101,
                  100,
                  95,
                  115,
                  99,
                  104,
                  101,
                  100,
                  117,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "rewardPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  105,
                  120,
                  101,
                  100,
                  95,
                  114,
                  101,
                  119,
                  97,
                  114,
                  100,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "config",
          "type": {
            "defined": {
              "name": "cohortConfigV2"
            }
          }
        },
        {
          "name": "courseDurationSeconds",
          "type": "i64"
        },
        {
          "name": "extensionSeconds",
          "type": "i64"
        }
      ]
    },
    {
      "name": "initializeProtocolConfig",
      "discriminator": [
        28,
        50,
        43,
        233,
        244,
        98,
        123,
        118
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "program",
          "address": "Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM"
        },
        {
          "name": "programData"
        },
        {
          "name": "protocolConfig",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  116,
                  111,
                  99,
                  111,
                  108,
                  95,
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
          "name": "maxSlashBps",
          "type": "u16"
        }
      ]
    },
    {
      "name": "initializeSelfPacedCohortV2",
      "discriminator": [
        100,
        163,
        215,
        63,
        69,
        2,
        211,
        41
      ],
      "accounts": [
        {
          "name": "operator",
          "writable": true,
          "signer": true
        },
        {
          "name": "protocolConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  116,
                  111,
                  99,
                  111,
                  108,
                  95,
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
          "name": "mint"
        },
        {
          "name": "policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116,
                  95,
                  115,
                  112,
                  95,
                  118,
                  50
                ]
              },
              {
                "kind": "account",
                "path": "operator"
              },
              {
                "kind": "arg",
                "path": "config.cohortId"
              }
            ]
          }
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "schedule",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  108,
                  102,
                  95,
                  112,
                  97,
                  99,
                  101,
                  100,
                  95,
                  115,
                  99,
                  104,
                  101,
                  100,
                  117,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "config",
          "type": {
            "defined": {
              "name": "cohortConfigV2"
            }
          }
        },
        {
          "name": "courseDurationSeconds",
          "type": "i64"
        },
        {
          "name": "extensionSeconds",
          "type": "i64"
        }
      ]
    },
    {
      "name": "openCommitment",
      "discriminator": [
        141,
        35,
        125,
        23,
        154,
        125,
        209,
        127
      ],
      "accounts": [
        {
          "name": "learner",
          "writable": true,
          "signer": true
        },
        {
          "name": "policy"
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "permit",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  101,
                  114,
                  109,
                  105,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "learnerToken",
          "writable": true
        },
        {
          "name": "commitment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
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
      "args": []
    },
    {
      "name": "openCommitmentV2",
      "discriminator": [
        108,
        103,
        157,
        106,
        59,
        120,
        83,
        254
      ],
      "accounts": [
        {
          "name": "learner",
          "writable": true,
          "signer": true
        },
        {
          "name": "policy"
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "permit",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  101,
                  114,
                  109,
                  105,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "learnerToken",
          "writable": true
        },
        {
          "name": "commitment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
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
      "args": []
    },
    {
      "name": "openCourseCommitmentV2",
      "discriminator": [
        32,
        68,
        65,
        17,
        246,
        11,
        151,
        219
      ],
      "accounts": [
        {
          "name": "learner",
          "writable": true,
          "signer": true
        },
        {
          "name": "policy",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116,
                  95,
                  111,
                  112,
                  101,
                  110,
                  95,
                  118,
                  50
                ]
              },
              {
                "kind": "account",
                "path": "policy.operator",
                "account": "cohortPolicyV2"
              },
              {
                "kind": "account",
                "path": "policy.config.cohortId",
                "account": "cohortPolicyV2"
              }
            ]
          },
          "relations": [
            "schedule",
            "bonusPool",
            "rewardPool"
          ]
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "learnerToken",
          "writable": true
        },
        {
          "name": "commitment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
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
        },
        {
          "name": "schedule",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  108,
                  102,
                  95,
                  112,
                  97,
                  99,
                  101,
                  100,
                  95,
                  115,
                  99,
                  104,
                  101,
                  100,
                  117,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusPool",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "rewardPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  105,
                  120,
                  101,
                  100,
                  95,
                  114,
                  101,
                  119,
                  97,
                  114,
                  100,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "rewardReceipt",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  105,
                  120,
                  101,
                  100,
                  95,
                  114,
                  101,
                  119,
                  97,
                  114,
                  100,
                  95,
                  114,
                  101,
                  99,
                  101,
                  105,
                  112,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "openHybridCommitmentV2",
      "discriminator": [
        208,
        35,
        110,
        107,
        139,
        87,
        4,
        176
      ],
      "accounts": [
        {
          "name": "learner",
          "writable": true,
          "signer": true
        },
        {
          "name": "policy",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116,
                  95,
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  118,
                  50
                ]
              },
              {
                "kind": "account",
                "path": "policy.operator",
                "account": "cohortPolicyV2"
              },
              {
                "kind": "account",
                "path": "policy.config.cohortId",
                "account": "cohortPolicyV2"
              }
            ]
          },
          "relations": [
            "offer"
          ]
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "permit",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  101,
                  114,
                  109,
                  105,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "learnerToken",
          "writable": true
        },
        {
          "name": "commitment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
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
        },
        {
          "name": "offer",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  111,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "purchaseVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  112,
                  117,
                  114,
                  99,
                  104,
                  97,
                  115,
                  101,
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
                "path": "offer"
              }
            ]
          }
        },
        {
          "name": "receipt",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  114,
                  101,
                  99,
                  101,
                  105,
                  112,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "openSelfPacedCommitmentV2",
      "discriminator": [
        251,
        43,
        99,
        113,
        4,
        215,
        219,
        58
      ],
      "accounts": [
        {
          "name": "learner",
          "writable": true,
          "signer": true
        },
        {
          "name": "policy",
          "relations": [
            "schedule"
          ]
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "permit",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  101,
                  114,
                  109,
                  105,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "learnerToken",
          "writable": true
        },
        {
          "name": "commitment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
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
        },
        {
          "name": "schedule",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  108,
                  102,
                  95,
                  112,
                  97,
                  99,
                  101,
                  100,
                  95,
                  115,
                  99,
                  104,
                  101,
                  100,
                  117,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "reclaimUnusedHybridCashbackV2",
      "discriminator": [
        126,
        12,
        66,
        237,
        123,
        202,
        29,
        109
      ],
      "accounts": [
        {
          "name": "policy",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116,
                  95,
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  118,
                  50
                ]
              },
              {
                "kind": "account",
                "path": "policy.operator",
                "account": "cohortPolicyV2"
              },
              {
                "kind": "account",
                "path": "policy.config.cohortId",
                "account": "cohortPolicyV2"
              }
            ]
          },
          "relations": [
            "offer"
          ]
        },
        {
          "name": "enrollment",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "offer",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  111,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "cashbackVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  99,
                  97,
                  115,
                  104,
                  98,
                  97,
                  99,
                  107,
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
                "path": "offer"
              }
            ]
          }
        },
        {
          "name": "sponsorToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "offer.sponsor",
                "account": "hybridOffer"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
        }
      ],
      "args": []
    },
    {
      "name": "recordPass",
      "discriminator": [
        248,
        192,
        134,
        235,
        81,
        169,
        245,
        88
      ],
      "accounts": [
        {
          "name": "verifier",
          "signer": true
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "submissionReceivedAt",
          "type": "i64"
        }
      ]
    },
    {
      "name": "recordPassV2",
      "discriminator": [
        243,
        49,
        249,
        104,
        217,
        150,
        250,
        235
      ],
      "accounts": [
        {
          "name": "verifier",
          "signer": true
        },
        {
          "name": "policy",
          "relations": [
            "commitment",
            "bonusPool"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        },
        {
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "submissionReceivedAt",
          "type": "i64"
        }
      ]
    },
    {
      "name": "recordProvisionalFail",
      "discriminator": [
        226,
        161,
        49,
        174,
        203,
        164,
        52,
        52
      ],
      "accounts": [
        {
          "name": "verifier",
          "signer": true
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "recordProvisionalFailV2",
      "discriminator": [
        141,
        228,
        232,
        56,
        213,
        227,
        58,
        99
      ],
      "accounts": [
        {
          "name": "verifier",
          "signer": true
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "requestWithdrawal",
      "discriminator": [
        251,
        85,
        121,
        205,
        56,
        201,
        12,
        177
      ],
      "accounts": [
        {
          "name": "learner",
          "signer": true,
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "requestWithdrawalV2",
      "discriminator": [
        193,
        45,
        7,
        114,
        117,
        241,
        11,
        13
      ],
      "accounts": [
        {
          "name": "learner",
          "signer": true,
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "resolveAppeal",
      "discriminator": [
        225,
        133,
        69,
        13,
        240,
        143,
        68,
        170
      ],
      "accounts": [
        {
          "name": "reviewer",
          "signer": true
        },
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "outcome",
          "type": {
            "defined": {
              "name": "outcome"
            }
          }
        }
      ]
    },
    {
      "name": "resolveAppealV2",
      "discriminator": [
        69,
        226,
        125,
        75,
        233,
        30,
        2,
        143
      ],
      "accounts": [
        {
          "name": "reviewer",
          "signer": true
        },
        {
          "name": "policy",
          "relations": [
            "commitment",
            "bonusPool"
          ]
        },
        {
          "name": "commitment",
          "writable": true
        },
        {
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "outcome",
          "type": {
            "defined": {
              "name": "outcome"
            }
          }
        }
      ]
    },
    {
      "name": "setEnrollmentPaused",
      "discriminator": [
        27,
        76,
        245,
        5,
        109,
        180,
        239,
        157
      ],
      "accounts": [
        {
          "name": "operator",
          "signer": true,
          "relations": [
            "policy"
          ]
        },
        {
          "name": "policy"
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "paused",
          "type": "bool"
        }
      ]
    },
    {
      "name": "setEnrollmentPausedV2",
      "discriminator": [
        255,
        225,
        60,
        228,
        163,
        217,
        177,
        65
      ],
      "accounts": [
        {
          "name": "operator",
          "signer": true,
          "relations": [
            "policy"
          ]
        },
        {
          "name": "policy"
        },
        {
          "name": "enrollment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  110,
                  114,
                  111,
                  108,
                  108,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "paused",
          "type": "bool"
        }
      ]
    },
    {
      "name": "settleCommitment",
      "discriminator": [
        131,
        217,
        252,
        92,
        136,
        78,
        89,
        78
      ],
      "accounts": [
        {
          "name": "policy",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "commitment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "learner",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "mint"
        },
        {
          "name": "learnerToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "learner"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "slashToken",
          "writable": true,
          "optional": true
        }
      ],
      "args": []
    },
    {
      "name": "settleCommitmentV2",
      "discriminator": [
        144,
        77,
        161,
        108,
        23,
        125,
        146,
        243
      ],
      "accounts": [
        {
          "name": "policy",
          "relations": [
            "commitment",
            "bonusPool"
          ]
        },
        {
          "name": "commitment",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          }
        },
        {
          "name": "learner",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "mint"
        },
        {
          "name": "learnerToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "learner"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
              }
            ]
          }
        },
        {
          "name": "bonusPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
        }
      ],
      "args": []
    },
    {
      "name": "settleFixedRewardV2",
      "discriminator": [
        49,
        56,
        17,
        223,
        83,
        101,
        228,
        170
      ],
      "accounts": [
        {
          "name": "policy",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116,
                  95,
                  111,
                  112,
                  101,
                  110,
                  95,
                  118,
                  50
                ]
              },
              {
                "kind": "account",
                "path": "policy.operator",
                "account": "cohortPolicyV2"
              },
              {
                "kind": "account",
                "path": "policy.config.cohortId",
                "account": "cohortPolicyV2"
              }
            ]
          },
          "relations": [
            "commitment",
            "bonusPool",
            "rewardPool"
          ]
        },
        {
          "name": "commitment",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          },
          "relations": [
            "rewardReceipt"
          ]
        },
        {
          "name": "bonusPool",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "bonusPool"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "rewardPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  105,
                  120,
                  101,
                  100,
                  95,
                  114,
                  101,
                  119,
                  97,
                  114,
                  100,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "rewardReceipt",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  105,
                  120,
                  101,
                  100,
                  95,
                  114,
                  101,
                  119,
                  97,
                  114,
                  100,
                  95,
                  114,
                  101,
                  99,
                  101,
                  105,
                  112,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "learner",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "learnerToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "learner"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
        }
      ],
      "args": []
    },
    {
      "name": "settleHybridPaymentV2",
      "discriminator": [
        79,
        138,
        178,
        216,
        44,
        174,
        87,
        204
      ],
      "accounts": [
        {
          "name": "policy",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  104,
                  111,
                  114,
                  116,
                  95,
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  118,
                  50
                ]
              },
              {
                "kind": "account",
                "path": "policy.operator",
                "account": "cohortPolicyV2"
              },
              {
                "kind": "account",
                "path": "policy.config.cohortId",
                "account": "cohortPolicyV2"
              }
            ]
          },
          "relations": [
            "commitment",
            "offer"
          ]
        },
        {
          "name": "commitment",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  116,
                  109,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              },
              {
                "kind": "account",
                "path": "learner"
              }
            ]
          },
          "relations": [
            "receipt"
          ]
        },
        {
          "name": "offer",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  111,
                  102,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "policy"
              }
            ]
          }
        },
        {
          "name": "receipt",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  114,
                  101,
                  99,
                  101,
                  105,
                  112,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "commitment"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "purchaseVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  112,
                  117,
                  114,
                  99,
                  104,
                  97,
                  115,
                  101,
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
                "path": "offer"
              }
            ]
          }
        },
        {
          "name": "cashbackVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  104,
                  121,
                  98,
                  114,
                  105,
                  100,
                  95,
                  99,
                  97,
                  115,
                  104,
                  98,
                  97,
                  99,
                  107,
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
                "path": "offer"
              }
            ]
          }
        },
        {
          "name": "learner",
          "relations": [
            "commitment"
          ]
        },
        {
          "name": "learnerToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "learner"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "creatorToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "offer.creator",
                "account": "hybridOffer"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
          "name": "sponsorToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "offer.sponsor",
                "account": "hybridOffer"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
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
        }
      ],
      "args": []
    },
    {
      "name": "updateProtocolConfig",
      "discriminator": [
        197,
        97,
        123,
        54,
        221,
        168,
        11,
        135
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true,
          "relations": [
            "protocolConfig"
          ]
        },
        {
          "name": "protocolConfig",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  116,
                  111,
                  99,
                  111,
                  108,
                  95,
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
          "name": "maxSlashBps",
          "type": "u16"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "bonusClaim",
      "discriminator": [
        141,
        83,
        181,
        93,
        190,
        95,
        196,
        102
      ]
    },
    {
      "name": "cohortBonusPool",
      "discriminator": [
        171,
        236,
        217,
        90,
        17,
        252,
        108,
        157
      ]
    },
    {
      "name": "cohortEnrollment",
      "discriminator": [
        145,
        67,
        183,
        53,
        90,
        67,
        25,
        115
      ]
    },
    {
      "name": "cohortPolicy",
      "discriminator": [
        111,
        26,
        25,
        151,
        1,
        60,
        114,
        165
      ]
    },
    {
      "name": "cohortPolicyV2",
      "discriminator": [
        40,
        120,
        217,
        154,
        31,
        151,
        78,
        49
      ]
    },
    {
      "name": "commitment",
      "discriminator": [
        61,
        112,
        129,
        128,
        24,
        147,
        77,
        87
      ]
    },
    {
      "name": "commitmentExtension",
      "discriminator": [
        89,
        69,
        48,
        101,
        124,
        201,
        218,
        167
      ]
    },
    {
      "name": "enrollmentPermit",
      "discriminator": [
        208,
        192,
        100,
        202,
        47,
        17,
        193,
        200
      ]
    },
    {
      "name": "fixedRewardPool",
      "discriminator": [
        18,
        134,
        165,
        50,
        40,
        87,
        195,
        31
      ]
    },
    {
      "name": "fixedRewardReceipt",
      "discriminator": [
        49,
        187,
        82,
        148,
        129,
        96,
        187,
        91
      ]
    },
    {
      "name": "hybridOffer",
      "discriminator": [
        44,
        4,
        98,
        111,
        186,
        204,
        135,
        163
      ]
    },
    {
      "name": "hybridReceipt",
      "discriminator": [
        166,
        128,
        15,
        201,
        26,
        142,
        119,
        194
      ]
    },
    {
      "name": "protocolConfig",
      "discriminator": [
        207,
        91,
        250,
        28,
        152,
        179,
        215,
        209
      ]
    },
    {
      "name": "selfPacedSchedule",
      "discriminator": [
        66,
        240,
        192,
        48,
        27,
        93,
        227,
        248
      ]
    }
  ],
  "events": [
    {
      "name": "incidentCancelledV2",
      "discriminator": [
        113,
        72,
        104,
        171,
        74,
        209,
        6,
        24
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "invalidPolicy",
      "msg": "The cohort policy is invalid."
    },
    {
      "code": 6001,
      "name": "wrongMintDecimals",
      "msg": "The test mint must use six decimals."
    },
    {
      "code": 6002,
      "name": "wrongMint",
      "msg": "The mint differs from the cohort policy."
    },
    {
      "code": 6003,
      "name": "unauthorizedOperator",
      "msg": "Only the cohort operator may perform this action."
    },
    {
      "code": 6004,
      "name": "unauthorizedVerifier",
      "msg": "Only the assigned verifier may record the initial result."
    },
    {
      "code": 6005,
      "name": "enrollmentClosed",
      "msg": "Enrollment is closed."
    },
    {
      "code": 6006,
      "name": "enrollmentCapReached",
      "msg": "The cohort has reached its enrollment cap."
    },
    {
      "code": 6007,
      "name": "commitmentNotActive",
      "msg": "The commitment is not active."
    },
    {
      "code": 6008,
      "name": "reviewExpired",
      "msg": "The review window has expired."
    },
    {
      "code": 6009,
      "name": "invalidSubmissionTime",
      "msg": "The submission receipt is outside the allowed window."
    },
    {
      "code": 6010,
      "name": "commitmentNotFinal",
      "msg": "The commitment has no unsettled final outcome."
    },
    {
      "code": 6011,
      "name": "withdrawalClosed",
      "msg": "Withdrawal is closed or already recorded."
    },
    {
      "code": 6012,
      "name": "cutoffPending",
      "msg": "Submission cutoff has not been reached."
    },
    {
      "code": 6013,
      "name": "wrongCommitmentState",
      "msg": "This action is unavailable in the current commitment state."
    },
    {
      "code": 6014,
      "name": "appealExpired",
      "msg": "The appeal or appeal review deadline has passed."
    },
    {
      "code": 6015,
      "name": "windowStillOpen",
      "msg": "The deadline has not been reached."
    },
    {
      "code": 6016,
      "name": "invalidSlashDestination",
      "msg": "Provide the slash recipient's associated token account."
    },
    {
      "code": 6017,
      "name": "unauthorizedReviewer",
      "msg": "Only the assigned appeal reviewer may resolve an appeal."
    },
    {
      "code": 6018,
      "name": "unauthorizedProtocol",
      "msg": "Only the protocol authority may manage the protocol configuration."
    },
    {
      "code": 6019,
      "name": "slashCapExceeded",
      "msg": "The slash rate exceeds the protocol cap."
    },
    {
      "code": 6020,
      "name": "invalidPoolRoles",
      "msg": "The cohort roles must have separate valid addresses."
    },
    {
      "code": 6021,
      "name": "invalidPoolDestination",
      "msg": "Provide the policy's canonical pool destination token account."
    },
    {
      "code": 6022,
      "name": "poolNotOpen",
      "msg": "The bonus pool is not open."
    },
    {
      "code": 6023,
      "name": "poolNotReady",
      "msg": "Enrollment must be closed and every commitment settled."
    },
    {
      "code": 6024,
      "name": "poolNotFinalized",
      "msg": "The bonus pool is not finalized or is already closed."
    },
    {
      "code": 6025,
      "name": "bonusClaimExpired",
      "msg": "The bonus claim window has expired."
    },
    {
      "code": 6026,
      "name": "noBonusAvailable",
      "msg": "There is no payable bonus for this commitment."
    },
    {
      "code": 6027,
      "name": "bonusClaimWindowOpen",
      "msg": "The bonus claim window is still open."
    },
    {
      "code": 6028,
      "name": "poolAccounting",
      "msg": "Bonus pool accounting exceeded its bounds."
    },
    {
      "code": 6029,
      "name": "missingIncidentReason",
      "msg": "Provide a nonzero incident reason hash."
    },
    {
      "code": 6030,
      "name": "incidentWindowClosed",
      "msg": "The incident cancellation window has expired."
    },
    {
      "code": 6031,
      "name": "wrongCohortMode",
      "msg": "Use the commitment instruction for this cohort mode."
    },
    {
      "code": 6032,
      "name": "extensionClosed",
      "msg": "The commitment can no longer be extended."
    },
    {
      "code": 6033,
      "name": "invalidHybridAmounts",
      "msg": "The hybrid price, cashback, or reserve is outside its allowed bounds."
    },
    {
      "code": 6034,
      "name": "principalNotSettled",
      "msg": "Settle the commitment principal before settling its hybrid payment."
    },
    {
      "code": 6035,
      "name": "hybridPaymentAlreadySettled",
      "msg": "The hybrid payment has already been settled."
    },
    {
      "code": 6036,
      "name": "unusedHybridCashbackAlreadyReclaimed",
      "msg": "Unused hybrid cashback has already been reclaimed."
    },
    {
      "code": 6037,
      "name": "rewardPoolInsufficient",
      "msg": "The reward pool does not have enough unreserved funds."
    },
    {
      "code": 6038,
      "name": "fixedRewardAlreadySettled",
      "msg": "This fixed reward has already been settled."
    },
    {
      "code": 6039,
      "name": "fixedRewardPrincipalNotSettled",
      "msg": "Settle the commitment principal before settling its fixed reward."
    }
  ],
  "types": [
    {
      "name": "bonusClaim",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "commitment",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "claimedAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "bonusPoolStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "open"
          },
          {
            "name": "finalized"
          },
          {
            "name": "closed"
          }
        ]
      }
    },
    {
      "name": "cohortBonusPool",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "bonusPoolStatus"
              }
            }
          },
          {
            "name": "settledCount",
            "type": "u32"
          },
          {
            "name": "passingStakeTotal",
            "type": "u64"
          },
          {
            "name": "slashRecorded",
            "type": "u64"
          },
          {
            "name": "feeAmount",
            "type": "u64"
          },
          {
            "name": "bonusBudget",
            "type": "u64"
          },
          {
            "name": "bonusPaid",
            "type": "u64"
          },
          {
            "name": "snapshotAt",
            "type": "i64"
          },
          {
            "name": "claimDeadlineAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "cohortConfig",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "cohortId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "principal",
            "type": "u64"
          },
          {
            "name": "slashBps",
            "type": "u16"
          },
          {
            "name": "slashDestination",
            "type": "pubkey"
          },
          {
            "name": "enrollmentOpensAt",
            "type": "i64"
          },
          {
            "name": "enrollmentClosesAt",
            "type": "i64"
          },
          {
            "name": "courseDeadlineAt",
            "type": "i64"
          },
          {
            "name": "reviewSeconds",
            "type": "i64"
          },
          {
            "name": "appealSeconds",
            "type": "i64"
          },
          {
            "name": "appealReviewSeconds",
            "type": "i64"
          },
          {
            "name": "enrollmentCap",
            "type": "u32"
          },
          {
            "name": "rubricVersion",
            "type": "string"
          },
          {
            "name": "verifier",
            "type": "pubkey"
          },
          {
            "name": "appealReviewer",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "cohortConfigV2",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "cohortId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "principal",
            "type": "u64"
          },
          {
            "name": "slashBps",
            "type": "u16"
          },
          {
            "name": "enrollmentOpensAt",
            "type": "i64"
          },
          {
            "name": "enrollmentClosesAt",
            "type": "i64"
          },
          {
            "name": "courseDeadlineAt",
            "type": "i64"
          },
          {
            "name": "reviewSeconds",
            "type": "i64"
          },
          {
            "name": "appealSeconds",
            "type": "i64"
          },
          {
            "name": "appealReviewSeconds",
            "type": "i64"
          },
          {
            "name": "enrollmentCap",
            "type": "u32"
          },
          {
            "name": "rubricVersion",
            "type": "string"
          },
          {
            "name": "verifier",
            "type": "pubkey"
          },
          {
            "name": "appealReviewer",
            "type": "pubkey"
          },
          {
            "name": "reserve",
            "type": "pubkey"
          },
          {
            "name": "feeDestination",
            "type": {
              "option": "pubkey"
            }
          },
          {
            "name": "protocolFeeBps",
            "type": "u16"
          },
          {
            "name": "bonusCapBps",
            "type": "u16"
          },
          {
            "name": "poolFinalizeDeadlineAt",
            "type": "i64"
          },
          {
            "name": "claimDurationSeconds",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "cohortEnrollment",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "count",
            "type": "u32"
          },
          {
            "name": "paused",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "cohortPolicy",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "operator",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "tokenProgram",
            "type": "pubkey"
          },
          {
            "name": "config",
            "type": {
              "defined": {
                "name": "cohortConfig"
              }
            }
          }
        ]
      }
    },
    {
      "name": "cohortPolicyV2",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "operator",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "tokenProgram",
            "type": "pubkey"
          },
          {
            "name": "maxSlashBps",
            "type": "u16"
          },
          {
            "name": "config",
            "type": {
              "defined": {
                "name": "cohortConfigV2"
              }
            }
          }
        ]
      }
    },
    {
      "name": "commitment",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "learner",
            "type": "pubkey"
          },
          {
            "name": "principal",
            "type": "u64"
          },
          {
            "name": "state",
            "type": {
              "defined": {
                "name": "commitmentState"
              }
            }
          },
          {
            "name": "outcome",
            "type": {
              "option": {
                "defined": {
                  "name": "outcome"
                }
              }
            }
          },
          {
            "name": "funds",
            "type": {
              "option": {
                "defined": {
                  "name": "finalFunds"
                }
              }
            }
          },
          {
            "name": "lockedAt",
            "type": "i64"
          },
          {
            "name": "cutoffAt",
            "type": "i64"
          },
          {
            "name": "reviewDueAt",
            "type": "i64"
          },
          {
            "name": "finalizedAt",
            "type": {
              "option": "i64"
            }
          },
          {
            "name": "settledAt",
            "type": {
              "option": "i64"
            }
          },
          {
            "name": "withdrawnAt",
            "type": {
              "option": "i64"
            }
          },
          {
            "name": "appealClosesAt",
            "type": {
              "option": "i64"
            }
          },
          {
            "name": "appealReviewDueAt",
            "type": {
              "option": "i64"
            }
          }
        ]
      }
    },
    {
      "name": "commitmentExtension",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "commitment",
            "type": "pubkey"
          },
          {
            "name": "usedAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "commitmentState",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "active"
          },
          {
            "name": "provisionalFail"
          },
          {
            "name": "appealed"
          },
          {
            "name": "final"
          },
          {
            "name": "settled"
          }
        ]
      }
    },
    {
      "name": "enrollmentPermit",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "learner",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "finalFunds",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "refund",
            "type": "u64"
          },
          {
            "name": "slash",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "fixedRewardPool",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "reserved",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "fixedRewardReceipt",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "commitment",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "settledAt",
            "type": {
              "option": "i64"
            }
          }
        ]
      }
    },
    {
      "name": "hybridOffer",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "sponsor",
            "type": "pubkey"
          },
          {
            "name": "price",
            "type": "u64"
          },
          {
            "name": "cashback",
            "type": "u64"
          },
          {
            "name": "unusedCashbackReclaimed",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "hybridReceipt",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "commitment",
            "type": "pubkey"
          },
          {
            "name": "settledAt",
            "type": {
              "option": "i64"
            }
          }
        ]
      }
    },
    {
      "name": "incidentCancelledV2",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "commitment",
            "type": "pubkey"
          },
          {
            "name": "reasonHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "outcome",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "pass"
          },
          {
            "name": "fail"
          },
          {
            "name": "cancelled"
          }
        ]
      }
    },
    {
      "name": "protocolConfig",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "maxSlashBps",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "selfPacedSchedule",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "courseDurationSeconds",
            "type": "i64"
          },
          {
            "name": "extensionSeconds",
            "type": "i64"
          }
        ]
      }
    }
  ]
};
