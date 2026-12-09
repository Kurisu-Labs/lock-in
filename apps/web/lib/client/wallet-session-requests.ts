import type { ApiResponse } from "./api";

const REAUTHENTICATION_KEY = "lockin_wallet_requires_sign_in";
type SessionResponse = ApiResponse<{ wallet: string }>;
type SessionStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export class WalletSessionRequests {
  private version = 0;
  private blocked = false;
  private pendingMutation: Promise<void> = Promise.resolve();

  constructor(
    private readonly getStorage: () => SessionStorage = () =>
      window.sessionStorage,
  ) {}

  get revision(): number {
    return this.version;
  }

  canRefresh(): boolean {
    if (this.blocked) return false;
    try {
      return this.getStorage().getItem(REAUTHENTICATION_KEY) !== "1";
    } catch {
      return true;
    }
  }

  invalidate(revoke: () => Promise<boolean>): Promise<boolean> {
    this.version += 1;
    this.setBlocked(true);
    return this.enqueue(revoke);
  }

  signIn(
    revision: number,
    createSession: () => Promise<SessionResponse>,
  ): Promise<SessionResponse | null> {
    return this.enqueue(async () => {
      if (revision !== this.version) return null;
      const response = await createSession();
      if (revision !== this.version) return null;
      if (response.ok) this.setBlocked(false);
      return response;
    });
  }

  private setBlocked(blocked: boolean): void {
    this.blocked = blocked;
    try {
      const storage = this.getStorage();
      if (blocked) storage.setItem(REAUTHENTICATION_KEY, "1");
      else storage.removeItem(REAUTHENTICATION_KEY);
    } catch {
      // The in-memory flag still applies when storage is unavailable.
    }
  }

  private enqueue<T>(request: () => Promise<T>): Promise<T> {
    const result = this.pendingMutation.then(request);
    this.pendingMutation = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
