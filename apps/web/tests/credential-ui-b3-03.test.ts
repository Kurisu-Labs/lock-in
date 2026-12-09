import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import httpFixtures from "../../../contracts/fixtures/http.json";
import {
  type CompletionCredential,
  EXCLUDED_PRIVATE_CREDENTIAL_FIELDS,
  ON_CHAIN_CREDENTIAL_FIELDS,
  buildMockInitialCredentialState,
  buildMockIssuedCredential,
  mapIssueCredentialResponse,
  mapProofCredentialStatusResponse,
} from "../lib/credential";

const WEB_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

test("B3-03 credential UI mappers handle NOT_ISSUED, ISSUED, 201 mint, 200 replay, and error codes", () => {
  const issuedFixture = httpFixtures.proofCredentialIssued.response.body
    .credential as CompletionCredential;

  const notIssued = mapProofCredentialStatusResponse({
    ok: true,
    status: 200,
    data: {
      status: "NOT_ISSUED",
      commitmentAddress: issuedFixture.commitmentAddress,
    },
  });
  assert.equal(notIssued.kind, "not_issued");

  const issued = mapProofCredentialStatusResponse({
    ok: true,
    status: 200,
    data: {
      status: "ISSUED",
      commitmentAddress: issuedFixture.commitmentAddress,
      credential: issuedFixture,
    },
  });
  assert.equal(issued.kind, "issued");
  if (issued.kind === "issued") {
    assert.equal(issued.credential.mintAddress, issuedFixture.mintAddress);
    assert.equal(issued.credential.level, "PASS");
    assert.equal(issued.credential.nonTransferableVerified, true);
  }

  const unavailable = mapProofCredentialStatusResponse({
    ok: false,
    status: 503,
    error: { code: "TEMPORARILY_UNAVAILABLE", message: "Devnet RPC unavailable." },
  });
  assert.equal(unavailable.kind, "unavailable");

  const created = mapIssueCredentialResponse({
    ok: true,
    status: 201,
    data: { alreadyIssued: false, credential: issuedFixture },
  });
  assert.equal(created.ok, true);
  if (created.ok) {
    assert.equal(created.alreadyIssued, false);
    assert.match(created.notice, /minted and verified/i);
  }

  const replay = mapIssueCredentialResponse({
    ok: true,
    status: 200,
    data: { alreadyIssued: true, credential: issuedFixture },
  });
  assert.equal(replay.ok, true);
  if (replay.ok) {
    assert.equal(replay.alreadyIssued, true);
    assert.match(replay.notice, /No duplicate token/i);
  }

  const forbidden = mapIssueCredentialResponse({
    ok: false,
    status: 403,
    error: { code: "CREDENTIAL_FORBIDDEN", message: "Wrong wallet." },
  });
  assert.equal(forbidden.ok, false);
  if (!forbidden.ok) {
    assert.equal(forbidden.code, "CREDENTIAL_FORBIDDEN");
  }
});

test("B3-03 mock demo supports opt-in PASS, already-issued PASS, and excludes private data", () => {
  const baseProof = {
    commitmentAddress: "7G8H9J1K2L3M4N5P6Q7R8S9T1U2V3W4X5Y6Z7A8B9C1D",
    policyAddress: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
    courseId: "9e3e183e-c378-47c5-a189-24a546c2ebd1",
    courseTitle: "Solana Foundations",
    learnerWallet: "6F4N8mK2qR9sT1vW3xY5zA7bC9dE2fG4hJ6kL8mN1pQ2",
    finalizedAt: "2027-01-17T10:00:00Z",
  };

  // Primary PASS proof starts NOT_ISSUED so opt-in and cancel can be demoed.
  const initialOptIn = buildMockInitialCredentialState({
    proofId: baseProof.commitmentAddress,
    ...baseProof,
  });
  assert.equal(initialOptIn.kind, "not_issued");

  // Appeal PASS proof starts ISSUED so already-minted verification can be demoed immediately.
  const initialAlreadyIssued = buildMockInitialCredentialState({
    proofId: "mock-appeal-pass",
    ...baseProof,
  });
  assert.equal(initialAlreadyIssued.kind, "issued");

  // Opt-in mint returns a verified non-transferable baseline PASS credential with zero private fields.
  const minted = buildMockIssuedCredential(baseProof);
  assert.equal(minted.level, "PASS");
  assert.equal(minted.nonTransferableVerified, true);
  assert.equal(minted.recipientWallet, baseProof.learnerWallet);

  const serialized = JSON.stringify(minted);
  for (const forbidden of ["score", "quiz", "artifactUrl", "reviewer", "correctOptionId"]) {
    assert.equal(serialized.includes(forbidden), false);
  }

  assert.ok(ON_CHAIN_CREDENTIAL_FIELDS.length >= 4);
  assert.ok(EXCLUDED_PRIVATE_CREDENTIAL_FIELDS.length >= 3);
});

test("B3-03 boundary: credential UI files never import server-only modules", () => {
  const clientFiles = ["lib/credential.ts", "app/verify/[id]/credential-panel.tsx"];
  const forbiddenServerImport = /from\s+["'][^"']*(?:lib\/server|server\/)[^"']*["']/;

  for (const rel of clientFiles) {
    const content = readFileSync(join(WEB_ROOT, rel), "utf8");
    assert.equal(
      forbiddenServerImport.test(content),
      false,
      `${rel} must not import server-only modules`,
    );
  }
});
