-- Lock-In Protocol B2B organization registry and console onboarding:
-- 1. b2b_issuers holds partner organizations, approval lifecycle (PENDING_APPROVAL -> ACTIVE | REJECTED | REVOKED),
--    signing public key, per-issuer API key hash/prefix, and allowed Devnet commitment policies.
-- 2. Shared between Protocol Console (Sign Up + Setup) and Internal Admin (Approve / Reject / Revoke).

CREATE TABLE IF NOT EXISTS public.b2b_issuers (
  issuer_id TEXT PRIMARY KEY,
  organization_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  website_url TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (status IN ('PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'REVOKED')),
  signing_public_key TEXT,
  api_key_hash TEXT,
  api_key_prefix TEXT,
  allowed_clusters TEXT[] NOT NULL DEFAULT ARRAY['devnet']::TEXT[],
  allowed_cohort_addresses TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  allowed_course_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  allowed_policy_versions TEXT[] NOT NULL DEFAULT ARRAY['v2']::TEXT[],
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_b2b_issuers_status_created
  ON public.b2b_issuers (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_b2b_issuers_api_key_hash
  ON public.b2b_issuers (api_key_hash)
  WHERE api_key_hash IS NOT NULL;
