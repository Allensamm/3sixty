-- 3sixty SaaS schema. Idempotent: scripts/migrate-postgres.mjs runs it after postgres.sql.
-- Statements are split on semicolons, so none may contain one inside a literal.

CREATE TABLE IF NOT EXISTS hq_users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  pass_hash text NOT NULL,
  created bigint NOT NULL,
  trial_ends bigint NOT NULL,
  plan text NOT NULL DEFAULT 'trial',
  stripe_customer text,
  autopilot boolean NOT NULL DEFAULT false,
  autopilot_min integer NOT NULL DEFAULT 82,
  daily_cap integer NOT NULL DEFAULT 10,
  email_apply boolean NOT NULL DEFAULT false,
  digest boolean NOT NULL DEFAULT true,
  agent_run bigint NOT NULL DEFAULT 0,
  agent_cursor bigint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS hq_sessions (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  created bigint NOT NULL,
  expires bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS hq_sessions_user ON hq_sessions(user_id);

CREATE TABLE IF NOT EXISTS hq_login_attempts (
  key text PRIMARY KEY,
  failures integer NOT NULL,
  window_start bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS hq_profiles (
  user_id text PRIMARY KEY REFERENCES hq_users(id) ON DELETE CASCADE,
  cv_text text NOT NULL,
  cv_name text NOT NULL,
  cv_file bytea,
  cv_mime text,
  doc jsonb NOT NULL,
  ai boolean NOT NULL DEFAULT false,
  updated bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS hq_companies (
  id text PRIMARY KEY,
  name text NOT NULL,
  ats text NOT NULL,
  slug text NOT NULL,
  checked bigint NOT NULL DEFAULT 0,
  next bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  roles integer NOT NULL DEFAULT 0,
  note text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS hq_companies_next ON hq_companies(next);

CREATE TABLE IF NOT EXISTS hq_roles (
  id text PRIMARY KEY,
  company_id text NOT NULL,
  company text NOT NULL,
  title text NOT NULL,
  location text NOT NULL,
  remote boolean NOT NULL,
  department text NOT NULL,
  kind text NOT NULL,
  url text NOT NULL,
  apply_url text NOT NULL,
  detail text NOT NULL,
  contact_email text,
  salary text NOT NULL,
  posted bigint NOT NULL,
  seen bigint NOT NULL,
  updated bigint NOT NULL,
  open boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS hq_roles_seen ON hq_roles(seen DESC) WHERE open;
CREATE INDEX IF NOT EXISTS hq_roles_company ON hq_roles(company_id);

CREATE TABLE IF NOT EXISTS hq_discovery_runs (
  id text PRIMARY KEY,
  started bigint NOT NULL,
  finished bigint,
  boards integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  roles integer NOT NULL DEFAULT 0,
  added integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS hq_discovery_started ON hq_discovery_runs(started DESC);

CREATE TABLE IF NOT EXISTS hq_matches (
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  role_id text NOT NULL,
  score integer NOT NULL,
  reasons jsonb NOT NULL,
  created bigint NOT NULL,
  delivered bigint,
  status text NOT NULL DEFAULT 'new',
  PRIMARY KEY (user_id, role_id)
);
CREATE INDEX IF NOT EXISTS hq_matches_delivered ON hq_matches(user_id, delivered DESC NULLS LAST, score DESC);

CREATE TABLE IF NOT EXISTS hq_resumes (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  title text NOT NULL,
  role_id text,
  doc jsonb NOT NULL,
  cover_letter text NOT NULL DEFAULT '',
  ai boolean NOT NULL DEFAULT false,
  created bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS hq_resumes_user ON hq_resumes(user_id, created DESC);

CREATE TABLE IF NOT EXISTS hq_applications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  role_id text NOT NULL,
  title text NOT NULL,
  company text NOT NULL,
  url text NOT NULL,
  status text NOT NULL,
  method text NOT NULL,
  resume_id text,
  cover_letter text NOT NULL DEFAULT '',
  by_agent boolean NOT NULL DEFAULT false,
  created bigint NOT NULL,
  updated bigint NOT NULL,
  UNIQUE (user_id, role_id)
);
CREATE INDEX IF NOT EXISTS hq_applications_user ON hq_applications(user_id, updated DESC);

CREATE TABLE IF NOT EXISTS hq_activity (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link text NOT NULL DEFAULT '',
  created bigint NOT NULL,
  read boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS hq_activity_user ON hq_activity(user_id, created DESC);

CREATE TABLE IF NOT EXISTS hq_services (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  label text NOT NULL,
  keywords jsonb NOT NULL,
  created bigint NOT NULL,
  checked bigint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS hq_services_user ON hq_services(user_id);

CREATE TABLE IF NOT EXISTS hq_signals (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  service_id text NOT NULL,
  source text NOT NULL,
  author text NOT NULL,
  url text NOT NULL,
  text text NOT NULL,
  posted bigint NOT NULL,
  created bigint NOT NULL,
  status text NOT NULL DEFAULT 'new',
  UNIQUE (user_id, url)
);
CREATE INDEX IF NOT EXISTS hq_signals_user ON hq_signals(user_id, posted DESC)
;

-- Human expert CV reviews: the user submits, a reviewer delivers an ATS-optimized CV within 24 hours.
CREATE TABLE IF NOT EXISTS hq_reviews (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'submitted',
  target_role text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  cv_name text NOT NULL,
  cv_mime text NOT NULL,
  cv_file bytea NOT NULL,
  submitted bigint NOT NULL,
  due bigint NOT NULL,
  started bigint,
  delivered bigint,
  reviewer text,
  result_name text,
  result_mime text,
  result_file bytea,
  reviewer_note text NOT NULL DEFAULT ''
)
;
CREATE INDEX IF NOT EXISTS hq_reviews_user ON hq_reviews(user_id, submitted DESC)
;
CREATE INDEX IF NOT EXISTS hq_reviews_queue ON hq_reviews(status, due)
;

-- Paid plans (Payoneer). A plan is active while plan_until is in the future.
ALTER TABLE hq_users ADD COLUMN IF NOT EXISTS plan_tier text
;
ALTER TABLE hq_users ADD COLUMN IF NOT EXISTS plan_until bigint NOT NULL DEFAULT 0
;
ALTER TABLE hq_users ADD COLUMN IF NOT EXISTS plan_reminded bigint NOT NULL DEFAULT 0
;
CREATE TABLE IF NOT EXISTS hq_payments (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  tier text NOT NULL,
  amount integer NOT NULL,
  reference text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending',
  created bigint NOT NULL,
  decided bigint,
  decided_by text,
  note text NOT NULL DEFAULT ''
)
;
CREATE INDEX IF NOT EXISTS hq_payments_status ON hq_payments(status, created DESC)
;
CREATE INDEX IF NOT EXISTS hq_payments_user ON hq_payments(user_id, created DESC)
;

-- Supabase publishes the public schema through its REST API. RLS with no policies
-- closes that path. The app connects as the table owner, which bypasses RLS.
ALTER TABLE listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved ENABLE ROW LEVEL SECURITY;
ALTER TABLE scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE source_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE outreach_cv ENABLE ROW LEVEL SECURITY;
ALTER TABLE outreach_mail ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_discovery_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE hq_payments ENABLE ROW LEVEL SECURITY
;

-- Admin CRM: who signs in, and when they were last active.
ALTER TABLE hq_users ADD COLUMN IF NOT EXISTS last_seen bigint NOT NULL DEFAULT 0
;
ALTER TABLE hq_users ADD COLUMN IF NOT EXISTS last_login bigint NOT NULL DEFAULT 0
;
ALTER TABLE hq_users ADD COLUMN IF NOT EXISTS logins integer NOT NULL DEFAULT 0
;
CREATE TABLE IF NOT EXISTS hq_logins (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  at bigint NOT NULL,
  kind text NOT NULL DEFAULT 'login',
  ip text NOT NULL DEFAULT '',
  ua text NOT NULL DEFAULT ''
)
;
CREATE INDEX IF NOT EXISTS hq_logins_at ON hq_logins(at DESC)
;
CREATE INDEX IF NOT EXISTS hq_logins_user ON hq_logins(user_id, at DESC)
;
ALTER TABLE hq_logins ENABLE ROW LEVEL SECURITY
;

-- CV Studio: the reviewer's working draft, saved versions, and the Word copy of the result.
ALTER TABLE hq_reviews ADD COLUMN IF NOT EXISTS draft jsonb
;
ALTER TABLE hq_reviews ADD COLUMN IF NOT EXISTS draft_saved bigint
;
ALTER TABLE hq_reviews ADD COLUMN IF NOT EXISTS versions jsonb NOT NULL DEFAULT '[]'::jsonb
;
ALTER TABLE hq_reviews ADD COLUMN IF NOT EXISTS result_docx bytea
;
ALTER TABLE hq_reviews ADD COLUMN IF NOT EXISTS result_docx_name text
;

-- Gig Desk (free for every account): an optional separate CV just for gigs, and a short-lived search cache.
CREATE TABLE IF NOT EXISTS hq_gig_profiles (
  user_id text PRIMARY KEY REFERENCES hq_users(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'jobs',
  cv_name text,
  cv_text text,
  doc jsonb,
  saved_query text NOT NULL DEFAULT '',
  updated bigint NOT NULL
)
;
CREATE TABLE IF NOT EXISTS hq_gig_cache (
  key text PRIMARY KEY,
  at bigint NOT NULL,
  result jsonb NOT NULL
)
;
ALTER TABLE hq_gig_profiles ENABLE ROW LEVEL SECURITY
;
ALTER TABLE hq_gig_cache ENABLE ROW LEVEL SECURITY
;

-- Application-ready mode: a user's own cover letter, and perfect-fit matches verified as still hiring.
ALTER TABLE hq_profiles ADD COLUMN IF NOT EXISTS cover_letter text NOT NULL DEFAULT ''
;
ALTER TABLE hq_profiles ADD COLUMN IF NOT EXISTS cover_name text
;
ALTER TABLE hq_matches ADD COLUMN IF NOT EXISTS perfect boolean NOT NULL DEFAULT false
;
ALTER TABLE hq_matches ADD COLUMN IF NOT EXISTS verified bigint
;

-- CV-vs-job checks, kept so a re-check after edits can show the change in score.
CREATE TABLE IF NOT EXISTS hq_cv_checks (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  role_id text NOT NULL,
  at bigint NOT NULL,
  score integer NOT NULL,
  result jsonb NOT NULL
)
;
CREATE INDEX IF NOT EXISTS hq_cv_checks_user ON hq_cv_checks(user_id, role_id, at DESC)
;
ALTER TABLE hq_cv_checks ENABLE ROW LEVEL SECURITY
;

-- Plan benefits share the review queue: kind = cv | tailor | linkedin | call | prep.
ALTER TABLE hq_reviews ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'cv'
;
ALTER TABLE hq_reviews ADD COLUMN IF NOT EXISTS role_id text
;
ALTER TABLE hq_reviews ADD COLUMN IF NOT EXISTS link text
;
ALTER TABLE hq_reviews ALTER COLUMN cv_file DROP NOT NULL
;
ALTER TABLE hq_reviews ALTER COLUMN cv_name DROP NOT NULL
;
ALTER TABLE hq_reviews ALTER COLUMN cv_mime DROP NOT NULL
;

-- Security: event log, automatic IP bans, app settings (lockdown), and email verification.
CREATE TABLE IF NOT EXISTS hq_security_events (
  id text PRIMARY KEY,
  at bigint NOT NULL,
  ip text NOT NULL DEFAULT '',
  user_id text,
  kind text NOT NULL,
  detail text NOT NULL DEFAULT ''
)
;
CREATE INDEX IF NOT EXISTS hq_security_events_ip ON hq_security_events(ip, at DESC)
;
CREATE INDEX IF NOT EXISTS hq_security_events_at ON hq_security_events(at DESC)
;
CREATE TABLE IF NOT EXISTS hq_bans (
  ip text PRIMARY KEY,
  until bigint NOT NULL,
  reason text NOT NULL DEFAULT '',
  at bigint NOT NULL
)
;
CREATE TABLE IF NOT EXISTS hq_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated bigint NOT NULL
)
;
ALTER TABLE hq_users ADD COLUMN IF NOT EXISTS email_verified bigint NOT NULL DEFAULT 0
;
CREATE TABLE IF NOT EXISTS hq_verify (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hq_users(id) ON DELETE CASCADE,
  expires bigint NOT NULL
)
;
ALTER TABLE hq_security_events ENABLE ROW LEVEL SECURITY
;
ALTER TABLE hq_bans ENABLE ROW LEVEL SECURITY
;
ALTER TABLE hq_settings ENABLE ROW LEVEL SECURITY
;
ALTER TABLE hq_verify ENABLE ROW LEVEL SECURITY;

-- Existing checkout records were issued through Flutterwave.
ALTER TABLE hq_payments ADD COLUMN IF NOT EXISTS method text NOT NULL DEFAULT 'flutterwave';
ALTER TABLE hq_payments ADD COLUMN IF NOT EXISTS receipt bytea;
ALTER TABLE hq_payments ADD COLUMN IF NOT EXISTS receipt_mime text;
ALTER TABLE hq_payments ADD COLUMN IF NOT EXISTS claimed_reference text;
ALTER TABLE hq_payments ADD COLUMN IF NOT EXISTS claimed_last4 text;
ALTER TABLE hq_payments ADD COLUMN IF NOT EXISTS grey_reference text UNIQUE;
CREATE UNIQUE INDEX IF NOT EXISTS hq_pending_transfer ON hq_payments(user_id,tier)
  WHERE method='grey' AND status='pending';

CREATE TABLE IF NOT EXISTS hq_grey_deposits (
  transaction_id text PRIMARY KEY,
  reference text UNIQUE NOT NULL,
  client_reference text,
  amount numeric NOT NULL,
  source_currency text NOT NULL,
  currency text NOT NULL,
  sender_name text,
  sender_last4 text,
  created bigint NOT NULL
);
ALTER TABLE hq_grey_deposits ENABLE ROW LEVEL SECURITY;
