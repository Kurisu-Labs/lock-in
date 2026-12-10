interface PhantomProvider {
  isPhantom?: boolean;
  connect(): Promise<{ publicKey: { toBase58(): string } }>;
  signMessage(
    message: Uint8Array,
    display?: "utf8" | "hex",
  ): Promise<{ signature: Uint8Array } | Uint8Array>;
}

declare global {
  interface Window {
    phantom?: { solana?: PhantomProvider };
    solana?: PhantomProvider;
  }
}

export function hasPhantom(): boolean {
  return getProvider() !== null;
}

function getProvider(): PhantomProvider | null {
  if (typeof window === "undefined") return null;
  const candidate = window.phantom?.solana ?? window.solana;
  return candidate?.isPhantom ? candidate : null;
}

export async function connectPhantom(): Promise<string> {
  const provider = getProvider();
  if (!provider) throw new Error("Phantom was not found in this browser.");
  const { publicKey } = await provider.connect();
  return publicKey.toBase58();
}

export async function signWithPhantom(message: string): Promise<string> {
  const provider = getProvider();
  if (!provider) throw new Error("Phantom was not found in this browser.");
  const result = await provider.signMessage(new TextEncoder().encode(message), "utf8");
  const bytes = result instanceof Uint8Array ? result : result.signature;
  if (!(bytes instanceof Uint8Array) || bytes.length !== 64) {
    throw new Error("Phantom returned a signature of the wrong length.");
  }
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return window.btoa(binary);
}

export function walletErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    if ((error as { code?: unknown }).code === 4001) return "You cancelled the request in Phantom.";
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message.trim();
  }
  return "Phantom could not complete the request.";
}
