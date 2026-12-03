-- Aprobación del vídeo final antes de publicar + trazabilidad de las imágenes usadas.
ALTER TABLE articles DROP CONSTRAINT articles_status_chk;
ALTER TABLE articles ADD CONSTRAINT articles_status_chk CHECK (status IN
  ('RECEIVED','ANALYZING','AWAITING_REVIEW','APPROVED','REJECTED','RENDERING','AWAITING_VIDEO_REVIEW','RENDERED','FAILED'));

CREATE TABLE article_visuals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES articles(id),
  query text NOT NULL,
  provider text,
  source_url text NOT NULL,
  landing_url text,
  license text NOT NULL,
  license_version text,
  creator text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX article_visuals_article_idx ON article_visuals (article_id);
