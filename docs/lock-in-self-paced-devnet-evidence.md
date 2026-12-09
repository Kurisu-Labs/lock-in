# Self-paced Devnet verification

An internal smoke run on December 9, 2026 verified the self-paced application, the upgraded Devnet program, and per-learner principal settlement. The local live-mode app used the existing wallet challenge, submission endpoint, verifier worker, and settlement transaction builders.

## Deployment and configuration

- [Finalized program upgrade](https://explorer.solana.com/tx/3F6aRfJmVYPtK7Uvz8AzeiQNMf2qh7jf3treqN6nBFfCpdU8gZSMHo7kCsfFje7FihBJJYogsznv98Y32unkB9vE?cluster=devnet) at slot 531226220. The deployed program bytes matched the local SBF build. Existing fixed-date v1 and v2 cohort accounts remained readable.
- [Finalized cohort provisioning](https://explorer.solana.com/tx/2aygix3HYG2n2kX6TTfmEDotjjJqHWmhPEwPZJvJa4nqCgSiFGVpLJapBR61xynNen5BCi9QD29CP6ujVLdtUkL1?cluster=devnet) created the [self-paced policy](https://explorer.solana.com/address/5VsnseFtFMz5bLEGrFP1WbXZaaD7FzsJzx7zycPhm5nT?cluster=devnet), [schedule](https://explorer.solana.com/address/2PThUaHvemb3WrCBaB73Pwr3SBAMA9vQTNZv48nxsmAc?cluster=devnet), and both learner permits. The test database contained two matching invitations.
- The test policy uses 20 Test USDC per learner, a 20-minute learning window from lock, and one 10-minute extension. The smoke cohort uses zero slash, bonus, and protocol fee.

## Learner results

| Learner | Lock time (UTC) | Initial cutoff (UTC) | Effective cutoff (UTC) | Result |
| --- | --- | --- | --- | --- |
| A | 2026-12-09T15:23:11Z | 2026-12-09T15:43:11Z | 2026-12-09T15:53:11Z | PASS, worker-settled refund of 20 Test USDC |
| B | 2026-12-09T15:23:13Z | 2026-12-09T15:43:13Z | 2026-12-09T15:43:13Z | PASS, learner-initiated refund of 20 Test USDC |

| Learner | Finalized transaction evidence |
| --- | --- |
| A | [Lock](https://explorer.solana.com/tx/ZGMrHaCVwc6sR677D7qR5eqDqj9iK7txoMWQ4MyhpP6azWBnZSPeCUtV3Phmbzx5KdyNty7gwvThwF2jquSxkBC?cluster=devnet) · [Extension](https://explorer.solana.com/tx/4tAEKvaJveG8FnvYG7AHbh8BCqkxaqG8oCrktN68HjPsWi3sGMGekm5PcRBBR937JG2kUt1JrsM1JduS8cH813PP?cluster=devnet) · [PASS](https://explorer.solana.com/tx/4HFW3HH1wZD7LF6k4YMByziK1aCHv7suhQ9LFv88viaMDbKU8HFrYgFA83JRppczaFPAQUWTAwN9FQfx3cYvQDrv?cluster=devnet) · [Settlement](https://explorer.solana.com/tx/2iyPau1dEsPFAJmaX8Xqv6KAJSaiPLQ5dvhQoL7sga9nnnWVPVYuYPym8RkaWmkyJKMe4ipfRZG5u6bakFAWVTc?cluster=devnet) |
| B | [Lock](https://explorer.solana.com/tx/4E7rpBF2mqwi4CU14PvaRo1j33GEZZWmLAAZmb2B9dSwxKUaWWdNvjES8hdYG1Qe4QBTJBWZqqhXER9g396yyRFU?cluster=devnet) · [PASS](https://explorer.solana.com/tx/4c3pQk8EeA3xqszpKBxjHe5AQEwbbNmCsESEF4G5ZpuMCusvi85sN3TBQhMnBpSJc3CVpahUbeCuo3yDRUoDAu1J?cluster=devnet) · [Settlement](https://explorer.solana.com/tx/2rMECLeGNsDWbEWRKxYG12Xtnvdw6bkDqZcxVRURc8ZCGDy7m8T6XAexkEr9QR7FdZV111zNDhaD1yqjyUdvUWn1?cluster=devnet) |

A used the extension once. The commitment API reported that the extension was used, moved the submission cutoff and review deadline forward 10 minutes, and preserved B’s cutoff. B received the full refund while A was still ACTIVE. A submitted afterward and received the full refund through the worker. The two vault balances ended at zero. Total principal locked and refunded was 40 Test USDC.

## Verification methods

- The browser displayed the live rules with the 20-minute window and the 10-minute extension. Automated browser transaction builders produced the instructions used in the smoke run. Local test keys signed the HTTP challenges and Devnet transactions.
- Anchor tests covered old cohort behavior, self-paced lock, one-time extension, duplicate rejection, PASS, and refund. Existing Anchor IDL entries retained their prior definitions.
- The scope is the internal Devnet application and the existing v2 lifecycle. Reward and slash changes remain under PB-01.
