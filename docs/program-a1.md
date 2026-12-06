# Lock-In — A1 and A2 program handoff

A1 implements the local pass path for a single cohort policy and a six-decimal SPL Token test mint. The operator creates the policy and grants enrollment permits. A learner signs their own deposit. The assigned verifier attests to the submission receipt time and pass under the published rubric. Any fee payer can settle the final refund to the learner's associated token account.

## Build and run the local demo

```sh
npm ci
npm run program:check
npm run program:build
npm run program:test
```

The test launches `solana-test-validator` on loopback with a fresh ledger and the program preloaded at the address in the generated IDL. It provisions a test mint, wallets, cohorts, and permits. The demo exercises pass, unappealed failure, an overturned appeal, incident cancellation, and recovery after recreating the slash ATA. The Rust tests check both timeout paths at the exact deadline. See `target/fixtures/a1-local.json` and `target/fixtures/a2-local.json` for addresses and signatures from the local run. The test removes the validator ledger after completion.

Use the build outputs `target/idl/lock_in.json` and `target/types/lock_in.ts` with `@anchor-lang/core` 1.2.2. The shared copies in [`contracts/anchor/`](../contracts/anchor/) come from the same build. Regenerate both copies when changing the program interface and review the diff with B before wiring transactions.

```sh
cp target/idl/lock_in.json target/types/lock_in.ts contracts/anchor/
```

## Account derivation

Derive each PDA with the local program ID from the IDL. Public key seeds are raw 32-byte keys. The cohort ID seed is the 16 UUID bytes in display order, with hyphens removed before hex decoding.

| Account | Seeds in order |
| --- | --- |
| Policy | `cohort`, operator, cohort ID |
| Enrollment | `enrollment`, policy |
| Permit | `permit`, policy, learner |
| Commitment | `commitment`, policy, learner |
| Vault | `vault`, commitment |

The policy has no update instruction. The separate enrollment account tracks usage of the cap. The commitment PDA controls its vault and persists after settlement, so the cohort-wallet pair cannot deposit again.

## Integration behavior

- `initializeCohort` registers the selected six-decimal legacy SPL mint, immutable policy, and separate enrollment account. `grantPermit` requires the policy operator.
- `openCommitment` uses chain time in the half-open enrollment window and transfers the policy principal atomically. The learner supplies their token account for the configured mint.
- `recordPass` requires the configured verifier. Pass is allowed before the course deadline and before the review cutoff. A receipt before lock, at or after the course cutoff, or after current chain time is rejected. Keep rubric results, evidence, and reasons off-chain.
- `requestWithdrawal` moves the submission cutoff to the learner's signed transaction time and starts the review window from that cutoff. `recordProvisionalFail` requires the verifier and an elapsed cutoff. Publish the learner-facing reason in the app before sending that transaction.
- `appeal` requires the learner before `appealClosesAt`. The assigned reviewer can resolve an appeal before `appealReviewDueAt`. Anyone can finalize an unappealed failure at the deadline or cancel an initial review or appeal review that times out. The operator can cancel an open commitment for an incident documented off-chain.
- `setEnrollmentPaused` requires the operator. Pause gates deposits. Review, appeals, deadlines, cancellation, and claims remain available.
- `settleCommitment` uses the recorded refund and slash amounts, then marks the commitment settled in the same transaction. Supply the learner's canonical ATA and, when slash is positive, the policy recipient's canonical ATA for the same mint. Anyone can create a missing ATA before retrying. A learner can pay for the same instruction directly when the relayer is offline. Unrelated tokens sent to the vault remain separate from the recorded principal.

The A2 commitment layout adds withdrawal and appeal deadlines. Use a fresh local ledger for the new layout. The test mint, cohort, and transaction fixtures produced by the local demo belong to its temporary validator. The HTTP contract remains under joint review for exposing the policy's slash destination and window durations.

## Devnet deployment

- Program ID `Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM`. [Solana Explorer](https://explorer.solana.com/address/Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM?cluster=devnet)
- Finalized deployment at slot `530076506`, from build commit `bbb0ef7`. The downloaded program matches the local binary with zero padding up to the allocated 350,000 bytes. [Deployment transaction](https://explorer.solana.com/tx/27szBrrQYop9FYnqj37HP4fT5qdo7nBD3Xzy9MbJCmBm6MGqsSvmJz8g5iGxiyYZB6Lg2PzMFjo6FD9mRxV2sRxG?cluster=devnet)
- Devnet upgrade authority `3CmCSDoRZqJYQHkRpB9m6YQYWikxNRWc5NrcHUQT2c1G`. The signer is held locally outside Git.

The deployment publishes the program binary. Devnet cohort setup still needs an approved test mint and the cohort's operator, verifier, and appeal reviewer addresses.
