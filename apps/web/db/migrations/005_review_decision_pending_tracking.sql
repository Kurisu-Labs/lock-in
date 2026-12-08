-- Lock-In v1.2 Batch 2 (#4 follow-up): track review_decisions.updated_at for stale PENDING
-- crash recovery and ensure the RECORD_PASS unique index only constrains active (PENDING/CONFIRMED)
-- rows so historical FAILED audit rows are always preserved (including DBs that already applied 004).

ALTER TABLE public.review_decisions
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE public.review_decisions
SET updated_at = created_at
WHERE updated_at IS NULL;

DROP INDEX IF EXISTS public.uq_review_decisions_record_pass_commitment;

CREATE UNIQUE INDEX uq_review_decisions_record_pass_commitment
  ON public.review_decisions (commitment_address)
  WHERE action = 'RECORD_PASS' AND tx_status IN ('PENDING', 'CONFIRMED');
