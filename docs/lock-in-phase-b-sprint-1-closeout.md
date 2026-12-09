# Lock-In Phase B Sprint 1 Closeout

Sprint 1 delivered the Solana Basics learning path and restricted access to the Solana Transaction Lab. The baseline for this closeout is [main at `3adb98b`](https://github.com/Kurisu-Labs/lock-in/commit/3adb98b0c44df180d74e3d67fc4b3a30e7a85cb9), verified on December 9, 2026.

## Delivery

| Item | Result |
| --- | --- |
| B1-01 | The OpenAPI contract defines learning path progress and private lab content. [PR #29](https://github.com/Kurisu-Labs/lock-in/pull/29) |
| B1-02 | The two-course learning path and lab UI support mock scenarios. The live browser bundle excludes the mock lab exercises. [PR #27](https://github.com/Kurisu-Labs/lock-in/pull/27) |
| B1-03 | The private routes use the wallet session and confirmed PASS on the configured prerequisite policy. [PR #30](https://github.com/Kurisu-Labs/lock-in/pull/30) |
| B1-04 | The live UI uses the access API. Wallet changes invalidate private state and require a new sign-in. [PR #32](https://github.com/Kurisu-Labs/lock-in/pull/32) |
| B1-05 | Backend preflight and the signed-out browser check passed. The manual two-wallet Phantom check was waived by the team. |

## Verification evidence

- `npm run check`, a live-mode production build, and all 42 web tests passed on the closeout baseline. The suite covers private endpoint access, session invalidation, and the absence of lab text in the live browser bundle.
- The B1-05 preflight used read-only data from the [Batch 5 Devnet cohort](https://explorer.solana.com/address/Dgvx5ryWUm9iWZGNn9BZedrAHaGpymxETwudKwnUqEH1?cluster=devnet) and local in-memory sessions. The [PASS commitment](https://explorer.solana.com/address/2UFft598ns7qip1uqCidD2SuEyAKqKx2AKXSmenGcjMS?cluster=devnet) returned HTTP 200 with the lab. The [FAIL commitment](https://explorer.solana.com/address/HdSiZXuJzm8tEQwzV3QKiDdexji3FWXPdGnJkQdoxy3y?cluster=devnet) returned HTTP 403.
- On the closeout baseline, the signed-out browser check confirmed the direct lab URL required sign-in and showed no exercises. Solana Foundations could still be opened from the learning path.
- An authenticated browser walk-through covering the Phantom account switch, reload, and checklist reset was waived. The automated suite covers session invalidation and endpoint access. No new Devnet transactions were required for this closeout.

## Next work

Begin B2-01 with the self-paced start time, cutoff, extension, and principal refund design. PB-01 is on hold until Rakha and Arya schedule the reward and slash discussion. The self-paced bonus decision follows that discussion.
