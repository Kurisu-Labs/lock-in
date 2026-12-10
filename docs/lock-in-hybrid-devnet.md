# Hybrid cohort on Solana Devnet

This internal smoke run uses the existing six-decimal Test USDC mint and two test learner wallets. Each learner locks 20 Test USDC as stake and pays 3 Test USDC into a separate purchase vault. The sponsor prefunds 2 Test USDC for two possible 1 Test USDC cashbacks. The stake policy keeps a 50% slash on FAIL, with zero protocol fee and zero bonus cap.

| Outcome | Stake returned to learner | Course price | Cashback |
| --- | ---: | --- | --- |
| PASS | 20 Test USDC | 3 Test USDC to creator | 1 Test USDC to learner |
| FAIL | 10 Test USDC | 3 Test USDC to creator | 1 Test USDC returned to sponsor |
| CANCELLED | 20 Test USDC | 3 Test USDC returned to learner | 1 Test USDC returned to sponsor |

## Provision a cohort

Run from the repository root once the Hybrid program upgrade is finalized on Devnet and the matching Anchor IDL is in the checkout. Create a JSON array with the two distinct learner public keys in `.env.devnet-keys/hybrid-wallets.json`. Use wallets controlled by the test operators. The script reads the existing deployer, operator, verifier, reviewer and relayer keypairs from `.env.devnet-keys/`. The verifier, reviewer and relayer each need at least 0.001 Devnet SOL. The deployer pays for the two learners’ SOL and Test USDC shortfalls, the sponsor prefund and account setup. The operator covers the cohort and permit rent with a top-up to 0.05 SOL when needed.

For this run the script generates separate creator, sponsor and reserve keypairs inside the ignored directory. To supply local test keypairs, place them there as `<run>-hybrid-creator-keypair.json`, `<run>-hybrid-sponsor-keypair.json` and `<run>-hybrid-reserve-keypair.json` before simulation.

```sh
node programs/lock-in/scripts/hybrid-devnet.mjs simulate hybrid-1 .env.devnet-keys/hybrid-wallets.json
node programs/lock-in/scripts/hybrid-devnet.mjs apply hybrid-1 <printed-plan-sha256>
```

Simulation saves `<run>-hybrid-plan.json` with the Devnet genesis, finalized deployed binary, protocol authority and slash cap, IDL, signer addresses and exact instruction hashes. It dry-runs the initializer with sponsor funding and also tests each learner's funding instructions independently. During apply, the full permit transactions can be simulated once the cohort exists. Inspect the plan and use its printed SHA-256 to authorize apply. Apply checks the same live target and proposed funding, simulates each full transaction, then waits for finalization and verifies its accounts before proceeding.

Initialization and sponsor funding are atomic. Each learner's permit and funding also share a transaction. Apply checkpoints their signatures and checks for existing finalized accounts on retry, so it can recover without minting or granting a second time. Repeat apply with the same name and hash after an interrupted run. If any remaining step's funding changed or the enrollment window closed, inspect the finalized steps before planning a separate run.

By default enrollment closes 20 minutes after simulation and the shared course cutoff follows 60 seconds later. Initial review lasts 60 seconds. Set `LOCKIN_SMOKE_ENROLLMENT_SECONDS` (at least 600), `LOCKIN_SMOKE_CUTOFF_BUFFER_SECONDS` (at least 30) or `LOCKIN_SMOKE_REVIEW_SECONDS` (30–90) on the simulation command to change those settings.

## Verify PASS and timeout cancellation

1. Use `<run>-hybrid-public.env` for the isolated live Devnet app and worker. Provide the private database and session settings separately. Apply the database migrations and record both invitations with `npm run ops -- invite --wallet <public-key>`.
2. Sign both learners into the app and confirm each wallet has at least 23 Test USDC and enough Devnet SOL to sign. Open each Hybrid commitment before enrollment closes. Confirm 20 Test USDC enters each stake vault and 3 Test USDC per learner enters the purchase vault. The cashback vault starts with 2 Test USDC.
3. Submit A’s passing quiz before the shared cutoff. Run a worker cycle with the existing verifier and relayer settings using `npm run worker -- --once`. Verify the PASS and settlement, including A’s 21 Test USDC credit and the creator’s 3 Test USDC credit.
4. Withdraw B before the shared cutoff. Leave B without a passing proof or manual result. Confirm the on-chain review deadline moves to the withdrawal time plus the configured review interval. After that deadline, use the learner's timeout cancellation and settlement actions with the worker stopped. B receives 23 Test USDC, the sponsor receives 1 Test USDC and the creator keeps the 3 Test USDC already received from A.
5. Check that both stake vaults, the purchase vault and the cashback vault end at zero. Run `npm run ops -- reconcile`. Keep the public handoff, funding and configuration signatures, both opening signatures, A’s PASS and settlement signatures, and B’s withdrawal, cancellation and settlement signatures. Share only public settings, addresses, balances and signatures.

Use absolute paths to the ignored role keypair files in the operator and worker environments.

| Environment variable | Keypair file |
| --- | --- |
| `LOCKIN_OPERATOR_KEYPAIR` | `a5-operator-keypair.json` |
| `LOCKIN_VERIFIER_KEYPAIR` | `a5-verifier-keypair.json` |
| `LOCKIN_REVIEWER_KEYPAIR` | `a5-reviewer-keypair.json` |
| `LOCKIN_RELAYER_KEYPAIR` | `a5-relayer-keypair.json` |

After enrollment closes, `npm run ops -- reclaim-hybrid-cashback` returns the Test USDC reserved for unused seats to the sponsor. The program keeps the cashback reserved for every enrolled commitment until that commitment settles.


## December 9, 2026 Devnet results

The [Hybrid cohort](https://explorer.solana.com/address/3uDXco7vxpFp3f526CsCW1urYZHjTmZrozt5gXqgvJH7?cluster=devnet) used the existing [Test USDC mint](https://explorer.solana.com/address/hqD32Loe4hw3XCsYtCgm5mMFQNXyDf9bfHgyzkZbBUG?cluster=devnet) and a [separate Hybrid offer](https://explorer.solana.com/address/G5rctW6h8j7y1rKfeBMmy9nVBMrKbsEJuYG1dpyXvqes?cluster=devnet). The run used two test keypairs, the app's signed wallet session and submission API, and the same transaction builders that the wallet UI uses.

| Test USDC account | Before checkout | Both commitments open | After PASS | After timeout cancellation |
| --- | ---: | ---: | ---: | ---: |
| [Learner A](https://explorer.solana.com/address/DfKr9iUhJ2n5tC4gDd1nZLhLS2poMC2qsYxG94uSmAXA?cluster=devnet) | 23.00 | 0.00 | 21.00 | 21.00 |
| [Learner B](https://explorer.solana.com/address/HoYpPfAhdo18oVwFxcogotD7mGwoSMdoBjueLrp8ZMEd?cluster=devnet) | 23.00 | 0.00 | 0.00 | 23.00 |
| [Creator](https://explorer.solana.com/address/DgSpbStTWtJEKommDaWovcASxEdDoZFLDrSVUYL4xSuf?cluster=devnet) | 0.00 | 0.00 | 3.00 | 3.00 |
| [Sponsor](https://explorer.solana.com/address/5ptZSc3uRFdub58KD5iduhdhTm5m5v9gNoULmCoGQR8e?cluster=devnet) | 0.00 | 0.00 | 0.00 | 1.00 |
| [Learner A stake vault](https://explorer.solana.com/address/8bWDYWL64MJCuhHWAY1bM8TkchRt8uD2AiPqJNCdXCu7?cluster=devnet) | 0.00 | 20.00 | 0.00 | 0.00 |
| [Learner B stake vault](https://explorer.solana.com/address/3UFSZ21rbbVEyRMjPpLjiTECV7FnkTtgtN18f3K6PJCa?cluster=devnet) | 0.00 | 20.00 | 20.00 | 0.00 |
| [Purchase vault](https://explorer.solana.com/address/B9AVYLEN6YrA2YjCy8psqEBsAkzKHyiwuxLa7q13wqvP?cluster=devnet) | 0.00 | 6.00 | 3.00 | 0.00 |
| [Cashback vault](https://explorer.solana.com/address/Di3QvWiCugVaL6jSTwtyaT9cs6kv36JZHZ1ZGaoVgbD?cluster=devnet) | 2.00 | 2.00 | 1.00 | 0.00 |

All four balance snapshots total 48.00 Test USDC. The principal reconciliation returned two settled commitments, 40.00 refunded, zero slash, and no mismatches. The purchase and cashback vaults both ended at zero.

| Finalized transaction | Slot |
| --- | ---: |
| [Hybrid program upgrade](https://explorer.solana.com/tx/GKHgVDRUDyCzp99TSLmHFeSDSv2UggfbDeic56UsiR31WKAXDucoYJbQ5nxf78Pt8wHAStmiPVVVwprJCL2V41K?cluster=devnet) | 531233243 |
| [Cohort setup and sponsor prefund](https://explorer.solana.com/tx/2betVFGHttfGCwNu4namSJfHes864UNwWN1ZhUNWF6frhthKAWT47Ro6Hw6LucV2T57eFuXq69K6qzqrG6YfvCMk?cluster=devnet) | 531233391 |
| [Learner A permit and funding](https://explorer.solana.com/tx/2V5g6MNDXpNzCgGaxkmQvngsDzsRQQ6Hs7aGq8rCAvprUc1i15y77WxNXtTrwAqRdy7gHXYroWmnCrwWtiNsbk8G?cluster=devnet) | 531233454 |
| [Learner B permit and funding](https://explorer.solana.com/tx/2qYGpQMGX24aoDytETA47AJdfD7h16q4L34RUVyBkqCgvfi2YrAgo4v3uRzRuu58kGKKNcBNcuhsfikWDCaCf3jy?cluster=devnet) | 531233476 |
| [Learner A checkout](https://explorer.solana.com/tx/2stZkTWZEfqYwdygvkgBVsnLfxqTZ5vRtg8CerfSWCj4TUqGnWbpNwuVSsSeNNUwrdea1MGois1zg9S7sfzyjyqS?cluster=devnet) | 531233655 |
| [Learner B checkout](https://explorer.solana.com/tx/257ZKHpV7GpLNKQw6tStoG4KAcDvBXXcYKaCZkMkxqiQS5KQJYnuhwWz1QejRkCkLNr4wGHiUz2nwJkw6SxHvL9b?cluster=devnet) | 531233665 |
| [Worker recorded PASS for learner A](https://explorer.solana.com/tx/5b5S5gT7yQGiHDtDVrK1iCpmtjdEQP27HWrwxu5muT1zn3qKiQv6tto4z4p3UT2wcMGoZ1YboDCx3qUtTZeUPUTH?cluster=devnet) | 531233728 |
| [Worker settled stake and payment for learner A](https://explorer.solana.com/tx/PuovHQjZ2uxCDmcDRR63jj3MbQCmbWoTkVireHg5NiU8fQSEfx74ZeE1T6havCxHXnT9Vgwo9e1BrsSz31xJ2DK?cluster=devnet) | 531233733 |
| [Learner B requested withdrawal](https://explorer.solana.com/tx/orGsdzfLZSi3zuJQz9RPohaFzwuMLUjk3Ep1uQZD66BJmWHGFM84z62XfuFUpxPt32GRvk12ZsiaC58Ve9aLP3r?cluster=devnet) | 531233776 |
| [Learner B cancelled after review timeout](https://explorer.solana.com/tx/yPfxsh5whmab2qvHEFJ2Srz11UhXJwLt7MwcAZUKYgKihHYedGb5262iZoqNjJMEbNAdQdX8msEYHTH1WA25rW3?cluster=devnet) | 531234036 |
| [Learner B settled stake and payment with the worker stopped](https://explorer.solana.com/tx/58ai5Sva1MXG2LtPfkL4vrNSCpSUFW4GgaQAgtN41WvuwVYZgYZSB1pfDe1enppuzcwDQLCpJcc92KWPi3gK9t62?cluster=devnet) | 531234053 |

The local validator suite also covers final FAIL, unused cashback reclamation, and duplicate settlement rejection. The signed-out browser check covered the live price and cashback terms. Wallet signing for this run used the automated test keypairs. Paid + cashback without stake remains a [local ledger example](lock-in-sprint-6-payment-ledger.md). This run validates the approved internal Test USDC rules. The broader reward and slash discussion remains on hold under PB-01.
