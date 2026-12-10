-- Retención real: la línea de tiempo del vídeo (escenas, clips, subtítulos) queda con el vídeo para cruzarla con la curva de audiencia,
-- y cada consulta de métricas a la red social se guarda como una foto (views, tiempo medio, curva…) sin borrar las anteriores.
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS timeline jsonb;
CREATE TABLE IF NOT EXISTS publication_metrics (
  id bigserial PRIMARY KEY,
  publication_id uuid NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  views bigint,
  avg_view_sec real,
  likes bigint,
  comments bigint,
  shares bigint,
  saves bigint,
  reach bigint,
  -- [{ "at": fracción del vídeo 0..1, "ratio": fracción de la audiencia que sigue viendo }] (solo si la red la da)
  retention jsonb,
  -- métricas que la red NO ofrece por su API (para no inventarlas en el análisis)
  unavailable text[] NOT NULL DEFAULT '{}',
  error text
);
CREATE INDEX IF NOT EXISTS publication_metrics_pub_idx ON publication_metrics (publication_id, fetched_at DESC);
