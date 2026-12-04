# Estado del proyecto y plan

> Documento vivo. Última actualización: sesión nocturna del 3-4 dic. Lo verificado (y lo **no** ejecutado) está en [VERIFIED.md](VERIFIED.md).

## Fases

| Fase | Estado | Notas |
|---|---|---|
| 1 Core (API, PostgreSQL, outbox, BullMQ, config, doctor) | ✅ hecha y probada | |
| 2 Pipeline editorial (Ollama, hechos verificados, guion, aprobación) | ✅ hecha | calidad con el modelo real: sin medir (`ai:test`) |
| 3 Producción multimedia (Edge TTS, HyperFrames, escenas dirigidas, FFprobe) | ✅ hecha | tiempos por palabra de Edge TTS real y fotos de Openverse: sin probar (`tts:test`, `images:test`) |
| 4 Distribución (Telegram, YouTube, Facebook, Instagram, TikTok, LinkedIn, X) | 🟡 implementada, **sin probar en real** | tests de contrato con API simulada; ver [PLATFORMS.md](PLATFORMS.md) |
| 5 Instalador (`install/update/uninstall.ps1`) | 🟡 implementada, **sin ejecutar en Windows** | probada solo en `-DryRun` con PowerShell 7 en Linux |
| 6 Producto: panel `/admin` (revisión, publicaciones, calendario de actividad, estadísticas, cuentas, auditoría) | 🟢 hecha | falta: programación a futuro (el calendario muestra actividad pasada), alta de cuentas desde el panel (se hace por CLI), OAuth guiado |

## Render nativo (Rust)

Implementado y probado en el sandbox (V-070): `docs/NATIVE.md`. Pendiente en tu equipo: `git pull`, `install.ps1` (descarga el binario del CI) o `cargo build --release` en `native/cms-render`, y `npm run cms -- render:test` / `render:bench`.

## Qué hacer mañana (en tu equipo Windows), en orden

1. `git pull` y `npm install`.
2. `npm run cms -- render:test` (aísla HyperFrames/FFmpeg/Chrome) → `tts:test` (Edge TTS real y tiempos por palabra) →
   `ai:test` (tu modelo de Ollama: ¿elige bien escenas y dirección?) → `images:test "city street"` (Openverse).
3. `.\scripts\dev.ps1` y el flujo completo con la demo. Abre `http://127.0.0.1:3100/admin` (la clave es tu `API_KEY`).
4. Redes: empieza por **una** cuenta de prueba (ver PLATFORMS.md), `accounts:verify`, y publica en privado.
   Las respuestas reales pueden diferir de lo simulado: eso es lo que hay que descubrir.
5. `install.ps1 -DryRun` antes de usar el instalador de verdad; no lo hemos ejecutado nunca en Windows.
6. En GitHub: cambia la rama por defecto a `main` (Settings → Branches).

## Límites conocidos y siguientes pasos (no abordados)

- Programación a futuro de publicaciones (cola con fecha) y formatos «resumen diario» / «explicativo».
- Mapas (p. ej. España) y detección semántica de duplicados.
- OAuth guiado desde el panel (hoy los tokens se obtienen fuera y se pegan con `accounts:add`).
- Las APIs de TikTok, Instagram y YouTube exigen auditoría/permisos antes de publicar en público; mientras tanto solo privado.

## Revisión de seguridad (independiente, sobre el código nuevo)

Corregido: doble publicación por reconciliaciones concurrentes (ahora se reclama el trabajo de forma atómica), YouTube
ya no marca FAILED ante 404/410 en reconcile, cuentas desactivadas cancelan sus trabajos pendientes, reintento al guardar
tokens rotados, firma `sig` fuera de los logs, `uninstall.ps1` valida rutas antes de borrar y avisa de `backups\`,
`dump.rdb` fuera del repositorio.

Pendiente (riesgo bajo/medio, anotado): refresh tokens de un solo uso con renovaciones simultáneas de la misma cuenta
(falta bloqueo por cuenta), objetos temporales en S3/R2 tras un UNKNOWN, y los secretos de `accounts:add` se ven al teclearlos
(usa las variables `CMS_<CAMPO>` para evitarlo).
