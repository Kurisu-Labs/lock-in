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
    }
  ],
  "accounts": [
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
    }
  ],
  "types": [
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
    }
  ]
};
