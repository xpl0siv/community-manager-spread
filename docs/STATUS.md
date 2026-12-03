# Estado del proyecto y plan

> Documento vivo. Última actualización: sesión nocturna del 3-4 dic. Lo verificado está en [VERIFIED.md](VERIFIED.md).

## Fases

| Fase | Estado | Notas |
|---|---|---|
| 1 Core (API, PostgreSQL, outbox, BullMQ, config, doctor) | ✅ hecha y probada | |
| 2 Pipeline editorial (Ollama, hechos verificados, guion, aprobación) | ✅ hecha | calidad con el modelo real: sin medir |
| 3 Producción multimedia (Edge TTS, HyperFrames, escenas dirigidas, FFprobe) | ✅ hecha | tiempos por palabra de Edge TTS real y fotos de Openverse: sin probar |
| 4 Distribución | 🟡 en curso esta noche | Telegram probado con API simulada; resto, ver abajo |
| 5 Instalador | 🟡 en curso esta noche | |
| 6 Producto (panel, calendario, métricas, cuentas, historial) | 🟡 en curso esta noche | |

## Plan de la noche (orden)

1. Distribución: infraestructura común (OAuth, reconciliación con pista), YouTube, Facebook, Instagram (+ subida S3/R2),
   TikTok, LinkedIn, X. Todas **sin probar contra las APIs reales** (no hay credenciales ni red hacia ellas); cuentas
   deshabilitadas por defecto y comando de verificación de solo lectura.
2. Panel de administración local (`/admin`): revisión de guiones y vídeos, publicaciones, cuentas, métricas, auditoría.
3. Instalador de Windows (`install.ps1`, `update.ps1`, `uninstall.ps1`) y comandos de prueba (`ai:test`, `tts:test`, `render:test`).
4. Revisión de seguridad independiente de todo lo nuevo y correcciones.
