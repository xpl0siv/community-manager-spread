-- Voz elegida por la persona al revisar el guion («elvira» por defecto, «alvaro» alternativa).
-- El render (TTS) usa esta voz cuando está fijada; si es NULL, la de configuración (TTS_VOICE) o la del idioma.
ALTER TABLE scripts ADD COLUMN voice text;