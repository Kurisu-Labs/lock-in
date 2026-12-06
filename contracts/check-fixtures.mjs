import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse } from "yaml";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const api = parse(read("lock-in-phase-a.openapi.yaml"));
const http = JSON.parse(read("fixtures/http.json"));
const { policy, cases } = JSON.parse(read("fixtures/settlement.json"));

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
  const entry = Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase());
  if (entry) {
    validate(definition.schema, entry[1], `${label} header ${name}`);
  } else {
    assert(!definition.required, `${label} missing required header ${name}`);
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

console.log(`Validated ${Object.keys(http).length} HTTP fixtures and ${cases.length} settlement cases.`);
