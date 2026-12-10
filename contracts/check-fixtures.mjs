import assert from "node:assert/strict";
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse } from "yaml";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const api = parse(read("lock-in-phase-a.openapi.yaml"));
const http = JSON.parse(read("fixtures/http.json"));
const { policy, cases } = JSON.parse(read("fixtures/settlement.json"));
const b2bFixtures = JSON.parse(read("fixtures/b2b-attestations.json"));

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map(Array.from(BASE58_ALPHABET).map((ch, idx) => [ch, idx]));
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

function decodeBase58(input) {
  const bytes = [0];
  for (const ch of input) {
    const digit = BASE58_MAP.get(ch);
    assert(digit !== undefined, `Invalid base58 character in ${input}`);
    let carry = digit;
    for (let i = 0; i < bytes.length; i += 1) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const ch of input) {
    if (ch === "1") bytes.push(0);
    else break;
  }
  return Uint8Array.from(bytes.reverse());
}

function serializeB2bCanonical(attestation) {
  return [
    attestation.domain,
    `version:${attestation.version}`,
    `cluster:${attestation.cluster}`,
    `issuerId:${attestation.issuerId}`,
    `decisionId:${attestation.decisionId}`,
    `commitmentAddress:${attestation.commitmentAddress}`,
    `learnerWallet:${attestation.learnerWallet}`,
    `cohortAddress:${attestation.cohortAddress}`,
    `cohortId:${attestation.cohortId}`,
    `courseId:${attestation.courseId}`,
    `policyVersion:${attestation.policyVersion}`,
    `rubricVersion:${attestation.rubricVersion}`,
    `outcome:${attestation.outcome}`,
    `reason:${attestation.reason}`,
    `evaluatedAt:${attestation.evaluatedAt}`,
    `issuedAt:${attestation.issuedAt}`,
    `expiresAt:${attestation.expiresAt}`,
  ].join("\n");
}

function verifyEd25519Base58(publicKeyBase58, messageUtf8, signatureBase64) {
  const rawPub = decodeBase58(publicKeyBase58);
  assert.equal(rawPub.length, 32, `Public key must decode to 32 bytes: ${publicKeyBase58}`);
  const spki = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(rawPub)]);
  const keyObj = createPublicKey({ key: spki, format: "der", type: "spki" });
  return verify(null, Buffer.from(messageUtf8, "utf8"), keyObj, Buffer.from(signatureBase64, "base64"));
}

function resolveRef(ref) {
  assert(ref.startsWith("#/"), `Only local OpenAPI references are allowed: ${ref}`);
  return ref.slice(2).split("/").reduce((value, segment) => {
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    assert(value && Object.hasOwn(value, key), `Unresolved OpenAPI reference: ${ref}`);
    return value[key];
  }, api);
}

function checkRefs(value) {
  if (!value || typeof value !== "object") return;
  if (Object.hasOwn(value, "$ref")) resolveRef(value.$ref);
  for (const child of Object.values(value)) checkRefs(child);
}

checkRefs(api);

const schemaRoot = "urn:lock-in:phase-a";
const ajv = new Ajv2020({ allErrors: true, strictTypes: false });
addFormats(ajv);

// Register the OpenAPI components under a JSON Schema root for Ajv.
function schemaRefs(value) {
  if (Array.isArray(value)) return value.map(schemaRefs);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [
    key,
    key === "$ref" ? child.replace("#/components/schemas/", `${schemaRoot}#/$defs/`) : schemaRefs(child),
  ]));
}

ajv.addSchema({ $id: schemaRoot, $defs: schemaRefs(api.components.schemas) });

function validate(schema, value, label) {
  assert(schema, `No OpenAPI schema for ${label}`);
  const check = ajv.compile(schemaRefs(schema));
  assert(check(value), `${label}: ${ajv.errorsText(check.errors)}`);
}

function validateHeader(name, definition, headers, label) {
  const spec = definition.$ref ? resolveRef(definition.$ref) : definition;
  const entry = Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase());
  if (entry) {
    validate(spec.schema, entry[1], `${label} header ${name}`);
  } else {
    assert(!spec.required, `${label} missing required header ${name}`);
  }
}

const operations = Object.values(api.paths).flatMap(Object.values).filter((entry) => entry.operationId);
const seen = new Set();
for (const [name, { operationId, request, response }] of Object.entries(http)) {
  const operation = operations.find((entry) => entry.operationId === operationId);
  assert(operation, `${name}: unknown operation ${operationId}`);
  seen.add(operationId);

  if (request || (response.status < 400 && operation.requestBody?.required)) {
    validate(operation.requestBody?.content["application/json"].schema, request?.body, `${name} request`);
    for (const parameter of operation.parameters ?? []) {
      if (parameter.in === "header") validateHeader(parameter.name, parameter, request?.headers, `${name} request`);
    }
  }

  const declared = operation.responses[response.status];
  assert(declared, `${name}: status ${response.status} is undeclared for ${operationId}`);
  const definition = declared.$ref ? resolveRef(declared.$ref) : declared;
  if (definition.content?.["application/json"]) {
    validate(definition.content["application/json"].schema, response.body, `${name} response`);
  } else {
    assert.equal(response.body, undefined, `${name} response should not have a body`);
  }
  for (const [header, spec] of Object.entries(definition.headers ?? {})) {
    validateHeader(header, spec, response.headers, `${name} response`);
  }
}
for (const { operationId } of operations) {
  assert(seen.has(operationId), `Missing HTTP fixture for ${operationId}`);
}

const { cohort } = http.course.response.body;
const unlockedPath = http.learningPathUnlocked.response.body;
const lockedPath = http.learningPathLocked.response.body;
const lab = http.courseLabAvailable.response.body;
assert.equal(unlockedPath.steps[0].courseId, http.course.response.body.courseId);
assert.equal(unlockedPath.steps[1].courseId, lab.courseId);
assert.equal(unlockedPath.steps[1].slug, lab.slug);
assert.deepEqual(
  lockedPath.steps.map(({ courseId, slug, title }) => ({ courseId, slug, title })),
  unlockedPath.steps.map(({ courseId, slug, title }) => ({ courseId, slug, title })),
);
assert.deepEqual(lockedPath.steps.map(({ status }) => status), ["AVAILABLE", "LOCKED"]);
assert.deepEqual(unlockedPath.steps.map(({ status }) => status), ["PASSED", "AVAILABLE"]);

const issuedCred = http.proofCredentialIssued.response.body.credential;
assert.equal(http.proofCredentialIssued.response.body.commitmentAddress, issuedCred.commitmentAddress);
assert.equal(http.issueCredentialCreated.response.body.alreadyIssued, false);
assert.equal(http.issueCredentialReplay.response.body.alreadyIssued, true);
assert.deepEqual(http.issueCredentialCreated.response.body.credential, issuedCred);
assert.deepEqual(http.issueCredentialReplay.response.body.credential, issuedCred);
assert.equal(issuedCred.level, "PASS");
assert.equal(issuedCred.nonTransferableVerified, true);

const lockedChallenge = http.challengeEligibilityLocked.response.body;
const unlockedChallenge = http.challengeEligibilityUnlocked.response.body;
const challengeContent = http.challengeContentAvailable.response.body;
assert.equal(lockedChallenge.eligible, false);
assert.equal(lockedChallenge.qualifiedCount, 1);
assert.equal(lockedChallenge.remainingRequired, 1);
assert.equal(unlockedChallenge.eligible, true);
assert.equal(unlockedChallenge.qualifiedCount, 2);
assert.equal(unlockedChallenge.remainingRequired, 0);
assert.equal(unlockedChallenge.challengeId, challengeContent.challengeId);
assert.equal(unlockedChallenge.slug, challengeContent.slug);

assert.equal(cohort.openingPreview.principal, policy.principal);
assert.equal(cohort.decimals, policy.decimals);
assert.equal(cohort.slashBps, policy.slashBps);
assert.equal(cohort.reviewSeconds, policy.reviewSeconds);
assert.equal(cohort.appealSeconds, policy.appealSeconds);
assert.equal(cohort.appealReviewSeconds, policy.appealReviewSeconds);
const principal = BigInt(policy.principal);
const failSlash = principal * BigInt(policy.slashBps) / 10000n;
assert.deepEqual(cohort.openingPreview, {
  principal: policy.principal,
  passRefund: policy.principal,
  failRefund: (principal - failSlash).toString(),
  failSlash: failSlash.toString(),
});
for (const { httpFixture, outcome, refund, slash } of cases) {
  const commitment = http[httpFixture].response.body.commitment;
  const expectedSlash = outcome === "FAIL" ? failSlash : 0n;
  assert.equal(BigInt(slash), expectedSlash, httpFixture);
  assert.equal(BigInt(refund) + BigInt(slash), principal, httpFixture);
  assert.equal(commitment.outcome, outcome, httpFixture);
  assert.deepEqual(commitment.funds, { principal: policy.principal, refund, slash }, httpFixture);
}
assert.deepEqual(http.submissionReplay.request, http.submissionAccepted.request);
assert.deepEqual(http.submissionReplay.response.body, http.submissionAccepted.response.body);
assert.deepEqual(
  http.submissionConflict.request.headers,
  http.submissionAccepted.request.headers,
);
assert.notDeepEqual(http.submissionConflict.request.body, http.submissionAccepted.request.body);

// Validate v2 bonus pool fixture math (2 passing learners x 20, 1 failed x 10 slash, 0% fee, 20% cap -> 4 each).
const cohortV2 = http.courseV2.response.body.cohort;
assert.equal(cohortV2.policyVersion, "v2");
assert(cohortV2.bonusPool, "courseV2 must include bonusPool summary");
const slashRecorded = BigInt(cohortV2.bonusPool.slashRecorded);
const expectedFee = (slashRecorded * BigInt(cohortV2.bonusPool.protocolFeeBps)) / 10000n;
const expectedBudget = slashRecorded - expectedFee;
assert.equal(BigInt(cohortV2.bonusPool.feeAmount), expectedFee);
assert.equal(BigInt(cohortV2.bonusPool.bonusBudget), expectedBudget);
const v2Principal = BigInt(cohortV2.openingPreview.principal);
const rawShare = (expectedBudget * v2Principal) / BigInt(cohortV2.bonusPool.passingStakeTotal);
const capAmount = (v2Principal * BigInt(cohortV2.bonusPool.bonusCapBps)) / 10000n;
const expectedBonus = rawShare < capAmount ? rawShare : capAmount;
assert.equal(expectedBonus, 4000000n);
assert.equal(
  BigInt(http.settledPassBonusClaimable.response.body.commitment.bonus.claimableAmount),
  expectedBonus,
);
assert.equal(
  BigInt(http.settledPassBonusClaimed.response.body.commitment.bonus.claimedAmount),
  expectedBonus,
);
assert.equal(
  http.settledPassBonusPending.response.body.commitment.bonus.claimableAmount,
  null,
);

// Validate B4-01 signed-attestation fixtures, canonical bytes, hashes, and Ed25519 signatures.
const b2bIssuersById = new Map(b2bFixtures.issuers.map((issuer) => [issuer.issuerId, issuer]));
for (const [caseName, entry] of Object.entries(b2bFixtures.cases)) {
  const httpEntry = http[entry.httpFixture];
  assert(httpEntry, `Missing HTTP fixture ${entry.httpFixture} for B2B case ${caseName}`);
  assert.deepEqual(httpEntry.request.body, entry.request, `${caseName}: HTTP request mismatch`);
  assert.equal(httpEntry.response.status, entry.expectedHttpStatus, `${caseName}: HTTP status mismatch`);
  if (entry.expectedCode !== null) {
    assert.equal(httpEntry.response.body.code, entry.expectedCode, `${caseName}: error code mismatch`);
  }
  const canonicalMessage = serializeB2bCanonical(entry.request.attestation);
  const actualHash = createHash("sha256").update(canonicalMessage, "utf8").digest("hex");
  assert.equal(actualHash, entry.canonicalHash, `${caseName}: canonicalHash mismatch`);
  if (entry.signatureMustVerify !== null) {
    const issuer = b2bIssuersById.get(entry.request.attestation.issuerId);
    assert(issuer, `${caseName}: registered fixture issuer missing`);
    const ok = verifyEd25519Base58(issuer.publicKey, canonicalMessage, entry.request.signature);
    assert.equal(ok, entry.signatureMustVerify, `${caseName}: Ed25519 verification expectation mismatch`);
  }
}
assert.equal(http.b2bAttestationAccepted.response.body.replayed, false);
assert.equal(http.b2bAttestationReplayed.response.body.replayed, true);
assert.equal(
  http.b2bAttestationAccepted.response.body.reviewDecisionId,
  http.b2bAttestationReplayed.response.body.reviewDecisionId,
);
assert.equal(
  http.b2bAttestationAccepted.response.body.canonicalHash,
  b2bFixtures.cases.valid.canonicalHash,
);
assert.equal(http.b2bAttestationStatusPending.response.body.txStatus, "PENDING");
assert.equal(http.b2bAttestationStatusPending.response.body.confirmedAt, null);
assert.equal(http.b2bAttestationStatusPending.response.body.errorCode, null);
assert.equal(http.b2bAttestationStatusConfirmed.response.body.txStatus, "CONFIRMED");
assert(http.b2bAttestationStatusConfirmed.response.body.confirmedAt);
assert.equal(http.b2bAttestationStatusFailed.response.body.txStatus, "FAILED");
assert.equal(http.b2bAttestationStatusFailed.response.body.confirmedAt, null);
assert.equal(http.b2bAttestationStatusFailed.response.body.errorCode, "REVIEW_WINDOW_EXPIRED");
assert(!http.b2bAttestationStatusConfirmed.response.body.reason.startsWith("[b2b:"));

console.log(
  `Validated ${Object.keys(http).length} HTTP fixtures, ${cases.length} settlement cases, and ${Object.keys(b2bFixtures.cases).length} B2B attestation cases.`,
);
