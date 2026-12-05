-- Ajustes de publicación por cuenta elegidos en el panel (p. ej. TikTok: privacidad, comentarios/dúo/stitch, contenido comercial).
ALTER TABLE publication_jobs ADD COLUMN options jsonb;
