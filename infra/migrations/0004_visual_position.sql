-- Orden de los fondos de un render: las filas de una transacción comparten created_at, así que el orden de lectura era arbitrario.
ALTER TABLE article_visuals ADD COLUMN position int NOT NULL DEFAULT 0;
