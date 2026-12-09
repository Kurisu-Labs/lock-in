import assert from "node:assert/strict";
import test from "node:test";
import type { ApiResponse } from "../lib/client/api";
import { WalletSessionRequests } from "../lib/client/wallet-session-requests";

type Session = ApiResponse<{ wallet: string }>;

function sessionStorageForTest() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

function success(wallet: string): Session {
  return { ok: true, status: 200, data: { wallet } };
}

test("wallet change blocks private refresh immediately and after a failed revoke or reload", async () => {
  const storage = sessionStorageForTest();
  const requests = new WalletSessionRequests(() => storage);
  const oldRevision = requests.revision;
  const revoke = Promise.withResolvers<boolean>();
  const revoked = requests.invalidate(() => revoke.promise);

  assert.equal(requests.canRefresh(), false);
  assert.notEqual(requests.revision, oldRevision);
  revoke.resolve(false);
  assert.equal(await revoked, false);
  assert.equal(new WalletSessionRequests(() => storage).canRefresh(), false);
});

test("wallet change discards a delayed login and orders revoke before the next login", async () => {
  const storage = sessionStorageForTest();
  const requests = new WalletSessionRequests(() => storage);
  const started = Promise.withResolvers<void>();
  const oldLogin = Promise.withResolvers<Session>();
  const revoke = Promise.withResolvers<boolean>();
  const revoking = Promise.withResolvers<void>();
  const order: string[] = [];

  const previous = requests.signIn(requests.revision, () => {
    order.push("old sign-in");
    started.resolve();
    return oldLogin.promise;
  });
  await started.promise;
  const revoked = requests.invalidate(() => {
    order.push("revoke");
    revoking.resolve();
    return revoke.promise;
  });
  const next = requests.signIn(requests.revision, async () => {
    order.push("new sign-in");
    return success("new wallet");
  });

  oldLogin.resolve(success("old wallet"));
  assert.equal(await previous, null);
  await revoking.promise;
  assert.deepEqual(order, ["old sign-in", "revoke"]);
  assert.equal(requests.canRefresh(), false);
  revoke.resolve(true);
  await revoked;
  assert.deepEqual(await next, success("new wallet"));
  assert.deepEqual(order, ["old sign-in", "revoke", "new sign-in"]);
  assert.equal(requests.canRefresh(), true);
  assert.equal(new WalletSessionRequests(() => storage).canRefresh(), true);
});

test("an obsolete sign-in challenge is discarded before creating a session", async () => {
  const requests = new WalletSessionRequests(() => sessionStorageForTest());
  const oldRevision = requests.revision;
  await requests.invalidate(async () => true);
  const result = await requests.signIn(oldRevision, async () => {
    assert.fail("An obsolete challenge must not create a session.");
  });
  assert.equal(result, null);
  assert.equal(requests.canRefresh(), false);
});
