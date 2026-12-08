-- Lock-In v1.2 Batch 2 (#3): server-side graded quiz scoring and per-milestone progress

ALTER TABLE submissions
  ADD COLUMN IF NOT EXISTS quiz_score SMALLINT CHECK (quiz_score >= 0),
  ADD COLUMN IF NOT EXISTS quiz_total SMALLINT CHECK (quiz_total > 0),
  ADD COLUMN IF NOT EXISTS quiz_passing_score SMALLINT CHECK (quiz_passing_score > 0),
  ADD COLUMN IF NOT EXISTS quiz_passed BOOLEAN,
  ADD COLUMN IF NOT EXISTS quiz_graded_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_submissions_quiz_score_bounds'
  ) THEN
    ALTER TABLE submissions
      ADD CONSTRAINT chk_submissions_quiz_score_bounds
      CHECK (
        quiz_score IS NULL
        OR (
          quiz_total IS NOT NULL
          AND quiz_passing_score IS NOT NULL
          AND quiz_passed IS NOT NULL
          AND quiz_score <= quiz_total
          AND quiz_passing_score <= quiz_total
        )
      );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS milestone_progress (
  id UUID PRIMARY KEY,
  commitment_address TEXT NOT NULL,
  cohort_id UUID NOT NULL,
  wallet TEXT NOT NULL,
  course_id UUID NOT NULL,
  milestone_key TEXT NOT NULL,
  milestone_kind TEXT NOT NULL CHECK (milestone_kind IN ('QUIZ', 'ARTIFACT')),
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'PENDING_REVIEW', 'PASSED', 'FAILED')),
  score SMALLINT CHECK (score >= 0),
  max_score SMALLINT CHECK (max_score > 0),
  passing_score SMALLINT CHECK (passing_score > 0),
  latest_submission_id UUID REFERENCES submissions(id) ON DELETE SET NULL,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (commitment_address, milestone_key),
  CHECK (score IS NULL OR (max_score IS NOT NULL AND score <= max_score)),
  CHECK (passing_score IS NULL OR (max_score IS NOT NULL AND passing_score <= max_score))
);

CREATE INDEX IF NOT EXISTS idx_milestone_progress_cohort_status
  ON milestone_progress (cohort_id, status, milestone_kind);

CREATE INDEX IF NOT EXISTS idx_milestone_progress_wallet
  ON milestone_progress (wallet, commitment_address);
