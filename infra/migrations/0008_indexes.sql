-- Índices de las consultas que más se repiten (el panel refresca cada pocos segundos y el worker consulta en cada paso).
-- Postgres no indexa solo las claves foráneas; sin esto, cada «último análisis de cada artículo» o «artículos por estado» recorre la tabla entera.
CREATE INDEX IF NOT EXISTS articles_status_received_idx ON articles (status, received_at);
CREATE INDEX IF NOT EXISTS articles_received_idx ON articles (received_at DESC);
CREATE INDEX IF NOT EXISTS editorial_reviews_article_created_idx ON editorial_reviews (article_id, created_at DESC);
CREATE INDEX IF NOT EXISTS render_jobs_script_idx ON render_jobs (script_id);
CREATE INDEX IF NOT EXISTS publication_jobs_asset_idx ON publication_jobs (media_asset_id);
CREATE INDEX IF NOT EXISTS publication_jobs_status_idx ON publication_jobs (status);
CREATE INDEX IF NOT EXISTS publication_jobs_account_idx ON publication_jobs (account_id);
