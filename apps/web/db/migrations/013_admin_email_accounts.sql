CREATE TABLE public.admin_users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
  password_hash TEXT NOT NULL,
  roles TEXT[] NOT NULL CHECK (
    cardinality(roles) BETWEEN 1 AND 2 AND roles <@ ARRAY['learn', 'protocol']::text[]
  ),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  credential_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.admin_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.admin_users(id),
  credential_version INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.admin_review_jobs
  ALTER COLUMN actor_wallet DROP NOT NULL,
  ADD COLUMN admin_user_id UUID REFERENCES public.admin_users(id),
  ADD CONSTRAINT admin_review_jobs_actor CHECK (actor_wallet IS NOT NULL OR admin_user_id IS NOT NULL);

ALTER TABLE public.review_decisions
  ALTER COLUMN reviewer_wallet DROP NOT NULL,
  ADD COLUMN admin_user_id UUID REFERENCES public.admin_users(id),
  ADD CONSTRAINT review_decisions_actor CHECK (reviewer_wallet IS NOT NULL OR admin_user_id IS NOT NULL);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_users, public.admin_sessions FROM PUBLIC;

DO $$
DECLARE
  client_role NAME;
BEGIN
  FOR client_role IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.admin_users, public.admin_sessions FROM %I', client_role);
  END LOOP;
END $$;
