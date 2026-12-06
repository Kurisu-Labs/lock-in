-- Lock-In Phase A initial PostgreSQL schema (compatible with Supabase & local Postgres)

CREATE TABLE IF NOT EXISTS auth_challenges (
  id UUID PRIMARY KEY,
  wallet TEXT NOT NULL,
  origin TEXT NOT NULL,
  cluster TEXT NOT NULL,
  message TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_challenges_wallet_created
  ON auth_challenges (wallet, created_at DESC);

CREATE TABLE IF NOT EXISTS wallet_sessions (
  id UUID PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  wallet TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_sessions_wallet
  ON wallet_sessions (wallet);

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS invitations (
  id UUID PRIMARY KEY,
  cohort_id UUID NOT NULL,
  wallet TEXT NOT NULL,
  contact_handle TEXT,
  permit_tx_signature TEXT,
  notes TEXT,
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cohort_id, wallet)
);

CREATE TABLE IF NOT EXISTS submissions (
  id UUID PRIMARY KEY,
  commitment_address TEXT NOT NULL,
  cohort_id UUID NOT NULL,
  wallet TEXT NOT NULL,
  attempt SMALLINT NOT NULL CHECK (attempt IN (1, 2)),
  idempotency_key UUID NOT NULL,
  request_hash TEXT NOT NULL,
  answers_json JSONB NOT NULL,
  artifact_url TEXT,
  rubric_version TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  retake_unlocked_at TIMESTAMPTZ,
  UNIQUE (commitment_address, attempt),
  UNIQUE (commitment_address, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_submissions_wallet_commitment
  ON submissions (wallet, commitment_address, attempt);

CREATE TABLE IF NOT EXISTS review_decisions (
  id UUID PRIMARY KEY,
  commitment_address TEXT NOT NULL,
  cohort_id UUID NOT NULL,
  wallet TEXT NOT NULL,
  submission_id UUID REFERENCES submissions(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (
    action IN (
      'MARK_RETAKE',
      'RECORD_PASS',
      'RECORD_PROVISIONAL_FAIL',
      'RESOLVE_APPEAL',
      'CANCEL_INCIDENT'
    )
  ),
  outcome TEXT CHECK (outcome IN ('PASS', 'FAIL', 'CANCELLED')),
  reason TEXT NOT NULL,
  reviewer_wallet TEXT NOT NULL,
  rubric_version TEXT NOT NULL,
  tx_signature TEXT,
  tx_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (tx_status IN ('PENDING', 'CONFIRMED', 'FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_review_decisions_commitment_created
  ON review_decisions (commitment_address, created_at DESC);

CREATE TABLE IF NOT EXISTS commitment_snapshots (
  commitment_address TEXT PRIMARY KEY,
  cohort_id UUID NOT NULL,
  wallet TEXT NOT NULL,
  state TEXT NOT NULL,
  outcome TEXT,
  principal BIGINT NOT NULL,
  refund BIGINT,
  slash BIGINT,
  locked_at TIMESTAMPTZ NOT NULL,
  cutoff_at TIMESTAMPTZ NOT NULL,
  withdrawn_at TIMESTAMPTZ,
  review_due_at TIMESTAMPTZ NOT NULL,
  appeal_closes_at TIMESTAMPTZ,
  appeal_review_due_at TIMESTAMPTZ,
  finalized_at TIMESTAMPTZ,
  settled_at TIMESTAMPTZ,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settlement_jobs (
  id UUID PRIMARY KEY,
  commitment_address TEXT NOT NULL,
  job_type TEXT NOT NULL CHECK (job_type IN ('FINALIZE_UNAPPEALED', 'CANCEL_TIMED_OUT', 'SETTLE')),
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  tx_signature TEXT,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (commitment_address, job_type)
);

CREATE TABLE IF NOT EXISTS reminder_logs (
  id UUID PRIMARY KEY,
  commitment_address TEXT NOT NULL,
  wallet TEXT NOT NULL,
  reminder_type TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  payload_json JSONB,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (commitment_address, reminder_type)
);
