-- Lock-In Protocol console sign-in:
-- 1. partner_auth_challenges: single-use Ed25519 challenges bound to an issuer, console key, and origin.
-- 2. partner_sessions: hashed console sessions scoped to one issuer.
-- 3. partner_sign_ins: audit trail of successful console sign-ins.

CREATE TABLE IF NOT EXISTS public.partner_auth_challenges (
  id UUID PRIMARY KEY,
  issuer_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  origin TEXT NOT NULL,
  message TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_auth_challenges_expires
  ON public.partner_auth_challenges (expires_at);

CREATE TABLE IF NOT EXISTS public.partner_sessions (
  id UUID PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  issuer_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_sessions_issuer
  ON public.partner_sessions (issuer_id, expires_at);

CREATE TABLE IF NOT EXISTS public.partner_sign_ins (
  id UUID PRIMARY KEY,
  issuer_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  signed_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_sign_ins_issuer
  ON public.partner_sign_ins (issuer_id, signed_in_at DESC);

CREATE INDEX IF NOT EXISTS idx_b2b_attestations_issuer_created_decision
  ON public.b2b_attestations (issuer_id, created_at DESC, decision_id DESC);
