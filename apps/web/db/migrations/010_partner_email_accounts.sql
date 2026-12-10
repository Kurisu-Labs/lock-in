-- Lock-In Protocol console email + password accounts:
-- 1. partner_users maps a partner team member's normalized email + scrypt password hash to an issuer_id.
-- 2. partner_sessions and partner_sign_ins accept either user_id/email or legacy console public_key.

CREATE TABLE IF NOT EXISTS public.partner_users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  issuer_id TEXT NOT NULL,
  display_name TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_users_issuer
  ON public.partner_users (issuer_id);

ALTER TABLE public.partner_sessions
  ALTER COLUMN public_key DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.partner_users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS email TEXT;

ALTER TABLE public.partner_sign_ins
  ALTER COLUMN public_key DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.partner_users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS email TEXT;
