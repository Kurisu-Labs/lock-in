-- Lock-In v1.2 Batch 2 (#4): allow RECORD_PASS tracking in settlement_jobs and prevent
-- concurrent/duplicate active RECORD_PASS decisions while preserving historical FAILED audit rows.

ALTER TABLE public.settlement_jobs
  DROP CONSTRAINT IF EXISTS settlement_jobs_job_type_check;

ALTER TABLE public.settlement_jobs
  ADD CONSTRAINT settlement_jobs_job_type_check
  CHECK (job_type IN ('RECORD_PASS', 'FINALIZE_UNAPPEALED', 'CANCEL_TIMED_OUT', 'SETTLE'));

-- Preserve every historical row for audit while resolving any legacy duplicate PENDING rows
-- (or PENDING rows superseded by a CONFIRMED RECORD_PASS) before creating the partial unique index.
WITH ranked_active_passes AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY commitment_address
      ORDER BY
        CASE tx_status WHEN 'CONFIRMED' THEN 0 ELSE 1 END,
        (tx_signature IS NOT NULL) DESC,
        created_at DESC,
        id DESC
    ) AS rn
  FROM public.review_decisions
  WHERE action = 'RECORD_PASS'
    AND tx_status IN ('PENDING', 'CONFIRMED')
)
UPDATE public.review_decisions AS rd
SET tx_status = 'FAILED'
FROM ranked_active_passes AS r
WHERE rd.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_decisions_record_pass_commitment
  ON public.review_decisions (commitment_address)
  WHERE action = 'RECORD_PASS' AND tx_status IN ('PENDING', 'CONFIRMED');
