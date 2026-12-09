-- Lock-In Phase B Sprint 3 (B3-02): Opt-in non-transferable completion credentials (Token-2022 SBT).
-- One credential per verified PASS commitment (PRIMARY KEY commitment_address) paired with a
-- deterministic mint_address and crash-safe PENDING lease tracking.

CREATE TABLE IF NOT EXISTS public.completion_credentials (
  commitment_address TEXT PRIMARY KEY,
  recipient_wallet TEXT NOT NULL,
  policy_address TEXT NOT NULL,
  course_id UUID NOT NULL,
  issuer_pubkey TEXT NOT NULL,
  mint_address TEXT NOT NULL UNIQUE,
  recipient_ata TEXT NOT NULL,
  credential_level TEXT NOT NULL DEFAULT 'PASS' CHECK (credential_level IN ('PASS')),
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'FAILED')),
  tx_signature TEXT NULL,
  error_message TEXT NULL,
  pending_lease_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_completion_credentials_recipient_status
  ON public.completion_credentials (recipient_wallet, status);

CREATE INDEX IF NOT EXISTS idx_completion_credentials_status_updated
  ON public.completion_credentials (status, updated_at);

-- Backend-only table: restrict direct Supabase Data API access.
ALTER TABLE public.completion_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.completion_credentials FROM PUBLIC;

DO $$
DECLARE
  client_role NAME;
BEGIN
  FOR client_role IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE public.completion_credentials FROM %I',
      client_role
    );
  END LOOP;
END $$;
