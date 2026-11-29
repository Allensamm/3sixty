CREATE TABLE IF NOT EXISTS listings (
  id text PRIMARY KEY, source text NOT NULL, title text NOT NULL, company text NOT NULL,
  location text NOT NULL, regions text NOT NULL, tags text NOT NULL, detail text NOT NULL,
  url text NOT NULL, apply text NOT NULL, rate text NOT NULL, kind text NOT NULL,
  score integer NOT NULL, posted bigint NOT NULL, seen bigint NOT NULL,
  updated bigint NOT NULL, expires bigint NOT NULL, fingerprint text NOT NULL
);
CREATE INDEX IF NOT EXISTS listing_posted ON listings(posted);
CREATE INDEX IF NOT EXISTS listing_fingerprint ON listings(fingerprint);
CREATE TABLE IF NOT EXISTS saved (fingerprint text PRIMARY KEY, added bigint NOT NULL);
CREATE TABLE IF NOT EXISTS scans (
  id text PRIMARY KEY, started bigint NOT NULL, finished bigint, status text NOT NULL,
  inspected integer NOT NULL DEFAULT 0, added integer NOT NULL DEFAULT 0,
  reports jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS one_running_scan ON scans ((1)) WHERE finished IS NULL;
CREATE INDEX IF NOT EXISTS scan_started ON scans(started);
CREATE TABLE IF NOT EXISTS source_state (
  id text PRIMARY KEY, checked bigint NOT NULL, success bigint NOT NULL, next bigint NOT NULL,
  cursor text NOT NULL, report jsonb NOT NULL
);

ALTER TABLE listings ADD COLUMN IF NOT EXISTS contact text;

CREATE TABLE IF NOT EXISTS job_history (
  fingerprint text PRIMARY KEY, listing_id text NOT NULL UNIQUE, source text NOT NULL,
  title text NOT NULL, url text NOT NULL, opened bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS job_history_opened ON job_history(opened DESC, fingerprint);

CREATE TABLE IF NOT EXISTS lead_reviews (
  id text PRIMARY KEY, posted bigint NOT NULL, checked bigint NOT NULL, seen bigint NOT NULL,
  reviewed_by_ai boolean NOT NULL, doc jsonb
);
CREATE INDEX IF NOT EXISTS lead_posted ON lead_reviews(posted DESC);
CREATE TABLE IF NOT EXISTS lead_sources (
  source text PRIMARY KEY, started bigint NOT NULL, checked bigint NOT NULL DEFAULT 0,
  cursor_us bigint NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'pending', inspected integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lead_inbox (id text PRIMARY KEY, doc jsonb, queued bigint NOT NULL);
CREATE INDEX IF NOT EXISTS lead_inbox_queued ON lead_inbox(queued,id);

CREATE TABLE IF NOT EXISTS outreach_cv (sender text PRIMARY KEY, pdf bytea NOT NULL);
CREATE TABLE IF NOT EXISTS outreach_mail (recipient text PRIMARY KEY, source text NOT NULL, day date NOT NULL, status text NOT NULL, created timestamptz NOT NULL DEFAULT now());
