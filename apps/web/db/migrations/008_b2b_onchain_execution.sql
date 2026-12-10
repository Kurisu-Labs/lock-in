-- Lock-In B2B on-chain execution:
-- 1. Allow B2B_DECISION job tracking in settlement_jobs.
-- 2. Track confirmed_at and partner-safe error_code / error_message on b2b_attestations.
-- 3. Index b2b_attestations by (issuer_id, created_at DESC) for partner console queries.

ALTER TABLE public.settlement_jobs
  DROP CONSTRAINT IF EXISTS settlement_jobs_job_type_check;

ALTER TABLE public.settlement_jobs
  ADD CONSTRAINT settlement_jobs_job_type_check
  CHECK (
    job_type IN (
      'RECORD_PASS',
      'FINALIZE_UNAPPEALED',
      'CANCEL_TIMED_OUT',
      'SETTLE',
      'B2B_DECISION'
    )
  );

ALTER TABLE public.b2b_attestations
  ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS error_code TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT;

ALTER TABLE public.b2b_attestations
  DROP CONSTRAINT IF EXISTS b2b_attestations_error_code_check;

ALTER TABLE public.b2b_attestations
  ADD CONSTRAINT b2b_attestations_error_code_check
  CHECK (
    error_code IS NULL OR error_code IN (
      'COMMITMENT_NOT_ACTIVE',
      'REVIEW_WINDOW_EXPIRED',
      'VERIFIER_MISMATCH',
      'CHAIN_REJECTED',
      'RETRY_EXHAUSTED'
    )
  );

CREATE INDEX IF NOT EXISTS idx_b2b_attestations_issuer_created
  ON public.b2b_attestations (issuer_id, created_at DESC);
