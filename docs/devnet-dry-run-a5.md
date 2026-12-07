# Lock-In A5 devnet dry run

[Issue #6](https://github.com/Kurisu-Labs/lock-in/issues/6) tracks the devnet integration. Rakha owns program setup and role transactions. Arya owns the Phantom, Next.js, and Supabase learner flow.

Use the [A5 closing runbook](a5-closing-runbook.md) for the remaining devnet scenarios and the evidence needed to close the issue.

## Preparation

| Item | Status |
| --- | --- |
| Program binary | [Executable on Solana Devnet](https://explorer.solana.com/address/Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM?cluster=devnet) |
| Legacy SPL Token test mint | [hqD32Loe4hw3XCsYtCgm5mMFQNXyDf9bfHgyzkZbBUG](https://explorer.solana.com/address/hqD32Loe4hw3XCsYtCgm5mMFQNXyDf9bfHgyzkZbBUG?cluster=devnet), 6 decimals |
| Learner setup | Four Phantom wallets funded with 20 test tokens and 0.02 test SOL each |
| Cohort, permits, and invitations | Verified across the Devnet dry-run cohorts below |
| A6 role owners | Rakha handles initial review. Arya handles learner support and appeals for cases he did not review initially. |

Keys for the deployer, operator, verifier, appeal reviewer, slash destination, and relayer stay on Rakha's machine. Keep the slash destination ATA absent at first so the recovery run can create it. Share only public settings with Arya.

## Start when Arya is ready

Put the approved learner public keys in `.env.devnet-keys/a5-wallets.json` as a JSON array. The script uses the existing local `deployer-keypair.json` in that same ignored directory. From the repository root:

```sh
npm run a5:devnet -- status
npm run a5:devnet -- check-open
```

`prepare` creates or verifies the test mint and funds missing learner and role balances. `check-open` simulates the cohort and permits against devnet without broadcasting. When both owners are present and the app and database are ready, run:

```sh
npm run a5:devnet -- open dry-run-1
```

One transaction initializes the cohort and grants all permits. Send Arya `.env.devnet-keys/dry-run-1-public.env` and keep the public JSON in `.env.devnet-keys/dry-run-1-handoff.json` for the evidence log. The app needs its own Supabase connection and session secret. Add the same wallets to the database with `npm run ops -- invite --wallet <pubkey>` after setting the cohort address. Install the database migrations before starting the timed session.

The program clock sets a 15-minute enrollment and course deadline. Initial review, appeal, and appeal review each run for three minutes. Rakha runs `npm run ops` with the local role files and the shared dry-run database. Record the learner-facing reason in the database before publishing a provisional failure. Agree when to stop the worker so it does not settle a transaction before Arya exercises manual claim.

On Rakha's machine, point the operator CLI and worker at the following files using absolute paths from this checkout:

| Variable | Filename in `.env.devnet-keys/` |
| --- | --- |
| `LOCKIN_OPERATOR_KEYPAIR` | `a5-operator-keypair.json` |
| `LOCKIN_VERIFIER_KEYPAIR` | `a5-verifier-keypair.json` |
| `LOCKIN_REVIEWER_KEYPAIR` | `a5-reviewer-keypair.json` |
| `LOCKIN_RELAYER_KEYPAIR` | `a5-relayer-keypair.json` |

Use a fifth wallet or a second cohort for the appeal timeout. The wallet used for initial review timeout cannot exercise appeal timeout on that same commitment. If using a second cohort, open a new run name when ready and switch the app to its new policy address.

## Evidence to capture

The second dry-run cohort proved the initial-review timeout refund on Devnet. The learner locked 20 test tokens and submitted twice. No pass was recorded because both submissions linked to the repository homepage. The worker cancelled the timed-out commitment and settled it. The learner ATA held 20 test tokens afterward, the vault held 0, and slash was 0.

- [Learner lock](https://explorer.solana.com/tx/5Zh4ijrNQMq4RTUEpcUkJ47Qf3RH83rQ5SCByRfrB8HjQriJgJwt86kidrcYyjEytnYLxTAubZ4Ec3VGDi51wJsY?cluster=devnet)
- [Timeout cancellation](https://explorer.solana.com/tx/35YEqV5ZURU93ERX1saHhnf99S4hSP4Mg1ymUbzTP9pURDX1UPzj2ysXrBehNaJN5SWLt9b59eyXHWYfKMm7dR5y?cluster=devnet)
- [Full refund settlement](https://explorer.solana.com/tx/531cxUNSTVdPQpUyBaRjHqMP1jBMTpFQWoYEhU6KiN8AvUW1gWss3rvqfnPuXkJX4sKLYVyw8P6LSJyEG4CS7ePt?cluster=devnet)

The third dry-run cohort proved the pass path on Devnet. Arya locked 20 test tokens and submitted before cutoff with three correct answers and an accepted artifact. The verifier recorded `PASS`, then the worker settled the same commitment. Confirmed on-chain balances showed 20 test tokens in the learner ATA, 0 in the vault, and 0 slash. The worker reported zero reconciliation mismatches.

- [Third cohort](https://explorer.solana.com/address/AtxiTNPAz8RWuTQLChLAtbLTYf2zb7tYPv5uSiaPwkRk?cluster=devnet)
- [Learner lock](https://explorer.solana.com/tx/XLK9tU5dB379usHfzSw2aAG9EyXkjQR53h4TkoNr45hoKqwko5sNGEiwn1ADTpJr97CdAfQctfbGytFQc6KXUca?cluster=devnet)
- [Verifier pass decision](https://explorer.solana.com/tx/3jaeB5YSmwZaZJnePXV4wVXfyFuJhb7pkd3Nk6NKQwbKnJTDMpszwhbxvpZXAbsZk9VHamyv7eDQo6mqY2KHx9BB?cluster=devnet)
- [Pass refund settlement](https://explorer.solana.com/tx/2D99fY5fg7fHmz8RW2RG3fiKmDtzW57fyY1h4EPbkPpFAi65NTiUknFZgGcGE4TMYfXd1Zg66w6fYtaUazE7Pm6B?cluster=devnet)

| Scenario | Expected refund | Expected slash | Devnet evidence |
| --- | ---: | ---: | --- |
| Pass | 20 | 0 | Verified in the third Devnet dry run. |
| Unappealed failure | 10 | 10 | Verified in the automated E2E cohort, including early claim rejection and slash ATA creation. |
| Overturned appeal | 20 | 0 | Verified in the automated E2E cohort, including repeat settlement rejection. |
| Early withdrawal and initial review timeout | 20 | 0 | Verified, including manual claim with enrollment paused and learner ATA recovery. |
| Appeal review timeout | 20 | 0 | Verified in the dedicated Devnet cohort, including rejection before the deadline. |

Save the cohort and mint addresses, role public keys, exact UTC deadlines, and signatures from the setup handoff. Add signatures for each successful action and the logs for expected rejections. Run `npm run ops -- reconcile` against the dry-run cohort and record how each commitment satisfies `principal = refund + slash`.

## Automated E2E cohort

[Cohort 7TqRt1sGE2Hh5oqS4mLweuEj3hYDt3P456mPgH1EMeNb](https://explorer.solana.com/address/7TqRt1sGE2Hh5oqS4mLweuEj3hYDt3P456mPgH1EMeNb?cluster=devnet) used four learner wallets. All four reached `SETTLED`. The reconciliation returned 80 principal, 70 refund, 10 slash, and zero mismatches. Each vault ended at zero.

| Wallet | Outcome | Refund | Slash | Confirmed devnet evidence |
| --- | --- | ---: | ---: | --- |
| Wallet 1 | PASS | 20 | 0 | [Settlement](https://explorer.solana.com/tx/5ssS3DuZFurtCJwHbxUrEGM3NWUBVQxeALPkNwDdYo6yUq85TwrEMfLh4Hpc7aBfguJ51g77s9RLBxHqQ5vnwiQt?cluster=devnet) · [Verifier pass](https://explorer.solana.com/tx/5C1vBYMMKiREo5jiQnbEfUWpLW5Ajt9Unrun7Z2gzMyRfs2qQUvqLGNJx8jjBW7TMtdgqKQVqGcQPLfuUSe6ZY7a?cluster=devnet) · [Lock](https://explorer.solana.com/tx/5TcRAK43cwKA3yYL1XKpx4JNYnTg9eu5nPAoxYfopQxcQfUKX1KPJrRcNJELxYnQ6Umg5nx6wVKjRwRJVo7Yjkvt?cluster=devnet) |
| Wallet 2 | FAIL | 10 | 10 | [Manual claim](https://explorer.solana.com/tx/5WAKXMkk3dBz7FYQthRAYbxURRbhwkpLqucyqChrvFfRfwSLFxyMyaKMGmWVeXU1HkDx9tJ2S6UCXg6Nm6WTJTD8?cluster=devnet) · [Unappealed finalization](https://explorer.solana.com/tx/5Qdz7XwhETZQQ9bEGTyw8SQ1yYF7M5ZVz39SCyMgYGp3wUD1ffkrt4Mj92gifJYT6UPPEuUjov1xMqyvxvtYAKC3?cluster=devnet) · [Provisional fail](https://explorer.solana.com/tx/2rXTKRaL4VL7EzMGUJaAGSYD2RifexmLHeoCm1qnN8eNa7xUR4e6ez8JWFFcuYSXmtHFPCQNgsAAnYYxq91n1eJg?cluster=devnet) · [Lock](https://explorer.solana.com/tx/34a3yz9c99SCsaF34JbuwfTEgGxgEZBH4c3cXGXWVigxen59qYtvu1pUqKcgmr2ApsBoSCWrv78qeb8bwcFHK32t?cluster=devnet) |
| Wallet 3 | PASS | 20 | 0 | [Manual claim](https://explorer.solana.com/tx/5T8xBW1tzzcJrjdLmjaT1FanocjDaSEM9JYt8WdU77sX54jEwM8rmAH27GESy3KKf1YpanVHacRRp5hsDYj3ELUP?cluster=devnet) · [Appeal resolution](https://explorer.solana.com/tx/3LhdSHoxRxAepGLPjdzJctV8Mv88oX7FReBC9Xd8vAwmNALPHinARhXsqV7KoJ7nsToUqC6SoUaC33cqegbM5qkp?cluster=devnet) · [Appeal](https://explorer.solana.com/tx/RbH59m7YePpnzYNNE8qgEhy6awyVNxebu7atsCTgckMNKrkyysdT9exZQb3CMLUBWHvAXU4RUwN6apTSE9ZJdCJ?cluster=devnet) · [Provisional fail](https://explorer.solana.com/tx/2AArYbL8bcUxE1c5SNZW9Veo3QTwRiiF4fR5Ebw4CCGnGhoBqUznzgZ3SntuEgpd4aTrDQSJgcZXPriuhYHEJBic?cluster=devnet) · [Lock](https://explorer.solana.com/tx/36pkUvZx4tds3f8FK8kSM63LpSRzRA7Fp17JdnpsPLnFUZpj5Bosqtuq6Mz5z15vhnKNvJXdt5s3VDvpm2UN56re?cluster=devnet) |
| Wallet 4 | CANCELLED | 20 | 0 | [Manual recovery claim](https://explorer.solana.com/tx/21GoxVo1Li3V5kQY8KqmMiPanCAg3aYNa17zCVmWtKJKnJ6pA3YnCLmR8sYJ7s47FEFdAkYf3HwzLkyPKhhjEm1n?cluster=devnet) · [Initial review timeout](https://explorer.solana.com/tx/agRZpDY5zf6FooRFDks2n27BobwzPajieNQB9rJThFuNK8ZESZYSXn4TbFvgrPYHzF7r1bEsr3MAsfSob8rsfJS?cluster=devnet) · [Withdrawal](https://explorer.solana.com/tx/2cuyEcJqhoJFwYz4wUBkvjD5tUA7fBtWTCm7NgRt3s5d2KTBadZGZfFksHkC2JuG8r3UjZzahFZrtCFejBgXw3MF?cluster=devnet) · [Lock](https://explorer.solana.com/tx/22fgsNTSvzMrdGSAFhNm3shG7SH2nSJSs3pB4YARMBe8XCrb69UQtuJikKc6HAWSNnKfX8mDKbomMydTvS7AwdGR?cluster=devnet) |

Wallet 2 attempted early settlement in simulation. The program rejected it with `CommitmentNotFinal` while the appeal window was open and the vault still held 20. After [enrollment pause](https://explorer.solana.com/tx/p1D2FaAq4FgkPZkCYGoaDGg6rfNVkU9ZS4dBidcAboERBoDqMULSFmysZKJMb4gJ3cgQWh2xaMTj1GfCK6nsQJw?cluster=devnet), the wallet 2 learner paid for the manual claim and the slash ATA was created. The wallet 4 learner paid for the manual claim and recreated the closed learner ATA. The worker did not execute either claim.

An additional wallet 3 settlement simulation was rejected with `CommitmentNotFinal`. The wallet 4 timeout was the initial review timeout after withdrawal. A separate cohort exercised appeal review timeout.

### Finalized operator-side transactions

| Role | Action | Devnet transaction |
| --- | --- | --- |
| Operator | Initialize cohort and grant all four permits atomically | [Setup](https://explorer.solana.com/tx/2ggwj8b369fbmTnkfaE6jevmxfdxxy13PfvBABzrsgRdedrQc5e7RSVVhLmVEjX3XnCf4ypNbYqM6xrVEZd1tvtG?cluster=devnet) |
| Operator | Pause enrollment after four locks | [Pause](https://explorer.solana.com/tx/p1D2FaAq4FgkPZkCYGoaDGg6rfNVkU9ZS4dBidcAboERBoDqMULSFmysZKJMb4gJ3cgQWh2xaMTj1GfCK6nsQJw?cluster=devnet) |
| Verifier | Record `PASS` for wallet 1 | [Wallet 1 pass](https://explorer.solana.com/tx/5C1vBYMMKiREo5jiQnbEfUWpLW5Ajt9Unrun7Z2gzMyRfs2qQUvqLGNJx8jjBW7TMtdgqKQVqGcQPLfuUSe6ZY7a?cluster=devnet) |
| Verifier | Record provisional failures for wallets 2 and 3 | [Wallet 2 provisional fail](https://explorer.solana.com/tx/2rXTKRaL4VL7EzMGUJaAGSYD2RifexmLHeoCm1qnN8eNa7xUR4e6ez8JWFFcuYSXmtHFPCQNgsAAnYYxq91n1eJg?cluster=devnet) · [Wallet 3 provisional fail](https://explorer.solana.com/tx/2AArYbL8bcUxE1c5SNZW9Veo3QTwRiiF4fR5Ebw4CCGnGhoBqUznzgZ3SntuEgpd4aTrDQSJgcZXPriuhYHEJBic?cluster=devnet) |
| Appeal reviewer | Resolve wallet 3 appeal as `PASS` | [Appeal resolution](https://explorer.solana.com/tx/3LhdSHoxRxAepGLPjdzJctV8Mv88oX7FReBC9Xd8vAwmNALPHinARhXsqV7KoJ7nsToUqC6SoUaC33cqegbM5qkp?cluster=devnet) |
| Relayer signer | Settle wallet 1 in a single targeted transaction with the worker offline | [Wallet 1 settlement](https://explorer.solana.com/tx/5ssS3DuZFurtCJwHbxUrEGM3NWUBVQxeALPkNwDdYo6yUq85TwrEMfLh4Hpc7aBfguJ51g77s9RLBxHqQ5vnwiQt?cluster=devnet) |

The configured slash destination is `AxoQesC5aXG176g6BrhE2y4D6ouHes6i9vYJKyFNGRup`. Its canonical ATA for the test mint is `2oJhbDZBiXZQi1LYLiGDfQx1MMScXsH9fjopJBasovy6`. Wallet 2's finalized settlement created that ATA and credited **10.000000 test tokens**. The ATA owner and mint matched the policy, and its finalized balance was **10.000000** at verification. [Slash ATA](https://explorer.solana.com/address/2oJhbDZBiXZQi1LYLiGDfQx1MMScXsH9fjopJBasovy6?cluster=devnet) · [Wallet 2 settlement](https://explorer.solana.com/tx/5WAKXMkk3dBz7FYQthRAYbxURRbhwkpLqucyqChrvFfRfwSLFxyMyaKMGmWVeXU1HkDx9tJ2S6UCXg6Nm6WTJTD8?cluster=devnet)

## Appeal review timeout cohort

The dedicated [one-wallet cohort](https://explorer.solana.com/address/GxGBXEoEzizpepJWBjiu4W6E6yyJWjGBD1HpEDeK8fsB?cluster=devnet) used a 180-second appeal review window. Arya locked 20 test tokens, withdrew, and appealed the provisional result. A simulation of `cancelTimedOut` before `appealReviewDueAt` failed with `WindowStillOpen`. No reviewer resolved the appeal.

The review deadline was **22:58:47 WIB** on 7 December 2026. Arya triggered timeout at **22:59:37 WIB** and settled at **22:59:39 WIB**, with the worker offline. The commitment reached `SETTLED / CANCELLED`. The learner received **20 test tokens**, slash was **0**, and the vault balance was **0**. CLI reconciliation reported one settled commitment and zero mismatches.

| Action | Devnet transaction |
| --- | --- |
| Initialize cohort and grant wallet permit | [Setup](https://explorer.solana.com/tx/5w4R4wEUzX11SVNEjSJvp7ntMQAKkMe14K4kUSGYq2b8pZN3XhoiagmkcgzZZPsMSigCNtnAr32uYKo2HnzzMvgj?cluster=devnet) |
| Lock and early withdrawal | [Lock](https://explorer.solana.com/tx/2y2JL2zsHT7ZqmLJpk3i1urA7a9XLyxYdX69UmBQDkxDmVcEH9QVFowXwwVBJgzD9HMcEzqJi7jUsuxESGbCiZgS?cluster=devnet) · [Withdrawal](https://explorer.solana.com/tx/23nmcTpsTKdckshaBmkH9fTkxzHiTrkEx24bvY8bHVy7XbqPxq9easKaRUBTk1x42hCwYy2VnwFSuLMvApGwtrPx?cluster=devnet) |
| Provisional fail and learner appeal | [Provisional fail](https://explorer.solana.com/tx/2J19xEYGuvpojjWdpxkSjubjux9BovbV2AGUGrMsBDnr194SRdKzBtgctuUbnJdo14rf7dkFcoqscmjM9zEMuvg6?cluster=devnet) · [Appeal](https://explorer.solana.com/tx/2smQabF85yU6KDKkyGa9THK15zNEWR8rJNcXMA3XPWPWjAfV5RutfeAnEag4wNFXXTWJRfPA1Cn2k8k9h8X2TMMK?cluster=devnet) |
| Learner-triggered appeal timeout and refund | [Cancel timed out](https://explorer.solana.com/tx/3KWUggiTKzQ42fuGF7BnvV8NPFxtwBKJXQzxjHT2bFjVB7oLUWc6ocb7WqwR6dZGJLhxB4ft7jbKDqsYkX92xYXz?cluster=devnet) · [Settlement](https://explorer.solana.com/tx/5XRhTqrjPdfqmsLnztojcQa6iMzsdUfXQwX4N6vWHUkjLY6ZAuqJaQT6sCfRFSHfbaNY5VQpkfdBGpDPyCwosKnU?cluster=devnet) |

## A6 pilot roles

Rakha handles initial review. Arya handles learner support and appeal review for cases he did not review initially. Configure distinct verifier and appeal reviewer signer addresses for the pilot.
