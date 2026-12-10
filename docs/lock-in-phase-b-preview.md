# Phase B Vercel Preview and manual check

## Configure the Preview

Use a protected Vercel Preview for the branch in PR #42. Share access with both testers. Choose `apps/web` as the project root, use the Next.js preset and Node.js 24, and include source files outside that root so the app can import the repository contracts and Anchor IDL. [Vercel monorepo settings](https://vercel.com/docs/monorepos/monorepo-faq) · [Deployment protection](https://vercel.com/docs/deployment-protection)

Set the Preview environment variables before building. Use one Preview URL for the whole session and set `LOCKIN_APP_ORIGIN` to that exact HTTPS origin. Open that URL when signing with Phantom. [Vercel environment variables](https://vercel.com/docs/environment-variables)

| Settings | Values for this session |
| --- | --- |
| App mode | `LOCKIN_MODE=live` and `NEXT_PUBLIC_LOCKIN_MODE=live` |
| Solana | `LOCKIN_SOLANA_CLUSTER=devnet`, the deployed program ID, the Test USDC mint, and Devnet RPC URLs |
| RPCs | Use `LOCKIN_SOLANA_RPC_URL` for server requests and `NEXT_PUBLIC_SOLANA_RPC_URL` for wallet transactions. The latter is browser-visible. |
| Active cohort | `LOCKIN_COHORT_ADDRESS` selects the cohort for enrollment, submissions, and the worker. For a fresh checkout, use an open test cohort with permits, invitations, and funded wallets. The December 9 evidence cohorts are suitable for reading results or recognizing previous passes. |
| Historical passes | Add each recognized Devnet policy to `LOCKIN_VERIFIED_COHORT_COURSES_JSON`. Multiple policies can refer to Solana Foundations. |
| Database and authentication | Use a Devnet test database with migrations applied and set `LOCKIN_DATABASE_URL` and `LOCKIN_SESSION_SECRET` as server-only values. Use a connection pooler for serverless requests. |
| Credential verification | Set `LOCKIN_CREDENTIAL_APPROVED_ISSUERS` to the approved public issuer keys for any credentials you want to verify. Keep signer credentials out of the Preview for this walkthrough. |

Example mapping for the completed Batch 5 cohort. Add other approved policies as needed after checking the program and course.

```json
[
  {
    "policyAddress": "Dgvx5ryWUm9iWZGNn9BZedrAHaGpymxETwudKwnUqEH1",
    "courseId": "9e3e183e-c378-47c5-a189-24a546c2ebd1",
    "courseTitle": "Solana Foundations",
    "courseUrl": "/courses/solana-foundations"
  }
]
```

Run the worker separately on a controlled machine if the session includes automatic review or settlement for a fresh cohort. The deployed B2B route returns 503 until worker integration exists. Run `npm run demo:b2b` to exercise the SDK and verifier in memory.

## Check together

1. Open the Preview and confirm the Devnet notice and active cohort details. Sign in with a wallet that passed an approved older Solana Foundations cohort. Open the Transaction Lab while the app points at a different active cohort.
2. Switch to a wallet without an approved PASS. Check that the old lab content disappears, sign in again, and confirm access stays locked.
3. Open the existing PASS proof and credential. Read the Challenge eligibility requirements. A second approved course with an on-chain PASS is required to demonstrate a live unlock.
4. Check self-paced deadlines and Hybrid checkout terms on their respective cohorts. Use the [self-paced evidence](lock-in-self-paced-devnet-evidence.md) and [Hybrid evidence](lock-in-hybrid-devnet.md#december-9-2026-devnet-results) to verify settlement rules. Repeat a transaction when you need new evidence.
5. Record findings against the tested commit. Use the session to agree on the learner promise, the main demo flow, and the status of PB-01. Business validation remains a separate Phase B gate.
