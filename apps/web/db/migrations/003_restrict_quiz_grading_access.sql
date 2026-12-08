-- These tables are used by the backend database connection, not the Data API.
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestone_progress ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.submissions, public.milestone_progress FROM PUBLIC;

DO $$
DECLARE
  client_role NAME;
BEGIN
  FOR client_role IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE public.submissions, public.milestone_progress FROM %I',
      client_role
    );
  END LOOP;
END $$;
