import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  AuthorityType,
  ExtensionType,
  LENGTH_SIZE,
  TOKEN_2022_PROGRAM_ID,
  TYPE_SIZE,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMint2Instruction,
  createInitializeNonTransferableMintInstruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  getAssociatedTokenAddressSync,
  getExtensionData,
  getMetadataPointerState,
  getMintLen,
  getNonTransferable,
  getNonTransferableAccount,
  unpackAccount,
  unpackMint,
} from "@solana/spl-token";
import {
  type TokenMetadata,
  createInitializeInstruction,
  createUpdateAuthorityInstruction,
  createUpdateFieldInstruction,
  pack as packTokenMetadata,
  unpack as unpackTokenMetadata,
} from "@solana/spl-token-metadata";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import type { components } from "../generated/phase-a";
import {
  type AuthStore,
  PostgresAuthStore,
  extractSessionCookieToken,
  resolveWalletSession,
} from "./auth";
import { type ServerConfig, getServerConfig } from "./config";
import { toRfc3339Seconds } from "./crypto";
import { type Queryable, getDbPool } from "./db";
import { PostgresRateLimitStore, type RateLimitStore, apiError, apiJson } from "./http";
import {
  type ApprovedCohortCourseMapping,
  type PassProofChainReader,
  type PassProofDecisionReader,
  type PassProofRecord,
  PostgresPassProofDecisionReader,
  SolanaPassProofChainReader,
  buildDevnetAddressExplorerUrl,
  buildDevnetTxExplorerUrl,
  resolvePassProof,
} from "./pass-proof";
import { SolanaChainClient } from "./solana";

export type CompletionCredentialDto = components["schemas"]["CompletionCredential"];
export type ProofCredentialStatusDto = components["schemas"]["ProofCredentialStatusResponse"];
export type IssueCredentialResponseDto = components["schemas"]["IssueCredentialResponse"];

export const CREDENTIAL_SCHEMA_VERSION = "lockin-credential-v1";
export const CREDENTIAL_SYMBOL = "LOCKIN";
export const CREDENTIAL_LEVEL = "PASS" as const;
export const CREDENTIAL_MAX_TX_BYTES = 1232;
export const CREDENTIAL_PENDING_LEASE_TTL_MS = 60_000;

export type CredentialRowStatus = "PENDING" | "CONFIRMED" | "FAILED";

export interface CompletionCredentialRow {
  commitmentAddress: string;
  recipientWallet: string;
  policyAddress: string;
  courseId: string;
  issuerPubkey: string;
  mintAddress: string;
  recipientAta: string;
  credentialLevel: "PASS";
  status: CredentialRowStatus;
  txSignature: string | null;
  errorMessage: string | null;
  pendingLeaseId: string | null;
  createdAt: Date;
  updatedAt: Date;
  confirmedAt: Date | null;
}

export type ClaimIssuanceLeaseResult =
  | { kind: "acquired"; row: CompletionCredentialRow }
  | { kind: "confirmed"; row: CompletionCredentialRow }
  | { kind: "in_progress"; row: CompletionCredentialRow };

export interface CredentialStore {
  findByCommitment(commitmentAddress: string): Promise<CompletionCredentialRow | null>;
  claimIssuanceLease(params: {
    commitmentAddress: string;
    recipientWallet: string;
    policyAddress: string;
    courseId: string;
    issuerPubkey: string;
    mintAddress: string;
    recipientAta: string;
    leaseId: string;
    now: Date;
    staleBefore: Date;
  }): Promise<ClaimIssuanceLeaseResult>;
  markConfirmed(params: {
    commitmentAddress: string;
    leaseId: string;
    txSignature: string;
    confirmedAt: Date;
  }): Promise<CompletionCredentialRow | null>;
  markFailed(params: {
    commitmentAddress: string;
    leaseId: string;
    errorMessage: string;
    now: Date;
  }): Promise<boolean>;
}

export interface ExpectedOnChainCredential {
  commitmentAddress: string;
  policyAddress: string;
  courseId: string;
  recipientWallet: string;
  passedAt: string;
  level: "PASS";
}

export type OnChainCredentialVerification =
  | {
      verified: true;
      mintAddress: string;
      recipientAta: string;
      issuerAddress: string;
      txSignature: string;
      issuedAt: string;
      nonTransferableVerified: true;
    }
  | {
      verified: false;
      reason: string;
    };

export interface CredentialChainClient {
  verifyCredentialOnChain(params: {
    mintAddress: string;
    expected: ExpectedOnChainCredential;
    approvedIssuers: readonly string[];
    knownTxSignature?: string | null;
  }): Promise<OnChainCredentialVerification>;
  issueCredentialOnChain(params: {
    issuer: Keypair;
    mintKeypair: Keypair;
    proof: PassProofRecord;
    appOrigin: string;
  }): Promise<{ txSignature: string; issuedAt: string; recipientAta: string }>;
}

export interface CredentialServiceDependencies {
  getRateLimitStore?(): RateLimitStore;
  config: ServerConfig;
  now?: () => Date;
  approvedCohortMappings?: readonly ApprovedCohortCourseMapping[];
  getAuthStore(): AuthStore;
  getPassProofChainReader(): PassProofChainReader;
  getPassProofDecisionReader(): PassProofDecisionReader | null;
  getCredentialStore(): CredentialStore;
  getCredentialChainClient(): CredentialChainClient;
  loadIssuerKeypair(): Promise<Keypair | null>;
  getForbiddenIssuerAddresses?(policyAddress: string): Promise<readonly string[]>;
}

function parseCanonicalPublicKey(value: string): PublicKey | null {
  try {
    const pk = new PublicKey(value);
    return pk.toBase58() === value ? pk : null;
  } catch {
    return null;
  }
}

function truncateUtf8(input: string, maxChars: number): string {
  const trimmed = input.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return trimmed.slice(0, maxChars).trimEnd();
}

export function deriveCredentialMintKeypair(
  issuerSecretKey: Uint8Array,
  commitmentAddress: string,
): Keypair {
  if (!parseCanonicalPublicKey(commitmentAddress)) {
    throw new Error("commitmentAddress must be a canonical Solana public key.");
  }
  const seed = createHmac("sha256", Buffer.from(issuerSecretKey))
    .update("lockin-sbt-v1:")
    .update(commitmentAddress)
    .digest();
  return Keypair.fromSeed(seed);
}

export function deriveCredentialRecipientAta(
  mintAddress: string,
  recipientWallet: string,
): PublicKey {
  return getAssociatedTokenAddressSync(
    new PublicKey(mintAddress),
    new PublicKey(recipientWallet),
    false,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
}

export interface CredentialMetadataSpec {
  name: string;
  symbol: string;
  uri: string;
  additionalMetadata: readonly (readonly [string, string])[];
}

export function buildCredentialMetadataSpec(
  proof: Pick<
    PassProofRecord,
    "commitmentAddress" | "policyAddress" | "courseId" | "courseTitle" | "finalizedAt"
  >,
  appOrigin: string,
): CredentialMetadataSpec {
  const normalizedOrigin = appOrigin.trim().replace(/\/+$/, "");
  const uri = `${normalizedOrigin}/verify/${proof.commitmentAddress}`;
  if (uri.length > 128) {
    throw new Error(`Credential URI exceeds 128-character bound (${uri.length}).`);
  }

  return {
    name: truncateUtf8(`Lock-In: ${proof.courseTitle}`, 32),
    symbol: CREDENTIAL_SYMBOL,
    uri,
    additionalMetadata: [
      ["schema", CREDENTIAL_SCHEMA_VERSION],
      ["commitment", proof.commitmentAddress],
      ["policy", proof.policyAddress],
      ["course_id", proof.courseId],
      ["passed_at", proof.finalizedAt],
      ["level", CREDENTIAL_LEVEL],
    ],
  };
}

export function calculateCredentialMintRentSpace(
  issuer: PublicKey,
  mint: PublicKey,
  spec: CredentialMetadataSpec,
): { mintLen: number; metadataLen: number; totalRentLen: number } {
  const tokenMetadata: TokenMetadata = {
    updateAuthority: issuer,
    mint,
    name: spec.name,
    symbol: spec.symbol,
    uri: spec.uri,
    additionalMetadata: spec.additionalMetadata.map(([k, v]) => [k, v] as [string, string]),
  };
  const mintLen = getMintLen([ExtensionType.NonTransferable, ExtensionType.MetadataPointer]);
  const metadataLen = TYPE_SIZE + LENGTH_SIZE + packTokenMetadata(tokenMetadata).length;
  return {
    mintLen,
    metadataLen,
    totalRentLen: mintLen + metadataLen,
  };
}

export function buildCompletionCredentialTransaction(params: {
  issuer: PublicKey;
  mint: PublicKey;
  recipientWallet: PublicKey;
  spec: CredentialMetadataSpec;
  mintRentLamports: number;
  recentBlockhash: string;
}): { transaction: Transaction; recipientAta: PublicKey; mintLen: number } {
  const { issuer, mint, recipientWallet, spec, mintRentLamports, recentBlockhash } = params;
  const { mintLen } = calculateCredentialMintRentSpace(issuer, mint, spec);
  const recipientAta = getAssociatedTokenAddressSync(
    mint,
    recipientWallet,
    false,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );

  const transaction = new Transaction({
    feePayer: issuer,
    recentBlockhash,
  });

  transaction.add(
    SystemProgram.createAccount({
      fromPubkey: issuer,
      newAccountPubkey: mint,
      space: mintLen,
      lamports: mintRentLamports,
      programId: TOKEN_2022_PROGRAM_ID,
    }),
    createInitializeNonTransferableMintInstruction(mint, TOKEN_2022_PROGRAM_ID),
    createInitializeMetadataPointerInstruction(mint, null, mint, TOKEN_2022_PROGRAM_ID),
    createInitializeMint2Instruction(mint, 0, issuer, null, TOKEN_2022_PROGRAM_ID),
    createInitializeInstruction({
      programId: TOKEN_2022_PROGRAM_ID,
      mint,
      metadata: mint,
      name: spec.name,
      symbol: spec.symbol,
      uri: spec.uri,
      mintAuthority: issuer,
      updateAuthority: issuer,
    }),
    ...spec.additionalMetadata.map(([field, value]) =>
      createUpdateFieldInstruction({
        programId: TOKEN_2022_PROGRAM_ID,
        metadata: mint,
        updateAuthority: issuer,
        field,
        value,
      }),
    ),
    createAssociatedTokenAccountIdempotentInstruction(
      issuer,
      recipientAta,
      recipientWallet,
      mint,
      TOKEN_2022_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    ),
    createMintToInstruction(mint, recipientAta, issuer, BigInt(1), [], TOKEN_2022_PROGRAM_ID),
    createSetAuthorityInstruction(
      mint,
      issuer,
      AuthorityType.MintTokens,
      null,
      [],
      TOKEN_2022_PROGRAM_ID,
    ),
    createUpdateAuthorityInstruction({
      programId: TOKEN_2022_PROGRAM_ID,
      metadata: mint,
      oldAuthority: issuer,
      newAuthority: null,
    }),
  );

  return { transaction, recipientAta, mintLen };
}

export async function parseKeypairSecretConfig(rawSecret: string): Promise<Keypair | null> {
  const trimmed = rawSecret.trim();
  if (!trimmed) return null;

  let jsonText = trimmed;
  if (!trimmed.startsWith("[")) {
    jsonText = await readFile(trimmed, "utf8");
  }

  const parsed = JSON.parse(jsonText) as unknown;
  if (!Array.isArray(parsed) || parsed.length !== 64) {
    throw new Error("LOCKIN_CREDENTIAL_ISSUER_SECRET_KEY must be a 64-byte Solana JSON keypair.");
  }
  return Keypair.fromSecretKey(Uint8Array.from(parsed as number[]));
}

export function assertDistinctCredentialIssuer(
  issuerAddress: string,
  forbiddenAddresses: readonly string[],
): void {
  for (const addr of forbiddenAddresses) {
    if (addr && addr === issuerAddress) {
      throw new Error(
        "Credential issuer address must be distinct from operator, verifier, appeal reviewer, and reserve addresses.",
      );
    }
  }
}

export function formatCredentialDto(params: {
  proof: Pick<
    PassProofRecord,
    "commitmentAddress" | "policyAddress" | "courseId" | "courseTitle" | "finalizedAt"
  >;
  mintAddress: string;
  recipientWallet: string;
  recipientAta: string;
  issuerAddress: string;
  issuedAt: string;
  txSignature: string;
  nonTransferableVerified: boolean;
}): CompletionCredentialDto {
  return {
    commitmentAddress: params.proof.commitmentAddress,
    mintAddress: params.mintAddress,
    recipientWallet: params.recipientWallet,
    recipientAta: params.recipientAta,
    issuerAddress: params.issuerAddress,
    policyAddress: params.proof.policyAddress,
    courseId: params.proof.courseId,
    courseTitle: params.proof.courseTitle,
    level: CREDENTIAL_LEVEL,
    passedAt: params.proof.finalizedAt,
    issuedAt: params.issuedAt,
    txSignature: params.txSignature,
    mintExplorerUrl: buildDevnetAddressExplorerUrl(params.mintAddress),
    txExplorerUrl: buildDevnetTxExplorerUrl(params.txSignature),
    nonTransferableVerified: params.nonTransferableVerified,
  };
}

export class SolanaCredentialChainClient implements CredentialChainClient {
  private readonly connection: Connection;

  constructor(rpcUrl: string, connectionOverride?: Connection) {
    this.connection = connectionOverride ?? new Connection(rpcUrl, "confirmed");
  }

  async verifyCredentialOnChain(params: {
    mintAddress: string;
    expected: ExpectedOnChainCredential;
    approvedIssuers: readonly string[];
    knownTxSignature?: string | null;
  }): Promise<OnChainCredentialVerification> {
    const mintPubkey = parseCanonicalPublicKey(params.mintAddress);
    const recipientPubkey = parseCanonicalPublicKey(params.expected.recipientWallet);
    if (!mintPubkey || !recipientPubkey) {
      return { verified: false, reason: "INVALID_ADDRESS" };
    }

    const approvedSet = new Set(params.approvedIssuers.filter(Boolean));
    if (approvedSet.size === 0) {
      return { verified: false, reason: "NO_APPROVED_ISSUER" };
    }

    const recipientAta = getAssociatedTokenAddressSync(
      mintPubkey,
      recipientPubkey,
      false,
      TOKEN_2022_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    );

    const [mintInfo, ataInfo] = await Promise.all([
      this.connection.getAccountInfo(mintPubkey, "confirmed"),
      this.connection.getAccountInfo(recipientAta, "confirmed"),
    ]);

    if (!mintInfo) {
      return { verified: false, reason: "MINT_NOT_FOUND" };
    }
    if (!mintInfo.owner.equals(TOKEN_2022_PROGRAM_ID)) {
      return { verified: false, reason: "MINT_OWNER_MISMATCH" };
    }

    const unpackedMint = unpackMint(mintPubkey, mintInfo, TOKEN_2022_PROGRAM_ID);
    if (
      !unpackedMint.isInitialized ||
      unpackedMint.decimals !== 0 ||
      unpackedMint.supply !== BigInt(1) ||
      unpackedMint.mintAuthority !== null ||
      unpackedMint.freezeAuthority !== null
    ) {
      return { verified: false, reason: "MINT_AUTHORITY_OR_SUPPLY_INVALID" };
    }

    if (!getNonTransferable(unpackedMint)) {
      return { verified: false, reason: "NOT_NON_TRANSFERABLE" };
    }

    const metadataPointer = getMetadataPointerState(unpackedMint);
    if (
      !metadataPointer ||
      metadataPointer.authority !== null ||
      !metadataPointer.metadataAddress ||
      !metadataPointer.metadataAddress.equals(mintPubkey)
    ) {
      return { verified: false, reason: "METADATA_POINTER_INVALID" };
    }

    const rawMetadata = getExtensionData(ExtensionType.TokenMetadata, unpackedMint.tlvData);
    if (!rawMetadata) {
      return { verified: false, reason: "TOKEN_METADATA_MISSING" };
    }

    const metadata = unpackTokenMetadata(rawMetadata);
    if (metadata.updateAuthority) {
      return { verified: false, reason: "METADATA_NOT_IMMUTABLE" };
    }

    const fields = new Map<string, string>(metadata.additionalMetadata);
    if (
      fields.get("schema") !== CREDENTIAL_SCHEMA_VERSION ||
      fields.get("commitment") !== params.expected.commitmentAddress ||
      fields.get("policy") !== params.expected.policyAddress ||
      fields.get("course_id") !== params.expected.courseId ||
      fields.get("passed_at") !== params.expected.passedAt ||
      fields.get("level") !== params.expected.level
    ) {
      return { verified: false, reason: "METADATA_MISMATCH" };
    }

    if (!ataInfo?.owner.equals(TOKEN_2022_PROGRAM_ID)) {
      return { verified: false, reason: "RECIPIENT_ATA_MISSING" };
    }

    const unpackedAta = unpackAccount(recipientAta, ataInfo, TOKEN_2022_PROGRAM_ID);
    if (
      !unpackedAta.mint.equals(mintPubkey) ||
      !unpackedAta.owner.equals(recipientPubkey) ||
      unpackedAta.amount !== BigInt(1) ||
      !getNonTransferableAccount(unpackedAta)
    ) {
      return { verified: false, reason: "RECIPIENT_BALANCE_OR_EXTENSION_INVALID" };
    }

    // Verify cryptographic issuer signature on the mint creation transaction.
    let candidateSignatures: string[] = [];
    if (params.knownTxSignature) {
      candidateSignatures = [params.knownTxSignature];
    } else {
      const sigInfos = await this.connection.getSignaturesForAddress(
        mintPubkey,
        { limit: 10 },
        "confirmed",
      );
      candidateSignatures = sigInfos
        .filter((item) => item.err === null)
        .reverse()
        .map((item) => item.signature);
    }

    for (const signature of candidateSignatures) {
      const tx = await this.connection.getTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
      if (!tx?.meta || tx.meta.err !== null) continue;

      const message = tx.transaction.message;
      const accountKeys = message.getAccountKeys({
        accountKeysFromLookups: tx.meta.loadedAddresses,
      });

      let includesMint = false;
      let includesToken2022 = false;
      let matchedIssuer: string | null = null;
      const token2022Address = TOKEN_2022_PROGRAM_ID.toBase58();
      for (let i = 0; i < accountKeys.length; i += 1) {
        const key = accountKeys.get(i);
        if (!key) continue;
        const base58 = key.toBase58();
        if (base58 === params.mintAddress) {
          includesMint = true;
        }
        if (base58 === token2022Address) {
          includesToken2022 = true;
        }
        if (message.isAccountSigner(i) && approvedSet.has(base58)) {
          matchedIssuer = base58;
        }
      }

      if (includesMint && includesToken2022 && matchedIssuer) {
        const issuedAt = tx.blockTime
          ? toRfc3339Seconds(tx.blockTime)
          : toRfc3339Seconds(Math.floor(Date.now() / 1000));
        return {
          verified: true,
          mintAddress: params.mintAddress,
          recipientAta: recipientAta.toBase58(),
          issuerAddress: matchedIssuer,
          txSignature: signature,
          issuedAt,
          nonTransferableVerified: true,
        };
      }
    }

    return { verified: false, reason: "ISSUER_SIGNER_NOT_VERIFIED" };
  }

  async issueCredentialOnChain(params: {
    issuer: Keypair;
    mintKeypair: Keypair;
    proof: PassProofRecord;
    appOrigin: string;
  }): Promise<{ txSignature: string; issuedAt: string; recipientAta: string }> {
    const spec = buildCredentialMetadataSpec(params.proof, params.appOrigin);
    const { totalRentLen } = calculateCredentialMintRentSpace(
      params.issuer.publicKey,
      params.mintKeypair.publicKey,
      spec,
    );

    const [mintRentLamports, latestBlockhash] = await Promise.all([
      this.connection.getMinimumBalanceForRentExemption(totalRentLen, "confirmed"),
      this.connection.getLatestBlockhash("confirmed"),
    ]);

    const { transaction, recipientAta } = buildCompletionCredentialTransaction({
      issuer: params.issuer.publicKey,
      mint: params.mintKeypair.publicKey,
      recipientWallet: new PublicKey(params.proof.learnerWallet),
      spec,
      mintRentLamports,
      recentBlockhash: latestBlockhash.blockhash,
    });

    transaction.sign(params.issuer, params.mintKeypair);
    const rawTx = transaction.serialize();
    if (rawTx.length > CREDENTIAL_MAX_TX_BYTES) {
      throw new Error(
        `Credential issuance transaction exceeds ${CREDENTIAL_MAX_TX_BYTES} bytes (${rawTx.length}).`,
      );
    }

    const txSignature = await this.connection.sendRawTransaction(rawTx, {
      skipPreflight: false,
      preflightCommitment: "confirmed",
    });

    const confirmation = await this.connection.confirmTransaction(
      {
        signature: txSignature,
        blockhash: latestBlockhash.blockhash,
        lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
      },
      "confirmed",
    );
    if (confirmation.value.err) {
      throw new Error(
        `Credential mint transaction failed on Devnet: ${JSON.stringify(confirmation.value.err)}`,
      );
    }

    const issuedAt = toRfc3339Seconds(Math.floor(Date.now() / 1000));
    return {
      txSignature,
      issuedAt,
      recipientAta: recipientAta.toBase58(),
    };
  }
}

function mapPgCredentialRow(row: {
  commitment_address: string;
  recipient_wallet: string;
  policy_address: string;
  course_id: string;
  issuer_pubkey: string;
  mint_address: string;
  recipient_ata: string;
  credential_level: string;
  status: string;
  tx_signature: string | null;
  error_message: string | null;
  pending_lease_id: string | null;
  created_at: Date;
  updated_at: Date;
  confirmed_at: Date | null;
}): CompletionCredentialRow {
  return {
    commitmentAddress: row.commitment_address,
    recipientWallet: row.recipient_wallet,
    policyAddress: row.policy_address,
    courseId: row.course_id,
    issuerPubkey: row.issuer_pubkey,
    mintAddress: row.mint_address,
    recipientAta: row.recipient_ata,
    credentialLevel: "PASS",
    status: row.status as CredentialRowStatus,
    txSignature: row.tx_signature,
    errorMessage: row.error_message,
    pendingLeaseId: row.pending_lease_id,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    confirmedAt: row.confirmed_at ? new Date(row.confirmed_at) : null,
  };
}

export class PostgresCredentialStore implements CredentialStore {
  constructor(private readonly db: Queryable) {}

  async findByCommitment(commitmentAddress: string): Promise<CompletionCredentialRow | null> {
    const res = await this.db.query<{
      commitment_address: string;
      recipient_wallet: string;
      policy_address: string;
      course_id: string;
      issuer_pubkey: string;
      mint_address: string;
      recipient_ata: string;
      credential_level: string;
      status: string;
      tx_signature: string | null;
      error_message: string | null;
      pending_lease_id: string | null;
      created_at: Date;
      updated_at: Date;
      confirmed_at: Date | null;
    }>(
      `SELECT commitment_address, recipient_wallet, policy_address, course_id, issuer_pubkey,
              mint_address, recipient_ata, credential_level, status, tx_signature, error_message,
              pending_lease_id, created_at, updated_at, confirmed_at
       FROM public.completion_credentials
       WHERE commitment_address = $1
       LIMIT 1`,
      [commitmentAddress],
    );
    return res.rows[0] ? mapPgCredentialRow(res.rows[0]) : null;
  }

  async claimIssuanceLease(params: {
    commitmentAddress: string;
    recipientWallet: string;
    policyAddress: string;
    courseId: string;
    issuerPubkey: string;
    mintAddress: string;
    recipientAta: string;
    leaseId: string;
    now: Date;
    staleBefore: Date;
  }): Promise<ClaimIssuanceLeaseResult> {
    const inserted = await this.db.query<{
      commitment_address: string;
      recipient_wallet: string;
      policy_address: string;
      course_id: string;
      issuer_pubkey: string;
      mint_address: string;
      recipient_ata: string;
      credential_level: string;
      status: string;
      tx_signature: string | null;
      error_message: string | null;
      pending_lease_id: string | null;
      created_at: Date;
      updated_at: Date;
      confirmed_at: Date | null;
    }>(
      `INSERT INTO public.completion_credentials (
         commitment_address, recipient_wallet, policy_address, course_id, issuer_pubkey,
         mint_address, recipient_ata, credential_level, status, pending_lease_id, created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'PASS', 'PENDING', $8, $9, $9)
       ON CONFLICT (commitment_address) DO NOTHING
       RETURNING commitment_address, recipient_wallet, policy_address, course_id, issuer_pubkey,
                 mint_address, recipient_ata, credential_level, status, tx_signature, error_message,
                 pending_lease_id, created_at, updated_at, confirmed_at`,
      [
        params.commitmentAddress,
        params.recipientWallet,
        params.policyAddress,
        params.courseId,
        params.issuerPubkey,
        params.mintAddress,
        params.recipientAta,
        params.leaseId,
        params.now,
      ],
    );
    if (inserted.rows[0]) {
      return { kind: "acquired", row: mapPgCredentialRow(inserted.rows[0]) };
    }

    // Attempt atomic takeover ONLY for FAILED rows or stale PENDING leases (never CONFIRMED).
    const takenOver = await this.db.query<{
      commitment_address: string;
      recipient_wallet: string;
      policy_address: string;
      course_id: string;
      issuer_pubkey: string;
      mint_address: string;
      recipient_ata: string;
      credential_level: string;
      status: string;
      tx_signature: string | null;
      error_message: string | null;
      pending_lease_id: string | null;
      created_at: Date;
      updated_at: Date;
      confirmed_at: Date | null;
    }>(
      `UPDATE public.completion_credentials
       SET status = 'PENDING',
           pending_lease_id = $2,
           error_message = NULL,
           updated_at = $3
       WHERE commitment_address = $1
         AND status <> 'CONFIRMED'
         AND (status = 'FAILED' OR (status = 'PENDING' AND updated_at < $4))
       RETURNING commitment_address, recipient_wallet, policy_address, course_id, issuer_pubkey,
                 mint_address, recipient_ata, credential_level, status, tx_signature, error_message,
                 pending_lease_id, created_at, updated_at, confirmed_at`,
      [params.commitmentAddress, params.leaseId, params.now, params.staleBefore],
    );
    if (takenOver.rows[0]) {
      return { kind: "acquired", row: mapPgCredentialRow(takenOver.rows[0]) };
    }

    const existing = await this.findByCommitment(params.commitmentAddress);
    if (!existing) {
      throw new Error("Credential row disappeared during lease acquisition.");
    }
    if (existing.status === "CONFIRMED") {
      return { kind: "confirmed", row: existing };
    }
    return { kind: "in_progress", row: existing };
  }

  async markConfirmed(params: {
    commitmentAddress: string;
    leaseId: string;
    txSignature: string;
    confirmedAt: Date;
  }): Promise<CompletionCredentialRow | null> {
    const res = await this.db.query<{
      commitment_address: string;
      recipient_wallet: string;
      policy_address: string;
      course_id: string;
      issuer_pubkey: string;
      mint_address: string;
      recipient_ata: string;
      credential_level: string;
      status: string;
      tx_signature: string | null;
      error_message: string | null;
      pending_lease_id: string | null;
      created_at: Date;
      updated_at: Date;
      confirmed_at: Date | null;
    }>(
      `UPDATE public.completion_credentials
       SET status = 'CONFIRMED',
           tx_signature = COALESCE(tx_signature, $2),
           error_message = NULL,
           pending_lease_id = NULL,
           updated_at = $3,
           confirmed_at = COALESCE(confirmed_at, $3)
       WHERE commitment_address = $1
         AND status <> 'CONFIRMED'
         AND (pending_lease_id = $4 OR pending_lease_id IS NULL)
       RETURNING commitment_address, recipient_wallet, policy_address, course_id, issuer_pubkey,
                 mint_address, recipient_ata, credential_level, status, tx_signature, error_message,
                 pending_lease_id, created_at, updated_at, confirmed_at`,
      [params.commitmentAddress, params.txSignature, params.confirmedAt, params.leaseId],
    );
    if (res.rows[0]) {
      return mapPgCredentialRow(res.rows[0]);
    }
    return this.findByCommitment(params.commitmentAddress);
  }

  async markFailed(params: {
    commitmentAddress: string;
    leaseId: string;
    errorMessage: string;
    now: Date;
  }): Promise<boolean> {
    const res = await this.db.query(
      `UPDATE public.completion_credentials
       SET status = 'FAILED',
           error_message = $3,
           pending_lease_id = NULL,
           updated_at = $4
       WHERE commitment_address = $1
         AND status = 'PENDING'
         AND pending_lease_id = $2`,
      [params.commitmentAddress, params.leaseId, params.errorMessage, params.now],
    );
    return (res.rowCount ?? 0) > 0;
  }
}

export class MemoryCredentialStore implements CredentialStore {
  readonly rows = new Map<string, CompletionCredentialRow>();

  async findByCommitment(commitmentAddress: string): Promise<CompletionCredentialRow | null> {
    const existing = this.rows.get(commitmentAddress);
    return existing ? { ...existing } : null;
  }

  async claimIssuanceLease(params: {
    commitmentAddress: string;
    recipientWallet: string;
    policyAddress: string;
    courseId: string;
    issuerPubkey: string;
    mintAddress: string;
    recipientAta: string;
    leaseId: string;
    now: Date;
    staleBefore: Date;
  }): Promise<ClaimIssuanceLeaseResult> {
    const existing = this.rows.get(params.commitmentAddress);
    if (!existing) {
      const created: CompletionCredentialRow = {
        commitmentAddress: params.commitmentAddress,
        recipientWallet: params.recipientWallet,
        policyAddress: params.policyAddress,
        courseId: params.courseId,
        issuerPubkey: params.issuerPubkey,
        mintAddress: params.mintAddress,
        recipientAta: params.recipientAta,
        credentialLevel: "PASS",
        status: "PENDING",
        txSignature: null,
        errorMessage: null,
        pendingLeaseId: params.leaseId,
        createdAt: params.now,
        updatedAt: params.now,
        confirmedAt: null,
      };
      this.rows.set(params.commitmentAddress, created);
      return { kind: "acquired", row: { ...created } };
    }

    if (existing.status === "CONFIRMED") {
      return { kind: "confirmed", row: { ...existing } };
    }

    const canTakeOver =
      existing.status === "FAILED" ||
      (existing.status === "PENDING" && existing.updatedAt.getTime() < params.staleBefore.getTime());

    if (canTakeOver) {
      const updated: CompletionCredentialRow = {
        ...existing,
        status: "PENDING",
        pendingLeaseId: params.leaseId,
        errorMessage: null,
        updatedAt: params.now,
      };
      this.rows.set(params.commitmentAddress, updated);
      return { kind: "acquired", row: { ...updated } };
    }

    return { kind: "in_progress", row: { ...existing } };
  }

  async markConfirmed(params: {
    commitmentAddress: string;
    leaseId: string;
    txSignature: string;
    confirmedAt: Date;
  }): Promise<CompletionCredentialRow | null> {
    const existing = this.rows.get(params.commitmentAddress);
    if (!existing) return null;
    if (existing.status === "CONFIRMED") return { ...existing };
    if (existing.pendingLeaseId !== null && existing.pendingLeaseId !== params.leaseId) {
      return { ...existing };
    }
    const updated: CompletionCredentialRow = {
      ...existing,
      status: "CONFIRMED",
      txSignature: existing.txSignature ?? params.txSignature,
      errorMessage: null,
      pendingLeaseId: null,
      updatedAt: params.confirmedAt,
      confirmedAt: existing.confirmedAt ?? params.confirmedAt,
    };
    this.rows.set(params.commitmentAddress, updated);
    return { ...updated };
  }

  async markFailed(params: {
    commitmentAddress: string;
    leaseId: string;
    errorMessage: string;
    now: Date;
  }): Promise<boolean> {
    const existing = this.rows.get(params.commitmentAddress);
    if (existing?.status !== "PENDING" || existing.pendingLeaseId !== params.leaseId) {
      return false;
    }
    this.rows.set(params.commitmentAddress, {
      ...existing,
      status: "FAILED",
      errorMessage: params.errorMessage,
      pendingLeaseId: null,
      updatedAt: params.now,
    });
    return true;
  }
}

function defaultDependencies(): CredentialServiceDependencies {
  const config = getServerConfig();
  return {
    config,
    now: () => new Date(),
    getAuthStore: () => new PostgresAuthStore(getDbPool()),
    getRateLimitStore: () => new PostgresRateLimitStore(getDbPool()),
    getPassProofChainReader: () => new SolanaPassProofChainReader(config.rpcUrl, config.programId),
    getPassProofDecisionReader: () =>
      config.databaseUrl ? new PostgresPassProofDecisionReader(getDbPool()) : null,
    getCredentialStore: () => new PostgresCredentialStore(getDbPool()),
    getCredentialChainClient: () => new SolanaCredentialChainClient(config.rpcUrl),
    loadIssuerKeypair: () => parseKeypairSecretConfig(config.credentialIssuerSecretKey),
    getForbiddenIssuerAddresses: async (policyAddress: string) => {
      const cohort = await new SolanaChainClient(config.rpcUrl, config.programId).getCohort(
        policyAddress,
      );
      if (!cohort) return [];
      return [
        cohort.operator,
        cohort.verifier,
        cohort.appealReviewer,
        cohort.slashDestination,
        ...(cohort.v2 ? [cohort.v2.reserve] : []),
      ];
    },
  };
}

function expectedFromProof(proof: PassProofRecord): ExpectedOnChainCredential {
  return {
    commitmentAddress: proof.commitmentAddress,
    policyAddress: proof.policyAddress,
    courseId: proof.courseId,
    recipientWallet: proof.learnerWallet,
    passedAt: proof.finalizedAt,
    level: CREDENTIAL_LEVEL,
  };
}

export async function respondToGetProofCredential(
  rawId: string,
  dependencies: CredentialServiceDependencies = defaultDependencies(),
): Promise<Response> {
  const proofRes = await resolvePassProof({
    rawId,
    chainReader: dependencies.getPassProofChainReader(),
    decisionReader: dependencies.getPassProofDecisionReader(),
    config: dependencies.config,
    approvedCohorts: dependencies.approvedCohortMappings,
  });

  if (proofRes.status === "UNAVAILABLE") {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", proofRes.message);
  }
  if (proofRes.status !== "VERIFIED") {
    return apiError(404, "COMMITMENT_NOT_FOUND", "Verified PASS proof not found.");
  }

  const { proof } = proofRes;
  const expected = expectedFromProof(proof);

  try {
    const store = dependencies.getCredentialStore();
    const chain = dependencies.getCredentialChainClient();
    const existing = await store.findByCommitment(proof.commitmentAddress);
    const issuerKeypair = await dependencies.loadIssuerKeypair();

    const approvedIssuers = Array.from(
      new Set([
        ...dependencies.config.credentialApprovedIssuers,
        ...(issuerKeypair ? [issuerKeypair.publicKey.toBase58()] : []),
      ]),
    );

    const candidateMint = existing
      ? existing.mintAddress
      : issuerKeypair
        ? deriveCredentialMintKeypair(issuerKeypair.secretKey, proof.commitmentAddress).publicKey.toBase58()
        : null;

    if (!candidateMint || approvedIssuers.length === 0) {
      const payload: ProofCredentialStatusDto = {
        status: "NOT_ISSUED",
        commitmentAddress: proof.commitmentAddress,
      };
      return apiJson(payload);
    }

    const verification = await chain.verifyCredentialOnChain({
      mintAddress: candidateMint,
      expected,
      approvedIssuers,
      knownTxSignature: existing?.txSignature ?? null,
    });

    if (!verification.verified) {
      const payload: ProofCredentialStatusDto = {
        status: "NOT_ISSUED",
        commitmentAddress: proof.commitmentAddress,
      };
      return apiJson(payload);
    }

    const credential = formatCredentialDto({
      proof,
      mintAddress: verification.mintAddress,
      recipientWallet: proof.learnerWallet,
      recipientAta: verification.recipientAta,
      issuerAddress: verification.issuerAddress,
      issuedAt: existing?.confirmedAt
        ? toRfc3339Seconds(Math.floor(existing.confirmedAt.getTime() / 1000))
        : verification.issuedAt,
      txSignature: existing?.txSignature ?? verification.txSignature,
      nonTransferableVerified: verification.nonTransferableVerified,
    });

    const payload: ProofCredentialStatusDto = {
      status: "ISSUED",
      commitmentAddress: proof.commitmentAddress,
      credential,
    };
    return apiJson(payload);
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Completion credential status is temporarily unavailable.",
    );
  }
}

export async function respondToIssueMyCredential(
  cookieHeader: string | null,
  rawBody: unknown,
  dependencies: CredentialServiceDependencies = defaultDependencies(),
): Promise<Response> {
  if (!extractSessionCookieToken(cookieHeader)) {
    return apiError(401, "UNAUTHENTICATED", "Sign in with your wallet.");
  }

  let sessionWallet: string | null = null;
  try {
    sessionWallet = await resolveWalletSession(
      dependencies.getAuthStore(),
      cookieHeader,
      dependencies.config.sessionSecret,
    );
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Unable to verify wallet session right now.",
    );
  }

  if (!sessionWallet) {
    return apiError(401, "UNAUTHENTICATED", "Sign in with your wallet.");
  }

  if (!rawBody || typeof rawBody !== "object") {
    return apiError(400, "BAD_REQUEST", "Request body must be a JSON object.");
  }
  const bodyObj = rawBody as Record<string, unknown>;
  const allowedKeys = Object.keys(bodyObj);
  if (allowedKeys.length !== 1 || typeof bodyObj.commitmentAddress !== "string") {
    return apiError(400, "BAD_REQUEST", "Request body must include only commitmentAddress.");
  }

  const commitmentAddress = bodyObj.commitmentAddress.trim();
  if (!parseCanonicalPublicKey(commitmentAddress)) {
    return apiError(400, "BAD_REQUEST", "commitmentAddress must be a valid Solana public key.");
  }

  try {
    const allowed = await dependencies.getRateLimitStore?.().hit(
      `credential:issue:${sessionWallet}`,
      10,
      60,
      dependencies.now?.(),
    );
    if (allowed === false) {
      return apiError(429, "RATE_LIMITED", "Too many credential requests. Try again in a minute.");
    }
  } catch {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", "Credential issuance is temporarily unavailable.");
  }

  const proofRes = await resolvePassProof({
    rawId: commitmentAddress,
    chainReader: dependencies.getPassProofChainReader(),
    decisionReader: dependencies.getPassProofDecisionReader(),
    config: dependencies.config,
    approvedCohorts: dependencies.approvedCohortMappings,
  });

  if (proofRes.status === "UNAVAILABLE") {
    return apiError(503, "TEMPORARILY_UNAVAILABLE", proofRes.message);
  }
  if (proofRes.status === "NOT_FOUND") {
    return apiError(404, "COMMITMENT_NOT_FOUND", "Commitment was not found on Solana Devnet.");
  }
  if (proofRes.status === "NOT_PASSED") {
    return apiError(
      403,
      "CREDENTIAL_FORBIDDEN",
      "Only commitments with a confirmed FINAL/PASS or SETTLED/PASS outcome can issue a credential.",
    );
  }

  const { proof } = proofRes;
  if (proof.learnerWallet !== sessionWallet) {
    return apiError(
      403,
      "CREDENTIAL_FORBIDDEN",
      "Only the passing learner wallet can opt in to issue this completion credential.",
    );
  }

  let issuer: Keypair | null = null;
  try {
    issuer = await dependencies.loadIssuerKeypair();
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Credential issuer signer is misconfigured.",
    );
  }

  if (!issuer) {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Credential issuance is not configured on this server.",
    );
  }

  const issuerAddress = issuer.publicKey.toBase58();
  if (
    dependencies.config.credentialIssuerAddress &&
    dependencies.config.credentialIssuerAddress !== issuerAddress
  ) {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Configured credential issuer address does not match issuer signer.",
    );
  }

  if (dependencies.getForbiddenIssuerAddresses) {
    try {
      const forbidden = await dependencies.getForbiddenIssuerAddresses(proof.policyAddress);
      assertDistinctCredentialIssuer(issuerAddress, forbidden);
    } catch {
      return apiError(
        503,
        "TEMPORARILY_UNAVAILABLE",
        "Credential issuer role separation check failed.",
      );
    }
  }

  const approvedIssuers = Array.from(
    new Set([...dependencies.config.credentialApprovedIssuers, issuerAddress]),
  );

  const mintKeypair = deriveCredentialMintKeypair(issuer.secretKey, proof.commitmentAddress);
  const mintAddress = mintKeypair.publicKey.toBase58();
  const recipientAta = deriveCredentialRecipientAta(mintAddress, proof.learnerWallet).toBase58();
  const now = (dependencies.now ?? (() => new Date()))();
  const staleBefore = new Date(now.getTime() - CREDENTIAL_PENDING_LEASE_TTL_MS);
  const leaseId = randomUUID();

  const store = dependencies.getCredentialStore();
  const chain = dependencies.getCredentialChainClient();
  const expected = expectedFromProof(proof);

  let leaseResult: ClaimIssuanceLeaseResult;
  try {
    leaseResult = await store.claimIssuanceLease({
      commitmentAddress: proof.commitmentAddress,
      recipientWallet: proof.learnerWallet,
      policyAddress: proof.policyAddress,
      courseId: proof.courseId,
      issuerPubkey: issuerAddress,
      mintAddress,
      recipientAta,
      leaseId,
      now,
      staleBefore,
    });
  } catch {
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Could not reserve credential issuance record.",
    );
  }

  if (leaseResult.kind === "confirmed") {
    const row = leaseResult.row;
    const verification = await chain.verifyCredentialOnChain({
      mintAddress: row.mintAddress,
      expected,
      approvedIssuers: Array.from(new Set([...approvedIssuers, row.issuerPubkey])),
      knownTxSignature: row.txSignature,
    });
    if (!verification.verified) {
      return apiError(
        503,
        "TEMPORARILY_UNAVAILABLE",
        "Confirmed credential could not be verified on Devnet right now.",
      );
    }

    const payload: IssueCredentialResponseDto = {
      alreadyIssued: true,
      credential: formatCredentialDto({
        proof,
        mintAddress: verification.mintAddress,
        recipientWallet: proof.learnerWallet,
        recipientAta: verification.recipientAta,
        issuerAddress: verification.issuerAddress,
        issuedAt: row.confirmedAt
          ? toRfc3339Seconds(Math.floor(row.confirmedAt.getTime() / 1000))
          : verification.issuedAt,
        txSignature: row.txSignature ?? verification.txSignature,
        nonTransferableVerified: true,
      }),
    };
    return apiJson(payload, 200);
  }

  if (leaseResult.kind === "in_progress") {
    return apiError(
      409,
      "CREDENTIAL_ISSUANCE_IN_PROGRESS",
      "Credential issuance is already in progress for this commitment.",
    );
  }

  // Crash-recovery check: inspect deterministic mintAddress on-chain BEFORE sending any transaction.
  try {
    const preCheck = await chain.verifyCredentialOnChain({
      mintAddress,
      expected,
      approvedIssuers,
    });
    if (preCheck.verified) {
      const confirmedAt = new Date(preCheck.issuedAt);
      await store.markConfirmed({
        commitmentAddress: proof.commitmentAddress,
        leaseId,
        txSignature: preCheck.txSignature,
        confirmedAt: Number.isNaN(confirmedAt.getTime()) ? now : confirmedAt,
      });

      const payload: IssueCredentialResponseDto = {
        alreadyIssued: true,
        credential: formatCredentialDto({
          proof,
          mintAddress: preCheck.mintAddress,
          recipientWallet: proof.learnerWallet,
          recipientAta: preCheck.recipientAta,
          issuerAddress: preCheck.issuerAddress,
          issuedAt: preCheck.issuedAt,
          txSignature: preCheck.txSignature,
          nonTransferableVerified: true,
        }),
      };
      return apiJson(payload, 200);
    }
  } catch {
    await store.markFailed({
      commitmentAddress: proof.commitmentAddress,
      leaseId,
      errorMessage: "Pre-issuance on-chain check failed.",
      now: (dependencies.now ?? (() => new Date()))(),
    });
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Could not check existing credential state on Solana Devnet.",
    );
  }

  // Mint deterministically in one atomic Token-2022 NonTransferable transaction.
  try {
    const issued = await chain.issueCredentialOnChain({
      issuer,
      mintKeypair,
      proof,
      appOrigin: dependencies.config.appOrigin,
    });

    const confirmedAt = new Date(issued.issuedAt);
    await store.markConfirmed({
      commitmentAddress: proof.commitmentAddress,
      leaseId,
      txSignature: issued.txSignature,
      confirmedAt: Number.isNaN(confirmedAt.getTime()) ? now : confirmedAt,
    });

    const payload: IssueCredentialResponseDto = {
      alreadyIssued: false,
      credential: formatCredentialDto({
        proof,
        mintAddress,
        recipientWallet: proof.learnerWallet,
        recipientAta: issued.recipientAta,
        issuerAddress,
        issuedAt: issued.issuedAt,
        txSignature: issued.txSignature,
        nonTransferableVerified: true,
      }),
    };
    return apiJson(payload, 201);
  } catch (error) {
    // Post-error reconciliation: if the tx actually landed on-chain despite timeout, confirm it rather than failing!
    try {
      const postCheck = await chain.verifyCredentialOnChain({
        mintAddress,
        expected,
        approvedIssuers,
      });
      if (postCheck.verified) {
        const confirmedAt = new Date(postCheck.issuedAt);
        await store.markConfirmed({
          commitmentAddress: proof.commitmentAddress,
          leaseId,
          txSignature: postCheck.txSignature,
          confirmedAt: Number.isNaN(confirmedAt.getTime()) ? now : confirmedAt,
        });
        const payload: IssueCredentialResponseDto = {
          alreadyIssued: false,
          credential: formatCredentialDto({
            proof,
            mintAddress: postCheck.mintAddress,
            recipientWallet: proof.learnerWallet,
            recipientAta: postCheck.recipientAta,
            issuerAddress: postCheck.issuerAddress,
            issuedAt: postCheck.issuedAt,
            txSignature: postCheck.txSignature,
            nonTransferableVerified: true,
          }),
        };
        return apiJson(payload, 201);
      }
    } catch {
      // Fall through to markFailed below.
    }

    const message = error instanceof Error ? error.message : "Credential issuance failed on Devnet.";
    await store.markFailed({
      commitmentAddress: proof.commitmentAddress,
      leaseId,
      errorMessage: message.slice(0, 500),
      now: (dependencies.now ?? (() => new Date()))(),
    });
    return apiError(
      503,
      "TEMPORARILY_UNAVAILABLE",
      "Could not mint completion credential on Solana Devnet right now.",
    );
  }
}
