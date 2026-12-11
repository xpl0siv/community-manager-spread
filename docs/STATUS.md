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

## Hecho desde la sesión nocturna (ver [VERIFIED.md](VERIFIED.md), V-079…V-091)

Seguridad (análisis lineal de HTML/RSS/Atlas, límites de imagen/GIF), validación editorial laxa, traducción por `CONTENT_LANGUAGE`, variedad de imágenes y Pixabay,
contraste del render, `dev` en pantalla fija con tablas y pista SPREAD, texto propio, catálogo validado y filtrado (A/B/C/X), Docker todo en 1, Panorama 360° en `/admin`,
vídeo de ejemplo (`docs/media`, `tools/make-demo-video.ts`), gestor de feeds y **editor de vídeos** en `/admin` (V-094, V-095).

## Qué nos queda (en orden de prioridad)

1. **Probar con Ollama real en tu Windows** el flujo completo de `dev.ps1`: guion → vídeo → aprobación, la **traducción** (fuente en otro idioma), el **texto propio** y la validación laxa. Es lo que más valor aporta y lo único que no se ha podido ejercitar.
2. **Feeds**: ejecutar `feeds:check --limit all --deep` (valida también que el texto se pueda tratar) y, si quieres más variedad, `feeds:import-atlas` + `feeds:check` (≈ 8 900 feeds; tarda).
3. **n8n**: importar el workflow, crear la credencial «Media Factory API key» y probar «Disparo manual»; en Docker, comprobar un **render real dentro del contenedor** (el stack ya arranca).
4. **Redes reales**: una cuenta de prueba por plataforma en privado (`accounts:verify`); todas están implementadas pero ninguna probada de verdad.
5. **Pixabay/GIPHY**: poner las claves y probar; el **vídeo de fondo de Pixabay no está implementado** (haría falta convertir el clip a fotogramas para el motor nativo).
6. **Vídeo de ejemplo con voz** (`tools/make-demo-video.ts --voice`) en tu equipo, para sustituir el mudo.
7. **Instalador en Windows** (`install.ps1 -DryRun` y real) y cambiar la rama por defecto de GitHub a `main`.
8. **Alta de cuentas con OAuth desde `/admin → Cuentas`** (botón «Conectar con…»): estudiado con las docs oficiales, ver [OAUTH.md](OAUTH.md). **Implementado** para todas las redes con guía en la interfaz; exige crear una vez la app de desarrollador de cada red. Probado solo con redes simuladas (V-103): falta la prueba real con tus cuentas.
9. **Producto**: programación a futuro, formatos «resumen diario»/«explicativo», mapas, duplicados semánticos, OAuth guiado desde el panel, métricas por red social (vistas, me gusta) vía sus APIs de analítica.
10. **Seguridad residual**: (el DNS rebinding en la comprobación anti-SSRF ya está cerrado, ver [FEEDS.md](FEEDS.md#escudo-ssrf-open-redirect-y-dns-rebinding)), bloqueo por cuenta en refresh tokens de un solo uso, objetos temporales S3/R2 tras un UNKNOWN, y ejecutar en Actions la atestación de procedencia de los binarios.

## Revisión de seguridad (independiente, sobre el código nuevo)

Corregido: doble publicación por reconciliaciones concurrentes (ahora se reclama el trabajo de forma atómica), YouTube
ya no marca FAILED ante 404/410 en reconcile, cuentas desactivadas cancelan sus trabajos pendientes, reintento al guardar
tokens rotados, firma `sig` fuera de los logs, `uninstall.ps1` valida rutas antes de borrar y avisa de `backups\`,
`dump.rdb` fuera del repositorio.

Corregido el 11/12/2026 (V-310): candado por cuenta al renovar refresh tokens de un solo uso (publicar, reconciliar y métricas
releen las credenciales bajo el candado), borrado del vídeo temporal de S3/R2 al reconciliar un UNKNOWN, secretos de `accounts:add` y
del token de Telegram sin eco en la terminal, y SSRF en la búsqueda de logotipos (las redirecciones se revalidan). SVG hostil probado en
Chromium real: lo saneado no ejecuta ni pide nada a la red.
