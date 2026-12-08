-- Lock-In v1.2 Batch 2 (#4): allow RECORD_PASS tracking in settlement_jobs and prevent duplicate RECORD_PASS decisions

ALTER TABLE public.settlement_jobs
  DROP CONSTRAINT IF EXISTS settlement_jobs_job_type_check;

ALTER TABLE public.settlement_jobs
  ADD CONSTRAINT settlement_jobs_job_type_check
  CHECK (job_type IN ('RECORD_PASS', 'FINALIZE_UNAPPEALED', 'CANCEL_TIMED_OUT', 'SETTLE'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_decisions_record_pass_commitment
  ON public.review_decisions (commitment_address)
  WHERE action = 'RECORD_PASS';
