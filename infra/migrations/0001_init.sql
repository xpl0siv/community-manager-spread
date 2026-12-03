-- PostgreSQL es la fuente de verdad. Redis/BullMQ solo transporta trabajos.
CREATE TABLE sources (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, kind text NOT NULL, url text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  source_id uuid REFERENCES sources(id), external_id text NOT NULL, url text NOT NULL, title text NOT NULL,
  content text NOT NULL DEFAULT '', language text, status text NOT NULL DEFAULT 'RECEIVED',
  received_at timestamptz NOT NULL DEFAULT now(), UNIQUE (source_id, external_id));
CREATE TABLE article_sources (article_id uuid REFERENCES articles(id), url text NOT NULL, excerpt text, PRIMARY KEY (article_id, url));
CREATE TABLE editorial_reviews (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), article_id uuid NOT NULL REFERENCES articles(id), model text NOT NULL, analysis jsonb NOT NULL, needs_human_review boolean NOT NULL, decision text, decided_by text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE scripts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), article_id uuid NOT NULL REFERENCES articles(id), body text NOT NULL, template text, template_version text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE media_assets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), article_id uuid REFERENCES articles(id), kind text NOT NULL, path text NOT NULL, sha256 text, duration_ms int, validated boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE render_jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), script_id uuid NOT NULL REFERENCES scripts(id), status text NOT NULL, attempts int NOT NULL DEFAULT 0, render_ms int, error text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE social_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), platform text NOT NULL, label text NOT NULL, credentials_encrypted bytea NOT NULL, enabled boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE publication_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), media_asset_id uuid NOT NULL REFERENCES media_assets(id),
  account_id uuid NOT NULL REFERENCES social_accounts(id), idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSING','PUBLISHED','FAILED','UNKNOWN','CANCELLED')),
  attempts int NOT NULL DEFAULT 0, last_error text, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE publications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES publication_jobs(id), remote_id text, remote_url text, published_at timestamptz);
CREATE TABLE audit_logs (id bigserial PRIMARY KEY, actor text NOT NULL, action text NOT NULL, target text, correlation_id uuid, detail jsonb, at timestamptz NOT NULL DEFAULT now());
CREATE TABLE system_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
-- Transactional Outbox: se escribe en la misma transacción que el cambio de estado.
CREATE TABLE outbox (id bigserial PRIMARY KEY, queue text NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), dispatched_at timestamptz);
CREATE INDEX outbox_pending ON outbox (id) WHERE dispatched_at IS NULL;
