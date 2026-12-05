-- «Marcar como visto» para los fallos que el usuario ya ha revisado, y la fecha del último cambio de estado de cada noticia (progreso).
ALTER TABLE articles ADD COLUMN ack_at timestamptz;
ALTER TABLE articles ADD COLUMN status_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE publication_jobs ADD COLUMN ack_at timestamptz;

-- Si el estado cambia (p. ej. se reintenta y vuelve a fallar), el aviso vuelve a aparecer: ya no está «visto».
CREATE FUNCTION cms_article_status_changed() RETURNS trigger AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.ack_at := NULL;
    NEW.status_at := now();
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER articles_status_changed BEFORE UPDATE ON articles FOR EACH ROW EXECUTE FUNCTION cms_article_status_changed();

CREATE FUNCTION cms_job_status_changed() RETURNS trigger AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN NEW.ack_at := NULL; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER publication_jobs_status_changed BEFORE UPDATE ON publication_jobs FOR EACH ROW EXECUTE FUNCTION cms_job_status_changed();
