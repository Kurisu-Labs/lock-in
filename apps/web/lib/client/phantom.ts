import type { Connection, PublicKey, Transaction } from "@solana/web3.js";

export interface PhantomSolanaProvider {
  isPhantom?: boolean;
  publicKey?: { toBase58(): string } | null;
  connect(options?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: { toBase58(): string } }>;
  disconnect(): Promise<void>;
  on?: (
    event: "accountChanged" | "disconnect",
    listener: (publicKey?: { toBase58(): string } | null) => void,
  ) => void;
  off?: (
    event: "accountChanged" | "disconnect",
    listener: (publicKey?: { toBase58(): string } | null) => void,
  ) => void;
  removeListener?: (
    event: "accountChanged" | "disconnect",
    listener: (publicKey?: { toBase58(): string } | null) => void,
  ) => void;
  signMessage(
    message: Uint8Array,
    display?: "utf8" | "hex",
  ): Promise<{ signature: Uint8Array } | Uint8Array>;
  signAndSendTransaction(
    transaction: Transaction,
    options?: { skipPreflight?: boolean; preflightCommitment?: string },
  ): Promise<{ signature: string }>;
}

declare global {
  interface Window {
    phantom?: { solana?: PhantomSolanaProvider };
    solana?: PhantomSolanaProvider;
  }
}

export function getPhantomProvider(): PhantomSolanaProvider | null {
  if (typeof window === "undefined") return null;
  const candidate = window.phantom?.solana ?? window.solana;
  if (candidate?.isPhantom) return candidate;
  return null;
}

export function subscribePhantomAccountChange(
  onAccountChange: (nextWallet: string | null) => void,
): () => void {
  const provider = getPhantomProvider();
  if (!provider?.on) {
    return () => {};
  }

  const handleAccountChanged = (publicKey?: { toBase58(): string } | null) => {
    const nextWallet = publicKey && typeof publicKey.toBase58 === "function" ? publicKey.toBase58() : null;
    onAccountChange(nextWallet);
  };
  const handleDisconnect = () => {
    onAccountChange(null);
  };

  provider.on("accountChanged", handleAccountChanged);
  provider.on("disconnect", handleDisconnect);

  return () => {
    const unsubscribe = provider.off ?? provider.removeListener;
    if (unsubscribe) {
      unsubscribe.call(provider, "accountChanged", handleAccountChanged);
      unsubscribe.call(provider, "disconnect", handleDisconnect);
    }
  };
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export function extractWalletErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const maybeCode = (error as { code?: unknown }).code;
    if (maybeCode === 4001) {
      return "Wallet request was cancelled.";
    }
    const maybeMessage = (error as { message?: unknown }).message;
    if (typeof maybeMessage === "string" && maybeMessage.trim().length > 0) {
      return maybeMessage.trim();
    }
  }
  return fallback;
}

export async function connectPhantomWallet(): Promise<string> {
  const provider = getPhantomProvider();
  if (!provider) {
    throw new Error("Phantom desktop extension was not detected in this browser.");
  }
  const response = await provider.connect();
  return response.publicKey.toBase58();
}

export async function signUtf8MessageWithPhantom(messageUtf8: string): Promise<string> {
  const provider = getPhantomProvider();
  if (!provider) {
    throw new Error("Phantom desktop extension was not detected in this browser.");
  }
  const encoded = new TextEncoder().encode(messageUtf8);
  const result = await provider.signMessage(encoded, "utf8");
  const sigBytes = result instanceof Uint8Array ? result : result.signature;
  if (!(sigBytes instanceof Uint8Array) || sigBytes.length !== 64) {
    throw new Error("Wallet returned an invalid signature.");
  }
  return uint8ToBase64(sigBytes);
}

export async function sendAndConfirmWithPhantom(
  connection: Connection,
  transaction: Transaction,
  feePayer: PublicKey,
): Promise<string> {
  const provider = getPhantomProvider();
  if (!provider) {
    throw new Error("Phantom desktop extension was not detected in this browser.");
  }

  const latest = await connection.getLatestBlockhash("confirmed");
  transaction.recentBlockhash = latest.blockhash;
  transaction.feePayer = feePayer;

  const { signature } = await provider.signAndSendTransaction(transaction, {
    preflightCommitment: "confirmed",
  });

  const confirmation = await connection.confirmTransaction(
    {
      signature,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    },
    "confirmed",
  );

  if (confirmation.value.err) {
    throw new Error(`Transaction failed on Devnet: ${JSON.stringify(confirmation.value.err)}`);
  }

  return signature;
}
