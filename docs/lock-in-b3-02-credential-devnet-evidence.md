# Lock-In Phase B — B3-02 Completion Credential Devnet Verification

Verified on December 9, 2026 against the approved Batch 5 Devnet cohort using the Token-2022 non-transferable completion credential design in [B3-01](lock-in-b3-01-completion-credential-design.md).

## Devnet Accounts and Transactions

| Item | Devnet Address / Signature |
| --- | --- |
| Token-2022 Program | [TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb](https://explorer.solana.com/address/TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb?cluster=devnet) |
| Cohort Policy (Batch 5) | [Dgvx5ryWUm9iWZGNn9BZedrAHaGpymxETwudKwnUqEH1](https://explorer.solana.com/address/Dgvx5ryWUm9iWZGNn9BZedrAHaGpymxETwudKwnUqEH1?cluster=devnet) |
| Verified PASS Commitment PDA | [2UFft598ns7qip1uqCidD2SuEyAKqKx2AKXSmenGcjMS](https://explorer.solana.com/address/2UFft598ns7qip1uqCidD2SuEyAKqKx2AKXSmenGcjMS?cluster=devnet) |
| Recipient Wallet (PASS 1) | [6AoTFLzqnQDWBdMWmdUTRyQjoR5zZmR6trCcscumhjpD](https://explorer.solana.com/address/6AoTFLzqnQDWBdMWmdUTRyQjoR5zZmR6trCcscumhjpD?cluster=devnet) |
| Dedicated Credential Issuer | [9qanXeZ3D2CDXMDbaEQq8Ssz8ZLE3KpwJ8GGv7e3dki3](https://explorer.solana.com/address/9qanXeZ3D2CDXMDbaEQq8Ssz8ZLE3KpwJ8GGv7e3dki3?cluster=devnet) |
| Deterministic SBT Mint Address | [mnKcqVam3ikY8N8jJfE8Qo6fxFp78jt5qmihdGseYit](https://explorer.solana.com/address/mnKcqVam3ikY8N8jJfE8Qo6fxFp78jt5qmihdGseYit?cluster=devnet) |
| Recipient Token-2022 ATA | [ByT5E3t96gaAEdVChYpfxB8FvZsJZuZ8LvvipJLS6KMF](https://explorer.solana.com/address/ByT5E3t96gaAEdVChYpfxB8FvZsJZuZ8LvvipJLS6KMF?cluster=devnet) |
| Atomic Issuance Transaction | [3BFL8VoNR5y6DLCN8mikqgjNuRdm3v7xxREd9ut4cyFNy4EpuLByLZZjae5AFyFQkoVf6kSmeMeJbpanTvQKsJEX](https://explorer.solana.com/tx/3BFL8VoNR5y6DLCN8mikqgjNuRdm3v7xxREd9ut4cyFNy4EpuLByLZZjae5AFyFQkoVf6kSmeMeJbpanTvQKsJEX?cluster=devnet) |

## Verification Results

1. **Valid PASS issuance (`POST /v1/me/credentials`):** Returned HTTP `201` (`alreadyIssued: false`), created the deterministic Token-2022 mint with `NonTransferable`, immutable `MetadataPointer` (`authority = null`), immutable `TokenMetadata` (`updateAuthority = null`), `decimals = 0`, `supply = 1`, `mintAuthority = null`, and `freezeAuthority = null` in one atomic transaction.
2. **Independent on-chain verification (`GET /v1/proofs/[id]/credential`):** Returned HTTP `200` (`status: "ISSUED"`, `nonTransferableVerified: true`) after verifying PASS proof, Token-2022 extensions, recipient ATA balance (`1`), metadata fields, and issuer signer on the creation transaction.
3. **Idempotent re-issuance:** Repeating `POST /v1/me/credentials` for `2UFft598...` returned HTTP `200` (`alreadyIssued: true`) with the identical `mintAddress` and `txSignature`, sending zero duplicate transactions.
4. **Wrong wallet rejection:** Attempting to mint `2UFft598...` with another signed-in wallet (`3VGt38xvuByfDkU7UMTagHA6fX1suKcVkcCHHwrT1CfT`) returned HTTP `403 CREDENTIAL_FORBIDDEN`.
5. **Non-PASS rejection:** Attempting to mint the Batch 5 FAIL commitment (`HdSiZXuJzm8tEQwzV3QKiDdexji3FWXPdGnJkQdoxy3y`) returned HTTP `403 CREDENTIAL_FORBIDDEN`.
6. **On-chain non-transferable enforcement:** Simulating `TransferChecked` of `1` token from `ByT5E3t9...` (`6AoT...hjpD`) to `3VGt...1CfT`'s Token-2022 ATA failed in the Token-2022 program with `Transfer is disabled for this mint` (`InstructionError: [1, { Custom: 37 }]` / `0x25`).
