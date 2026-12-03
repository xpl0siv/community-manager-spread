ALTER TABLE sources ADD COLUMN slug text;
UPDATE sources SET slug = id::text WHERE slug IS NULL;
ALTER TABLE sources ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX sources_slug_key ON sources (slug);

ALTER TABLE articles ADD COLUMN error text;
ALTER TABLE articles ADD CONSTRAINT articles_status_chk CHECK (status IN
  ('RECEIVED','ANALYZING','AWAITING_REVIEW','APPROVED','REJECTED','RENDERING','RENDERED','FAILED'));

CREATE UNIQUE INDEX scripts_article_key ON scripts (article_id);
CREATE UNIQUE INDEX media_assets_article_kind_key ON media_assets (article_id, kind);
CREATE UNIQUE INDEX publications_job_key ON publications (job_id);

ALTER TABLE social_accounts ADD COLUMN config jsonb NOT NULL DEFAULT '{}';
CREATE UNIQUE INDEX social_accounts_platform_label_key ON social_accounts (platform, label);
ALTER TABLE social_accounts ADD CONSTRAINT social_accounts_platform_chk CHECK (platform IN
  ('youtube','tiktok','instagram','facebook','x','linkedin','telegram'));
ALTER TABLE publication_jobs ADD COLUMN remote_hint text;
