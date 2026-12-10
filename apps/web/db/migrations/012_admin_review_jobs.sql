CREATE TABLE public.admin_review_jobs (
  commitment_address TEXT PRIMARY KEY,
  cohort_address TEXT NOT NULL,
  cohort_id UUID NOT NULL,
  decision_id UUID NOT NULL UNIQUE,
  learner_wallet TEXT NOT NULL,
  actor_wallet TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('PASS', 'PROVISIONAL_FAIL')),
  reviewed_submission_id UUID REFERENCES public.submissions(id),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'CONFIRMED', 'FAILED')),
  signed_verifier_wallet TEXT,
  signed_transaction BYTEA,
  signed_signature TEXT,
  last_valid_block_height BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((action = 'PASS') = (reviewed_submission_id IS NOT NULL)),
  CHECK (status <> 'CONFIRMED' OR signed_signature IS NOT NULL),
  CHECK (
    (signed_transaction IS NULL AND signed_signature IS NULL AND signed_verifier_wallet IS NULL AND last_valid_block_height IS NULL)
    OR
    (signed_transaction IS NOT NULL AND signed_signature IS NOT NULL AND signed_verifier_wallet IS NOT NULL AND last_valid_block_height IS NOT NULL)
  )
);

CREATE INDEX admin_review_jobs_cohort_pending
  ON public.admin_review_jobs (cohort_address, updated_at)
  WHERE status = 'QUEUED';

ALTER TABLE public.admin_review_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.admin_review_jobs FROM PUBLIC;

DO $$
DECLARE
  client_role NAME;
BEGIN
  FOR client_role IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.admin_review_jobs FROM %I', client_role);
  END LOOP;
END $$;
