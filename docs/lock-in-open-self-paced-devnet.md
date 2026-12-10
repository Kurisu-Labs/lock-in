# Open self-paced Learn on Devnet

Learners can start Solana Foundations without an invite or a shared enrollment window. Their deadline starts when the deposit is locked, and they can use one extension under the course policy.

The bonus is fixed at 10% of the deposit, rounded down to the token's smallest unit. The reward vault reserves that amount when a learner starts. PASS pays the refund and bonus without waiting for other learners. Final FAIL sends the deducted stake to the same vault and releases the unused bonus reservation. Cancellation returns the deposit and releases the reservation. Lessons and practice remain available while the vault lacks funds for another bonus.

## Run the internal walkthrough

Use a validated Devnet program build and two controlled Devnet wallet addresses. Store them in a JSON array in the ignored local key directory.

```sh
node programs/lock-in/scripts/self-paced-open-devnet.mjs simulate open-demo .env.devnet-keys/open-demo-wallets.json
node programs/lock-in/scripts/self-paced-open-devnet.mjs apply open-demo <printed-plan-sha256>
```

The provisioner opens one Devnet policy, prefunds 4 Test USDC, and tops up each test wallet only when its balance is below the demo requirement. The app and worker use the generated public environment settings. The verifier and relayer keypaths belong in the internal worker environment. The app uses its normal wallet session and submission database, and the worker discovers learners from on-chain commitments.

Start the two learners at different times with 20 Test USDC each. Both submit a passing quiz. The first learner can receive 20 plus 2 while the second is still active. Once the second receives the same payout, both learner balances should be 22 and the prefunded reward vault should be empty. Add funds to that vault before testing another start.

The existing invited self-paced, fixed-date, and Hybrid programs remain readable. The open course uses a separate policy address. This walkthrough uses Test USDC only.


## Verified results on December 10, 2026

The [program upgrade](https://explorer.solana.com/tx/3LYfRvAWrq5mycfCYumf4C9xu79P1aguC2AVrpq8CeoEcVRFhSFWvgU8MV4PJ8wAsBnHjWU424ycuax2eNCxNpca?cluster=devnet) finalized at slot 531471301. The [open course](https://explorer.solana.com/address/7RSHTPeojpakSLh9vjsJHy7S7CxmLavUJHLM6crRiRrS?cluster=devnet) started with 4.00 Test USDC in its [reward vault](https://explorer.solana.com/address/AgwVRq78qFScZU3bQS4fnxc3t8QMemQ7WJaJdkSdzpUs?cluster=devnet), funded in the [setup transaction](https://explorer.solana.com/tx/29bk9zbCcmZAVuc6Rhh9wz1P57rVsvR2TpQC3EExEUaPHNRDCpHZJ6KnArn5TmXdF23HjbjYd8cVu76rJVi3XMB2?cluster=devnet).

| Learner | Started (UTC) | Personal cutoff (UTC) | Lock | PASS and payout | Final balance |
| --- | --- | --- | --- | --- | ---: |
| [A commitment](https://explorer.solana.com/address/93nqEGFAScvB3vodequ3fJgmEaKtayY6TkLoNTHX4NBd?cluster=devnet) | 07:44:04 | 08:04:04 | [Lock](https://explorer.solana.com/tx/3rjvBzj9y6XmUtjGzXJJuJ8v1QWFdSZH9jGTWB7Kw5hvKu2oKDz9wwQh5iYzoDe3U27qt5trXwoVuPQ3gufyce88?cluster=devnet) | [PASS](https://explorer.solana.com/tx/4yKfDt2ncrnz7kCT6Lkrqvx7myziPp14wtXF4yWXZ97eRwJv1gD6qUfsxUtwUAsXVwvoaokHPwqqCGoRBEU24oT9?cluster=devnet) · [Settlement](https://explorer.solana.com/tx/4B7MLQfMbb8MZsJ6TxsJyeoQohjMx7iLYKTyNA9anLwW9E83UGoGDdYPq3qpELMcRoh2KTp3EZ9Muwe8dxDo2SAr?cluster=devnet) | 22.00 Test USDC |
| [B commitment](https://explorer.solana.com/address/ENL14SGypy7YVoQpRntBaivVUeA1AWxGhxtUQWejhVK4?cluster=devnet) | 07:44:21 | 08:04:21 | [Lock](https://explorer.solana.com/tx/5QFpVLcpcc23MhnFQQhwv3oG8JeypAdLwiJFs6gnsL8zFxtQBCtERSEosaiE8GtSnA4yjb8nGqDuA6faasYmRp7w?cluster=devnet) | [PASS](https://explorer.solana.com/tx/3krnkMNj2VdWpmS8sFCF8JKB86fbrmcoUKFwYpNvQYop9AiFfJfyadaobXSXGd5T5rwmux7GzdJTThnhB2pBvo1A?cluster=devnet) · [Settlement](https://explorer.solana.com/tx/2D6g6oHK6QRK3Uhr9rfe9zNsAzpqtBCcXShk6YNrDyXY4tUc2nJcJ6xWFuNbqfxb6KZ2br7eeqsynrUr36v8quQo?cluster=devnet) | 22.00 Test USDC |

Both learners started through Learn's transaction builder without an enrollment permit. The first received the fixed reward while the second commitment was still active. Both refund and bonus transactions finalized. All 4.00 Test USDC from the prefunded reward vault were paid, with zero deducted from either learner. The local validator also covers FAIL contributions and cancellation releases.

The live-mode browser check showed the funded Start course flow, the 2.00 Test USDC bonus, and no shared sign-up dates. After both rewards settled, it showed the funding hold and still allowed lesson previews.
