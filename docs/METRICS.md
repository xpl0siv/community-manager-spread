# Retención real (métricas de audiencia)

El sistema **no crea cuentas** en redes sociales ni genera audiencia: mide los vídeos que se publican en las cuentas que la persona
propietaria conecta en el panel (Cuentas → Conectar). La retención solo existe si hay espectadores reales.

## Qué se mide y de dónde sale

| Red | Endpoint | Qué da | Permisos |
| --- | --- | --- | --- |
| YouTube | `youtubeanalytics.googleapis.com/v2/reports` | vistas, `averageViewDuration`, likes, comentarios, compartidos y **curva** `audienceWatchRatio` por `elapsedVideoTimeRatio` (un vídeo por consulta) | `yt-analytics.readonly` + `youtube.readonly` |
| Facebook | `/{video-id}/video_insights` (lifetime) | `total_video_views`, `total_video_avg_time_watched` (ms) y **curva** `total_video_retention_graph` (40 tramos, %) | `read_insights`, `pages_manage_engagement` (token de página) |
| Instagram | `/{media-id}/insights` | `views`, `reach`, likes, comentarios, compartidos, guardados, `ig_reels_avg_watch_time` — **sin curva** | `instagram_manage_insights` |
| TikTok | `POST /v2/video/query/` | `view_count`, likes, comentarios, compartidos — **sin tiempo visto ni curva** | `video.list` (añádelo a `TIKTOK_SCOPES`) |

Nombres verificados en la documentación oficial (ver `docs/VERIFIED.md`, V-276). Lo que una red no da se guarda en `unavailable` y nunca se estima.

## Cómo funciona

1. Al renderizar, la línea de tiempo del vídeo (escenas, clips, subtítulos) se guarda en `media_assets.timeline`.
2. El worker, cada `METRICS_INTERVAL_MIN` minutos (360 por defecto; 0 = apagado), mide las publicaciones de los últimos 30 días que no se
   midieron en 6 h (`publication_metrics`, una fila por medición; los errores también se guardan). Un candado de Postgres evita duplicados.
3. `analyzeRetention` (`packages/renderer/src/retention.ts`) cruza la curva con la línea de tiempo: audiencia a los 3 s (gancho), al 95 %,
   pérdida por segundo de cada escena relativa a la media del vídeo y los 3 peores segundos con la frase que sonaba.
4. `aggregateRetention` resume varios vídeos por tipo de escena y clip/iconos; **sin muestra suficiente (≥ 5 escenas por grupo) no concluye**.
5. Panel → Análisis → **Retención real** (`GET /v1/admin/retention`).

## Límites

- Las cuentas ya conectadas antes de este cambio deben **volver a conectarse** para conceder los permisos de estadísticas.
- YouTube y Meta retrasan los datos (hasta 24-48 h). Instagram no documenta la unidad de `ig_reels_avg_watch_time`: ≥ 200 se toma como ms.
- La forma exacta del valor de `total_video_retention_graph` no aparece de ejemplo en la documentación: se aceptan objeto o lista, en % o fracción.
