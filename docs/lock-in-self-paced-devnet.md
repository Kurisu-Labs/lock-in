# Self-paced cohort on Solana Devnet

This internal smoke run uses two wallet addresses and 20 Test USDC per learner. The cohort has zero slash, bonus and protocol fee. Each learner gets their own course deadline and one extension before cutoff.

The application and program integration are recorded in the [Devnet verification evidence](lock-in-self-paced-devnet-evidence.md).

## Provision the cohort

Run from the repository root after the self-paced program upgrade is finalized on Devnet and the matching Anchor IDL is in the checkout. Put two distinct learner public addresses in a JSON array. Keep the wallet keys with the testers. A different existing Devnet mint can be passed after the wallet file if the deployer is its mint authority and it has six decimals and no freeze authority.

The script reads the existing deployer, operator, verifier, reviewer and relayer keypairs from the ignored `.env.devnet-keys/` directory. The verifier, reviewer and relayer each need at least 0.001 Devnet SOL for operator and worker actions. The deployer pays the setup fee, learner token-account rent and top-ups. The operator uses its own balance for cohort-account rent and is topped up to 0.02 SOL before initialization when needed. The script creates a separate reserve keypair locally for this run.

```sh
node programs/lock-in/scripts/self-paced-devnet.mjs simulate self-paced-1 .env.devnet-keys/self-paced-wallets.json
node programs/lock-in/scripts/self-paced-devnet.mjs apply self-paced-1 <printed-plan-sha256>
```

`simulate` signs for RPC simulation and saves `<run>-self-paced-plan.json` only after simulation succeeds. The plan binds the Devnet genesis, finalized deployed binary, IDL, protocol configuration, cohort parameters and all instructions. Inspect the plan before passing its printed SHA-256 to `apply`. Apply checks the live target and funding, simulates the same instructions again and submits a single transaction. Initialization, both permits and top-ups succeed together. Repeating apply with the same hash verifies an existing cohort and regenerates the public handoff. If the approved inputs or enrollment window change, choose a new run name and simulate again.

The defaults are two hours of enrollment, 20 minutes from each learner's lock to their cutoff and one 10-minute extension. Set `LOCKIN_SMOKE_ENROLLMENT_SECONDS`, `LOCKIN_SMOKE_COURSE_SECONDS` or `LOCKIN_SMOKE_EXTENSION_SECONDS` on the simulation command to override those values. Review lasts 15 minutes, appeal three minutes and appeal review five minutes. The latest cutoff in the handoff is a cohort bound. Each actual cutoff comes from the learner's lock transaction.

## Run the learner check

1. Use `<run>-self-paced-public.env` for the isolated live Devnet app. That file scopes the quiz-only rubric to the new policy. Supply the app's existing private database and session settings separately. Apply the database migrations and run `npm run ops -- invite --wallet <public-key>` for each tester with the new cohort configured.
2. Sign both wallets into the app. Lock the 20 Test USDC at different times. Confirm both commitments show a cutoff equal to their respective lock time plus the course duration.
3. Extend one learner's deadline before cutoff. Confirm the cutoff moves forward by the configured extension, the extension is marked used, and the other learner's cutoff stays at their original deadline.
4. Submit a passing quiz before each wallet's cutoff. Run `npm run worker` with the existing verifier and relayer keypairs to record the PASS and settle the principal. Confirm the learner ATA receives all 20 Test USDC and there is no slash or bonus. Check `npm run ops -- reconcile` for mismatches.
5. Keep `<run>-self-paced-handoff.json` with the cohort, schedule, permits, wallet addresses, funding balances and setup signature. Add the lock, extension, PASS and settlement signatures from the learner check. Share the public environment file and handoff only.

For the operator CLI and worker, use absolute paths to the existing role files in `.env.devnet-keys/`.

| Environment variable | Keypair file |
| --- | --- |
| `LOCKIN_OPERATOR_KEYPAIR` | `a5-operator-keypair.json` |
| `LOCKIN_VERIFIER_KEYPAIR` | `a5-verifier-keypair.json` |
| `LOCKIN_REVIEWER_KEYPAIR` | `a5-reviewer-keypair.json` |
| `LOCKIN_RELAYER_KEYPAIR` | `a5-relayer-keypair.json` |
