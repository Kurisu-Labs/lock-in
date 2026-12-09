-- Lock-In Phase B Sprint 4 (B4-02): internal B2B signed-attestation audit ledger
-- and active PROVISIONAL_FAIL deduplication matching RECORD_PASS guarantees.

CREATE TABLE IF NOT EXISTS public.b2b_attestations (
  issuer_id TEXT NOT NULL,
  decision_id UUID NOT NULL,
  payload_hash TEXT NOT NULL,
  commitment_address TEXT NOT NULL,
  cohort_address TEXT NOT NULL,
  cohort_id UUID NOT NULL,
  course_id UUID NOT NULL,
  policy_version TEXT NOT NULL CHECK (policy_version IN ('v1', 'v2')),
  rubric_version TEXT NOT NULL,
  learner_wallet TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('PASS', 'PROVISIONAL_FAIL')),
  reason TEXT NOT NULL,
  evaluated_at TIMESTAMPTZ NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  signature_base64 TEXT NOT NULL,
  review_decision_id UUID NOT NULL REFERENCES public.review_decisions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (issuer_id, decision_id)
);

CREATE INDEX IF NOT EXISTS idx_b2b_attestations_commitment
  ON public.b2b_attestations (commitment_address, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_decisions_record_provisional_fail_commitment
  ON public.review_decisions (commitment_address)
  WHERE action = 'RECORD_PROVISIONAL_FAIL' AND tx_status IN ('PENDING', 'CONFIRMED');
