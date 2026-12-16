# Registro de verificaciones (`check.record`)

Memoria del proyecto según [WORKING_PROTOCOL.md](WORKING_PROTOCOL.md): cada entrada es un `check.record` con
lo que se **ejecutó y observó**, no lo que se supone. Sirve para no volver a derivar hechos ya comprobados y para
saber qué **no** está comprobado.

Reglas de uso:

1. **Consúltalo antes de volver a investigar** un hecho (CLI de HyperFrames, formato de Edge TTS, red del entorno…).
2. Si cambia la versión de una dependencia fijada, **reevalúa** las entradas afectadas (`result.route`).
3. `status`: `PASS` (comprobado aquí) · `FAIL` · `NOT_RUN` (no comprobado; no usar como hecho) ·
   `USER_REPORTED` (lo observó el usuario en su equipo; no reproducido aquí).
4. Cada entrada nueva lleva los campos de `check.record`. `tests/verified.test.ts` rechaza entradas incompletas.
5. Una verificación solo vale para el `commit`/versión indicados.

Entorno de referencia «sandbox»: contenedor Linux, Node 22.23.5, PowerShell 7.5.4 (descargado para pruebas), FFmpeg 6.1.1,
PostgreSQL 16, Redis. Entorno «usuario»: Windows 11 (ver V-031).

## HyperFrames

### V-001 CLI de HyperFrames fijada y sus opciones de render
- requirement: usar una versión fija de HyperFrames y renderizar un proyecto con `render [DIR] -o <salida>`
- commit: 535c472 (hyperframes 0.10.10; reevaluado en V-068 con 0.10.12, hyperframes 0.10.12)
- environment: sandbox
- execution: `npm view hyperframes`; `hyperframes render --help`; render real vía `renderProject` (RUN_RENDER_TESTS=1)
- expected: versión 0.10.10, flags `-o`, `-w`, `--quiet`, `-q`, `--format`; MP4 h264/aac válido
- observed: coincide; 42 tests con render real pasan; licencia del paquete Apache-2.0
- exit_code: 0
- status: PASS

### V-002 Telemetría de HyperFrames
- requirement: no enviar telemetría desde un proyecto local-first
- commit: 535c472
- environment: sandbox
- execution: `grep` en el paquete + `hyperframes telemetry disable`
- expected: variable de entorno que la desactive
- observed: `HYPERFRAMES_NO_TELEMETRY` (y `DO_NOT_TRACK`) existen en el código; el adaptador las fija en cada ejecución
- status: PASS

### V-003 Render sin red y fuentes
- requirement: renderizar sin depender de CDN
- commit: 535c472
- environment: sandbox
- execution: render de la composición propia (GSAP copiado localmente a `assets/`)
- expected: MP4 correcto
- observed: correcto. El compilador de HyperFrames descarga y cachea fuentes de Google Fonts si la composición las pide (`font_resolution mode=open`), así que **la primera vez puede usar red** para fuentes
- status: PASS

### V-004 Lint de composiciones generadas
- requirement: composiciones generadas sin errores de `hyperframes lint`
- commit: 535c472
- environment: sandbox
- execution: `hyperframes lint <proyecto>` sobre un proyecto generado
- expected: 0 errores
- observed: 0 errores; avisos conocidos y aceptados: `nested_structure_needs_subcomposition`, `timeline_track_too_dense`. Hallazgos reales corregidos: `svg_round_cap_hidden_dash` (→ `stroke-dasharray "1 1.2"` + `dashoffset 1.1`), `gsap_non_transform_motion` (animar `left` en el destello de las placas daba 6-7 errores → ahora `xPercent`) y `overlapping_gsap_tweens` (dos tweens de opacidad por partícula → una secuencia). `lintProject` se ejecuta en el pipeline y hay un test de regresión con los 14 layouts en vertical y horizontal
- status: PASS

### V-005 Herramientas de control de calidad y registro oficial
- requirement: validar lo que genere un modelo con las herramientas de HyperFrames
- commit: 535c472
- environment: sandbox
- execution: `hyperframes --help`, `catalog --json`, `add <bloque> --no-clipboard --json`, lectura de `AGENTS.md` de un proyecto nuevo
- expected: existen `check` (lint + runtime + layout + motion + contraste), `snapshot --at`, `catalog`, `add`
- observed: existen. `catalog` lista 448 elementos (238 componentes, 210 bloques); `add` instala un HTML por bloque; los metadatos `license` del catálogo vienen vacíos, la licencia aplicable es la del repositorio (Apache-2.0, `raw.githubusercontent.com/heygen-com/hyperframes/main/LICENSE`, HTTP 200)
- status: PASS

### V-006 Contadores con `onUpdate` en el render
- requirement: animar números (count-up) dentro del timeline y que el render los muestre
- commit: a46f3e0 + cambios de esta sesión (hyperframes 0.10.10)
- environment: sandbox
- execution: composición propia con `tl.to(state, { v, onUpdate })` y `hyperframes snapshot --at 3.7,4.1,4.5,5.4`
- expected: valores intermedios al saltar a instantes concretos del timeline
- observed: a los 4,1 s se ve «1,3», a los 4,5 s «2,2» y a los 5,4 s «2,5» (valor final). Defecto hallado y corregido: el HTML mostraba el valor final durante 0,3 s antes de empezar a contar; ahora parte de «0,0»
- status: PASS

### V-007 Bloques oficiales y dependencias de red
- requirement: reutilizar bloques oficiales sin red durante el render
- commit: 535c472
- environment: sandbox
- execution: lectura de `spain-map.html`, `lower-third-bild.html`, `news-ticker.html`, `data-chart.html`
- expected: autocontenidos
- observed: cargan GSAP desde CDN; `spain-map` carga además d3/topojson y **descarga la topología en tiempo de render** (`es-atlas@0.6.0`); `lower-third-bild` incluye sus fuentes woff2 locales. Conclusión: no sirven tal cual offline; hay que vendorizar datos/librerías
- status: PASS

### V-008 Galería de ejemplos de referencia
- requirement: conocer los ejemplos citados por el usuario (reactvideoeditor.com/hyperframes-templates)
- commit: n/a (externo)
- environment: sandbox (host añadido a la lista de permitidos del entorno)
- execution: `curl` desde el contenedor; el agente `web-fetch` sigue fallando con `ENOTFOUND` (red distinta)
- expected: contenido de la página
- observed: «Free HyperFrames Templates & HTML Video Blocks», 62 composiciones (Text, Overlay, Data, Social, Transition, Theme) copiables como HTML; el código fuente no viene en el HTML servido (pestaña «Source» cargada aparte). Hay bloques de noticias: Breaking News Lower Third, Correspondent ID, Live Results Board, Word Highlight Captions, Source Quote, Headline Cascade
- status: PASS

## Edge TTS

### V-010 CLI de Edge TTS 7.4.2
- requirement: sintetizar desde archivo sin shell y obtener subtítulos
- commit: 535c472 (edge-tts 7.4.2)
- environment: sandbox (instalado con pip en un venv)
- execution: `edge-tts --help`; lectura de `cli.py`, `communicate.py`, `submaker.py`
- expected: flags `--file --voice --write-media --write-subtitles --no-progress`
- observed: existen; `--write-subtitles` escribe SRT con cues de **frase** (`SentenceBoundary` por defecto); no hay flag para elegir el tipo de frontera. Licencia `LGPL-3.0-only AND MIT`
- status: PASS

### V-011 Tiempos por palabra con la biblioteca
- requirement: obtener tiempo de cada palabra
- commit: 535c472
- environment: sandbox
- execution: `edge_tts.Communicate(text, voice, boundary="WordBoundary")` con la biblioteca real; `packages/tts/py/edge_tts_words.py` sin red
- expected: acepta `boundary`; formato de eventos `{type, offset, duration, text}` con ticks de 100 ns (10 000 000/s)
- observed: el constructor lo acepta; el formato sale del código fuente (`__parse_metadata`); sin red el script falla con código 1 y Node recurre a la CLI. **El servicio de Microsoft no es accesible desde el sandbox: comportamiento en vivo NO comprobado**
- status: NOT_RUN

### V-012 Puntuación en eventos por palabra
- requirement: saber si el texto de cada palabra incluye puntuación
- commit: 535c472
- environment: sandbox
- execution: —
- expected: —
- observed: no comprobado; el alineador tolera ausencia de puntuación y palabras distintas (test «cues por palabra SIN puntuación»)
- status: NOT_RUN

## Iconos y licencias

### V-020 Licencia del arte de Noto Emoji
- requirement: redistribuir las ilustraciones en el repositorio
- commit: 535c472
- environment: sandbox
- execution: lectura de `googlefonts/noto-emoji/README.md` (raw.githubusercontent.com)
- expected: licencia del arte
- observed: «Tools and most image resources are under the Apache license, version 2.0»; fuentes bajo OFL 1.1; banderas con otra licencia (no se usan). El paquete npm `@svgmoji/noto` es MIT (envoltorio)
- status: PASS

### V-021 Orientación de los dibujos (revisión visual)
- requirement: animar desplazamientos en la dirección correcta
- commit: 535c472
- environment: sandbox (hoja de contacto en Chromium)
- execution: renderizado de las ilustraciones a 170 px y revisión visual
- expected: dirección de cada icono
- observed: casi todos vehículos y animales miran a la **izquierda**; avión y cohete apuntan arriba a la derecha; trenes, osos, zorros, leones, monos y personas se ven de frente (`iconFacing`)
- status: PASS

### V-022 Licencias de conjuntos de iconos candidatos
- requirement: elegir iconos sin obligar a atribución en pantalla
- commit: n/a (externo)
- environment: sandbox
- execution: `npm view @iconify-json/<set> license`
- expected: licencias permisivas
- observed: ph MIT, mdi Apache-2.0, lucide ISC, tabler MIT, carbon Apache-2.0, fluent MIT, material-symbols Apache-2.0, healthicons MIT, bi MIT, ri Apache-2.0, iconoir MIT. **solar y streamline son CC-BY-4.0 (evitar)**
- status: PASS

## Plataforma Windows (usuario)

### V-030 PowerShell 5.1 y argumentos tras `--`
- requirement: los scripts `.ps1` deben funcionar en Windows PowerShell 5.1
- commit: 53dc97c
- environment: usuario (Windows 11) y sandbox (pwsh 7.5.4)
- execution: `npm run --silent cms -- @args` desde `demo.ps1` en el equipo del usuario
- expected: la CLI recibe `demo:article`
- observed: en 5.1 llegó vacío y mostró la ayuda; se corrigió llamando a Node directamente. La corrección está **probada en pwsh 7** y la confirmó el usuario ejecutando el flujo completo
- status: USER_REPORTED

### V-031 Equipo del usuario
- requirement: dimensionar modelo y renders
- commit: 9f47e3c
- environment: usuario
- execution: salida de `doctor` y `ollama ps` aportadas por el usuario
- expected: —
- observed: Windows 11; i7-9700K; 32 GB RAM; RTX 5060 Ti 16 GB; Node v26.0.0; ffmpeg 4.2.3 con ffprobe 9.0.2 (versiones distintas); Ollama con `qwen2.5:14b` al 100 % en GPU y contexto 4096 por defecto; el flujo completo (análisis → aprobación → vídeo) funcionó
- status: USER_REPORTED

### V-032 Rutas de Windows en `.env`
- requirement: leer `DATA_ROOT=D:\MediaEngine\data`
- commit: 7bee320
- environment: sandbox (Node 22)
- execution: `process.loadEnvFile` sobre un archivo con barras invertidas
- expected: valor literal
- observed: se conserva literal (`D:\MediaEngine\data`)
- status: PASS

### V-023 Orientación de los iconos profesionales (revisión visual)
- requirement: animar desplazamientos en la dirección correcta con los iconos Phosphor/MDI
- commit: a46f3e0 + cambios de esta sesión
- environment: sandbox (hoja de contacto en Chromium, 74 vehículos y 47 animales)
- execution: renderizado de los SVG a 104 px y revisión visual
- expected: dirección de cada icono
- observed: los vehículos de Phosphor en vista lateral miran a la **derecha** (cabina o manillar a la derecha), al contrario que Noto; helicóptero, excavadora y caballo a la izquierda; coches, autobuses, tren, barco y la mayoría de animales son **cabezas o vistas de frente** (se animan «acercándose»); animales de perfil a la derecha: elefante, pájaro, pez, tiburón, delfín, ratón, canguro, burro, caracol. Lo ambiguo queda como «de frente» (`iconFacing`)
- status: PASS

### V-024 Catálogo profesional de iconos y sus licencias
- requirement: 600-1000 iconos catalogados, sin atribución obligatoria en pantalla
- commit: a46f3e0 + cambios de esta sesión
- environment: sandbox
- execution: `npx tsx tools/build-icons.mjs` con `@iconify-json/ph@1.2.2` y `@iconify-json/mdi@1.2.3`; textos de licencia leídos de `raw.githubusercontent.com` (phosphor-icons/core y Templarian/MaterialDesign)
- expected: 600-1000 iconos válidos, ligeros y seguros
- observed: 740 iconos (568 Phosphor duotono + 172 MDI), 477 KB en total, el mayor 2 KB, 488 con alias en español; tests comprueban SVG seguro, `currentColor`, claves únicas y que no hay huérfanos. Phosphor es MIT (© 2023 Phosphor Icons). **MDI: «Apache 2.0, o la licencia propia de cada icono redistribuido»: no auditado icono por icono** (se declara en THIRD_PARTY_NOTICES). Los paquetes `@iconify-json/*` solo traen metadatos de licencia, no el texto
- status: PASS

### V-025 `hyperframes snapshot` para revisión visual rápida
- requirement: revisar el aspecto sin renderizar el vídeo entero
- commit: a46f3e0 + cambios de esta sesión
- environment: sandbox
- execution: `hyperframes snapshot <proyecto> --at 2,5.2,8.7,… --no-end -o <dir>`
- expected: PNG de instantes concretos
- observed: 7 capturas en ≈8 s (frente a minutos de un render completo); además genera una hoja de contactos. Es la herramienta recomendada para iterar sobre el diseño
- status: PASS

### V-026 Tamaño del prompt de la IA
- requirement: que el prompt con escenas y dirección de arte quepa en el contexto de Ollama
- commit: a46f3e0 + cambios de esta sesión
- environment: sandbox
- execution: captura del mensaje de sistema con una `fetch` simulada
- expected: total por debajo de `OLLAMA_NUM_CTX` (12288)
- observed: prompt de sistema 5.468 caracteres ≈ 1.700 tokens; con artículo máximo (14.000 caracteres ≈ 4.000 tokens) y salida ≈ 2.500 tokens, total ≈ 8.200 (estimación de caracteres por token, no medida con el tokenizador del modelo)
- status: PASS

### V-027 Calidad de las escenas que compone el modelo real
- requirement: que un modelo local pequeño (p. ej. qwen2.5:14b) produzca planes de escenas y dirección de arte útiles
- commit: a46f3e0 + cambios de esta sesión
- environment: sandbox (Ollama simulado)
- execution: tests con respuestas simuladas de cada layout, incluidas entradas inválidas o maliciosas
- expected: —
- observed: la verificación, la normalización y el respaldo están probados; **la calidad de las escenas que elegirá un modelo real NO se ha medido**
- status: NOT_RUN

### V-050 Publicación real en YouTube
- requirement: que el adaptador publique de verdad en la plataforma
- commit: 7c77d2c + cambios de esta sesión
- environment: sandbox (API simulada con `fakeFetch`)
- execution: tests de contrato con respuestas simuladas (formas de petición, clasificación FAILED/UNKNOWN, redacción de secretos, rotación de tokens)
- expected: —
- observed: el comportamiento ante las respuestas que documentamos de YouTube está probado; **ninguna llamada real se ha hecho** (sin credenciales ni red hacia la API) y las versiones/endpoints pueden haber cambiado
- status: NOT_RUN

### V-051 Publicación real en Facebook
- requirement: que el adaptador publique de verdad en la plataforma
- commit: 7c77d2c + cambios de esta sesión
- environment: sandbox (API simulada con `fakeFetch`)
- execution: tests de contrato con respuestas simuladas (formas de petición, clasificación FAILED/UNKNOWN, redacción de secretos, rotación de tokens)
- expected: —
- observed: el comportamiento ante las respuestas que documentamos de Facebook está probado; **ninguna llamada real se ha hecho** (sin credenciales ni red hacia la API) y las versiones/endpoints pueden haber cambiado
- status: NOT_RUN

### V-052 Publicación real en Instagram
- requirement: que el adaptador publique de verdad en la plataforma
- commit: 7c77d2c + cambios de esta sesión
- environment: sandbox (API simulada con `fakeFetch`)
- execution: tests de contrato con respuestas simuladas (formas de petición, clasificación FAILED/UNKNOWN, redacción de secretos, rotación de tokens)
- expected: —
- observed: el comportamiento ante las respuestas que documentamos de Instagram está probado; **ninguna llamada real se ha hecho** (sin credenciales ni red hacia la API) y las versiones/endpoints pueden haber cambiado
- status: NOT_RUN

### V-053 Publicación real en TikTok
- requirement: que el adaptador publique de verdad en la plataforma
- commit: 7c77d2c + cambios de esta sesión
- environment: sandbox (API simulada con `fakeFetch`)
- execution: tests de contrato con respuestas simuladas (formas de petición, clasificación FAILED/UNKNOWN, redacción de secretos, rotación de tokens)
- expected: —
- observed: el comportamiento ante las respuestas que documentamos de TikTok está probado; **ninguna llamada real se ha hecho** (sin credenciales ni red hacia la API) y las versiones/endpoints pueden haber cambiado
- status: NOT_RUN

### V-054 Publicación real en LinkedIn
- requirement: que el adaptador publique de verdad en la plataforma
- commit: 7c77d2c + cambios de esta sesión
- environment: sandbox (API simulada con `fakeFetch`)
- execution: tests de contrato con respuestas simuladas (formas de petición, clasificación FAILED/UNKNOWN, redacción de secretos, rotación de tokens)
- expected: —
- observed: el comportamiento ante las respuestas que documentamos de LinkedIn está probado; **ninguna llamada real se ha hecho** (sin credenciales ni red hacia la API) y las versiones/endpoints pueden haber cambiado
- status: NOT_RUN

### V-055 Publicación real en X
- requirement: que el adaptador publique de verdad en la plataforma
- commit: 7c77d2c + cambios de esta sesión
- environment: sandbox (API simulada con `fakeFetch`)
- execution: tests de contrato con respuestas simuladas (formas de petición, clasificación FAILED/UNKNOWN, redacción de secretos, rotación de tokens)
- expected: —
- observed: el comportamiento ante las respuestas que documentamos de X está probado; **ninguna llamada real se ha hecho** (sin credenciales ni red hacia la API) y las versiones/endpoints pueden haber cambiado
- status: NOT_RUN

### V-056 Firma S3/R2 (SigV4)
- requirement: subir el vídeo a un almacén S3/R2 con URL prefirmada para Instagram
- commit: 7c77d2c + cambios de esta sesión
- environment: sandbox
- execution: `npx vitest run packages/storage` contra el vector oficial de AWS (GET /test.txt, 86400 s)
- expected: firma `aeeed9bb…d404`
- observed: coincide; la subida contra un bucket real no se ha probado
- status: PASS

### V-057 Reconciliación y rotación de credenciales
- requirement: UNKNOWN con pista se resuelve sin republicar; los tokens rotados se guardan cifrados
- commit: 7c77d2c + cambios de esta sesión
- environment: sandbox con PostgreSQL 16 y Redis reales
- execution: `apps/workers/test/e2e.test.ts` (reconcile → PUBLISHED / FAILED / sigue UNKNOWN; sin almacén → FAILED limpio; borrado del vídeo temporal; token rotado cifrado y ausente del audit)
- expected: ninguna republicación
- observed: 20/20 en verde, incluida la concurrencia (dos reconciliaciones a la vez → una sola llamada a la plataforma) y la cuenta desactivada que cancela lo pendiente; la revisión de seguridad independiente halló y se corrigió un riesgo de doble publicación en reconcile
- status: PASS

### V-058 Panel de administración local
- requirement: panel `/admin` para revisar, aprobar, reconciliar y ver cuentas/auditoría sin exponer credenciales
- commit: cambios de esta sesión
- environment: sandbox (PostgreSQL 16 real, Chromium/Playwright)
- execution: `npx vitest run apps/api` (CSP sin `unsafe-inline`, sin `innerHTML`/`eval`, endpoints con API key, cuentas sin credenciales, vídeo con enlace firmado/caducable/Range y confinado a DATA_ROOT) + captura real del panel (login, resumen, activar cuenta, auditoría; 0 errores de consola)
- expected: —
- observed: 13/13 en verde; el flujo de aprobación de vídeo con un `.mp4` real en el navegador no se ha visto (el tab «Vídeos» solo se probó vía API)
- status: PASS

### V-059 Instalador de Windows (install/update/uninstall)
- requirement: instalar, actualizar y desinstalar sin riesgo para datos ni para n8n
- commit: cambios de esta sesión
- environment: sandbox con PowerShell 7 en Linux (no Windows 11, no PowerShell 5.1)
- execution: análisis de sintaxis + `-DryRun` de los tres scripts, salvaguardas de uninstall (sin confirmar no borra; ruta `/` y carpeta sin estructura rechazadas), `tests/scripts.test.ts` (BOM, sin sintaxis de PS7)
- expected: —
- observed: la lógica y las salvaguardas funcionan en dry-run; **nunca se ejecutó de verdad** (winget, Docker Desktop, `docker compose`, pg_dump) ni en Windows PowerShell 5.1
- status: NOT_RUN

### V-060 `render:test` (HyperFrames + FFmpeg sin IA ni voz)
- requirement: poder aislar el render en el equipo del usuario
- commit: cambios de esta sesión
- environment: sandbox (Chromium del sandbox)
- execution: `node node_modules/tsx/dist/cli.mjs apps/cli/src/main.ts render:test`
- expected: vídeo 1080x1920 válido
- observed: 2 escenas, lint 0 errores, vídeo 1080x1920 de 9,0 s en 55 s; `ai:test` y `tts:test` no se han ejecutado (necesitan Ollama real / servicio de Microsoft)
- status: PASS

### V-061 Pruebas por pieza en Windows real
- requirement: render, voz, IA e imágenes funcionan en el equipo del usuario
- commit: 9369d3f..HEAD
- environment: Windows del usuario (RTX 5060 Ti, Ollama qwen2.5:14b, contexto 8192)
- execution: `render:test`, `tts:test`, `ai:test`, `images:test "city street"` (salida pegada por el usuario)
- expected: todas OK
- observed: render 1080x1920 9,0 s en 67 s (lint 0 errores); Edge TTS real con **tiempos por palabra** (22 segmentos, 10,2 s); qwen2.5:14b en 57 s eligió dirección teal/calm/waves y escenas place, stat, stat con 3 hechos verificados y 0 descartados; Openverse real devolvió una foto CC0/PD con crédito
- status: USER_REPORTED

### V-062 Oficio del guion en el prompt (referentes de guion y periodismo)
- requirement: guiones mejor escritos (economía, gancho, tres tiempos, detalle concreto, rigor, tono neutral) sin perder la veracidad
- commit: cambios de esta sesión
- environment: sandbox (Ollama simulado)
- execution: `npx vitest run packages/ai` (el prompt contiene el oficio y mantiene las reglas de literalidad)
- expected: guiones de 55-90 palabras, reescritos, sin copiar el artículo; escenas sin repetir layout seguido
- observed: el prompt está probado; **el efecto en la calidad con qwen2.5:14b NO se ha medido** (usa `ai:test`)
- status: NOT_RUN

### V-063 Velocidad del análisis de la IA (objetivo: 3× menos que ~28 s)
- requirement: reducir el tiempo de `analyzeArticle` con qwen2.5:14b manteniendo la calidad
- commit: cambios de esta sesión
- environment: sandbox (Ollama simulado); referencia real: 28-30 s en el equipo del usuario (RTX 5060 Ti, ctx 8192) — USER_REPORTED
- execution: tests de `packages/ai`; cambios: salida más corta (sin `summary`, sin `sourceUrl` por hecho, 2-3 hechos breves, descripción ≤ 200, ≤ 5 hashtags, 3-5 escenas), `keep_alive` 30 min, `num_predict` 1600, y `ai:test` imprime los tiempos reales de Ollama (carga, prompt, tokens/s)
- expected: ≈ 2× menos solo por la salida; 3× no está garantizado
- observed: medido por el usuario tras la 1.ª tanda: carga en frío 35 s (la 1.ª llamada), luego prompt 2257 tok en 63 ms (caché), **salida 905-916 tok a 37-39 tok/s = 23-25 s**; el tiempo es casi todo generación de salida (USER_REPORTED). 2.ª tanda (JSON minificado, hechos como strings, sin topic/language/relevance, descripción ≤ 120): tests OK, efecto real: salida 711-847 tok a ~40 tok/s = 17,9-21,4 s por llamada (-20 % de tokens), PERO `ai:test` tardó 35,8 y 38,8 s en total: **hubo un reintento** (2 llamadas) por fallo de formato; causa por confirmar (USER_REPORTED). Además un guion salió con «empezarún/tendrún» (glitch de tildes; sospecha de KV cache q8_0 o JSON minificado, sin confirmar)
- status: NOT_RUN

### V-064 Configuración de Ollama en el equipo del usuario (log)
- requirement: saber si el modelo corre bien en la GPU
- commit: n/a
- environment: Windows del usuario, `server.log` de Ollama (extracto pegado por el usuario)
- execution: lectura del extracto del log
- expected: —
- observed: 49/49 capas en GPU (CUDA0, 8148 MiB), contexto 8192, flash attention activo, KV cache f16 (tras quitar q8_0), caché de prompt funcionando (prompts de ~3000 tok reutilizan ~2900 en caché). La causa de los reintentos (2.ª llamada = tiempo doble) NO era Ollama: `dataPoints.excerpt` ausente y claves extra en `items` (p. ej. `unit`) rechazadas por validación estricta
- status: USER_REPORTED

### V-065 Modo rápido de la IA (AI_MODE=fast)
- requirement: análisis ≈ 10× más rápido que los ~28 s iniciales sin perder verificación
- commit: cambios de esta sesión
- environment: sandbox (Ollama simulado); referencia real: modo `full` tras las optimizaciones = 12,7-14,2 s, 508-522 tok de salida (USER_REPORTED)
- execution: `npx vitest run packages/ai` (fast.test.ts) — el modelo solo escribe el guion en texto plano (~110 tok, num_predict 260, sin JSON); título, descripción, hashtags, categoría, lugar, hechos, cifras, escenas, consultas de imágenes, urgencia y revisión (5W) los calcula el código y pasan por `verify()`
- expected: ≈ 3-4 s (110 tok / ~40 tok/s + prompt corto)
- observed: medido por el usuario en `ai:test`: **2,3-2,9 s** (salida 98-112 tok a ~43 tok/s, prompt 410 tok), ~10× menos que los 28 s iniciales (USER_REPORTED). Una de tres ejecuciones inventó «la medida busca mejorar la movilidad sostenible» (no está en la fuente) y NO se marcó: se añadió `poorlyGrounded` (frases con pocas palabras de contenido respaldadas por la fuente → revisión humana). Límites: categoría/lugar/etiquetas por heurística, citas solo con comillas, la detección de invenciones es aproximada (no sustituye la revisión humana)
- status: USER_REPORTED

### V-066 Velocidad del render (workers, calidad, fps)
- requirement: acelerar `render:test` (vídeo de 9 s, 1080x1920; 55-67 s al principio)
- commit: cambios de esta sesión
- environment: sandbox (4 núcleos, sin GPU, Chrome por software); referencia real: 67 s en el equipo del usuario con `-w 1` (USER_REPORTED)
- execution: HyperFrames 0.10.10 directamente, mismo proyecto: `-w 1` 50,2 s · `-w auto` 32,3 · `-w 4` 28,0 · `-w 4 -q draft` 21,2 · `-w 4 -f 24` 22,6 · `-w 4 -q draft -f 24` 17,7 s. `render:test` con los nuevos valores por defecto (auto, draft, 24 fps): 24,4 s (antes 55). Calidad: SSIM 0,990 y PSNR 44,8 dB de `draft` frente a `looks` (indistinguibles a la vista en la comparación de un fotograma)
- expected: sin límite conocido; hay ≈ 5,6 s fijos (arranque de Chrome, carga, ffmpeg) y ≈ 1,4 s por segundo de vídeo
- observed: en el equipo del usuario (i7-9700K, Windows): `render:test` 67 → **35,9-39,5 s** de render (1,8×; el total 37,5-45,9 s incluía ~6 s de linter, ahora omitido en modo rápido) (USER_REPORTED). En el sandbox `render:bench`: 1 worker 40,0 s · 2 → 23,9 · 4 → 19,5 · 6 → 20,7 · **auto de HyperFrames 26,9 (peor que 4)** → por eso `auto` ahora es min(4, hilos); GPU de Chrome/NVENC sin ganancia aquí (sin GPU). ≈ 2,3× en el sandbox; **el efecto en el equipo del usuario (8 núcleos, RTX 5060 Ti) NO se ha medido**; `--gpu` (NVENC) y `--browser-gpu` NO se han probado. 50× es inalcanzable con este motor (captura por fotograma en Chrome)
- status: PASS

### V-067 FFmpeg viejo en el PATH del equipo del usuario
- requirement: entender por qué el render va a ~30 s en un i7-9700K frente a ~19 s en un sandbox de 4 núcleos
- commit: cambios de esta sesión
- environment: Windows del usuario (salida de `hyperframes doctor` pegada por el usuario)
- execution: lectura del diagnóstico + del código de HyperFrames 0.10.10
- expected: —
- observed: HyperFrames usa **ffmpeg 4.2.3 de ImageMagick** (el ffmpeg que trae ImageMagick, primero en el PATH) mientras ffprobe es 9.0.2 (winget). HyperFrames documenta que sin un ffmpeg con filtro `psnr` desactiva su «captura rápida» y recurre a capturas por pantallazo. Causa probable, NO confirmada; en el equipo del usuario también: GPU 4-10 % en el render (no es el límite), 2-6 workers sin mejora, Node v26.0.0 (versión no probada), chrome-headless-shell. Cambios: `HYPERFRAMES_FFMPEG_PATH` se fija desde `FFMPEG_PATH` si es una ruta completa, `cms doctor` avisa de FFmpeg < 5, `render:test --verbose` muestra los mensajes del motor. Corregido también un fallo mío: el «auto = min(4, hilos)» no se había aplicado de verdad (HyperFrames usaba su propio auto)
- status: USER_REPORTED

### V-068 Subida a HyperFrames 0.10.12 y Node 26 (decisión del usuario)
- requirement: usar la versión más reciente de HyperFrames y Node 26 en todo el proyecto
- commit: cambios de esta sesión (hyperframes 0.10.12)
- environment: sandbox con Node 26.14.0 (paquete `node` de npm) + PostgreSQL 16 y Redis reales
- execution: `npm install` con `hyperframes@0.10.12`, `@types/node@^26`, `engines.node >=26`, CI en Node 26; `tsc` y `vitest run` completos con `RUN_RENDER_TESTS=1` (render real de HyperFrames dentro del e2e) bajo Node 26.14; `render:test` en 0.10.12
- expected: sin regresiones en lint, render ni validación FFprobe
- observed: 206 de 207 tests en verde; el único fallo era la guarda de versión fijada (esperaba 0.10.10; actualizada a propósito). `render:test` 19,3 s (igual que en 0.10.10), lint 0 errores. **Reevaluación del resto de entradas V-001…V-067**: las medidas de velocidad y calidad hechas con 0.10.10 no se repitieron salvo el render; el entorno real del usuario (Node 26.0.0 en Windows) NO se ha probado con 0.10.12
- status: PASS

### V-069 Viabilidad de un renderizador nativo en Rust
- requirement: saber cuánto se ganaría sustituyendo Chrome/HyperFrames por un compositor nativo (tiny-skia + resvg + rayon, fotogramas por tubería a ffmpeg)
- commit: cambios de esta sesión (`native/render-spike`)
- environment: sandbox Linux, 4 núcleos, sin GPU, Rust 1.97, ffmpeg 6.1 (libx264)
- execution: escena representativa a 1080x1920, 24 fps, 9 s (fondo con manchas animadas, tarjeta, icono Phosphor SVG, 3 textos con entrada escalonada). Comparado con HyperFrames 0.10.12 `-w 4 -q draft -f 24` en el mismo sandbox (19-20 s)
- expected: —
- observed: **versión ingenua (un hilo, degradados a resolución completa): 46 ms/fotograma, 12,0 s en total.** Con fondo a 1/4 de resolución + un escalado bilineal y fotogramas en paralelo (rayon): **27,5 ms/fotograma, 6,2 s total con x264 veryfast; 4,9 s con ultrafast** (≈ 3-4× más rápido que HyperFrames aquí). Suelo de la codificación con fotogramas estáticos: 1,6-2,2 s. El resultado visual es correcto (fondo, icono, texto nítido). Límites: el spike es UNA escena sin bordes redondeados, transiciones ni subtítulos por palabra; el ffmpeg compite por los mismos 4 núcleos; **no medido en el equipo del usuario**. ×100 es inalcanzable: el codificador de vídeo fija un suelo de ~2-5 s (con NVENC, ~1 s)
- status: PASS

### V-070 Motor de render nativo (Rust) frente a HyperFrames
- requirement: render mucho más rápido sin perder el diseño (animaciones incluidas)
- commit: cambios de esta sesión (`native/cms-render`, `packages/renderer/src/native.ts`)
- environment: sandbox Linux, 4 núcleos, sin GPU, Rust 1.97, ffmpeg 6.1; HyperFrames 0.10.12 para la referencia
- execution: 6 composiciones (A-F) que cubren los 14 layouts, los 6 fondos, las 4 transiciones, subtítulos con palabra activa, gráfico/cifra con compresión del escenario, insignia «última hora», chip de lugar; instantáneas de HyperFrames y del nativo en 5 instantes cada una, comparadas con SSIM (a 540 px) y a ojo (pares lado a lado); cronometraje con `render:test`
- expected: —
- observed: **paridad visual buena, no idéntica**: SSIM 0,79-0,89 (el tope lo marcan la tipografía —Inter incrustada frente a la del sistema— y el antialiasing). Diferencias vistas: subtítulos/etiquetas que saltan de línea distinto, trazo de las flechas por revelado, banner de alerta con degradado en vez de franjas, comparación con valores largos ajustada. Velocidad: coste por fotograma 23-48 ms de CPU tras optimizar (antes 60-90 ms); **`render:test` 5,5 s con el nativo frente a 19-24 s con HyperFrames (≈ 4×)** en este sandbox; el codificador x264 comparte los 4 núcleos con el dibujo. Pruebas: 7 de Rust (curvas, evaluación de tweens, colores, desenfoque, formato de cifras), e2e con motor simulado (uso, caída a HyperFrames, modo `native` sin caída). **CI de GitHub (windows-latest y ubuntu-latest): `cargo test` y `cargo build --release` en verde y binarios publicados en la pre-versión `native-latest` (cms-render-win-x64.exe 7,2 MB)**. **No medido**: ejecución del binario de Windows en el equipo del usuario, NVENC, descarga/instalación por `install.ps1`
- status: PASS

### V-071 GIPHY (sticker animado opcional)
- requirement: insertar un sticker/meme animado en el vídeo como «guinda», dentro de los límites de la API (100 llamadas/hora) y de las reglas del proyecto
- commit: cambios de esta sesión
- environment: sandbox (sin `GIPHY_API_KEY` ni salida a api.giphy.com)
- execution: tests con respuestas simuladas (`packages/media-search/test/giphy.test.ts`: búsqueda, clasificación, clave nunca en errores, 429/403, presupuesto, descarga solo de giphy.com con firma GIF/tamaño/SSRF; palabras de búsqueda genéricas), e2e del worker (opcional, solo con motor nativo, atribución, ficha en `article_visuals`, fallo ignorado) y reproducción real de un GIF animado en el motor nativo (captura)
- expected: —
- observed: la lógica y el dibujo del GIF están probados; **ninguna llamada real a GIPHY** (la clave está en el equipo del usuario) y el contenido real puede incluir personas o marcas (mitigación: apagado por defecto, rating g, stickers, palabras genéricas, atribución, aprobación humana del vídeo). Comprobación en el equipo del usuario: `npm run cms -- giphy:test`
- status: NOT_RUN

### V-072 Recursos de retención (master class de vídeos virales)
- requirement: aplicar al vídeo las claves de retención de TikTok/Reels (gancho en 3 s, ritmo/cortes, subtítulos dinámicos, llamada a la acción) sin traicionar la regla de veracidad del proyecto
- commit: cambios de esta sesión
- environment: sandbox (motor nativo, ffmpeg 6.1)
- execution: tests de plan (`packages/renderer/test/native.test.ts`), render real de un vídeo de 15 s con todos los recursos + capturas (gancho a 0,3/0,9/1,6 s, tarjeta final a 14 s) + medición de volumen
- expected: —
- observed: gancho cinético de 2,7 s (frase de apertura a gran tamaño, palabra a palabra, cifra resaltada), zoom punch del fondo en cada cambio de escena y cada ~2,6 s, 6 efectos de sonido sintéticos (whoosh/pop/hit; −13 dB bajo la voz; vídeo de 15 s con audio AAC correcto), tarjeta final con pregunta localizada (es/ca/en, por categoría) y «guárdalo · compártelo». Prompt: primera frase ≤ 14 palabras con lo más llamativo y verificable, remate que la resuelve. **Decisión de diseño**: NO se aplica la «indignación/opinión polarizante» de la master class (choca con la neutralidad y la veracidad). Subtítulos palabra a palabra ya existían. **No medido**: su efecto real en retención/alcance (depende del algoritmo y de la audiencia; hace falta comparar métricas reales de plataformas), series «parte 2», selección de temas por interés general y publicación a la hora pico quedan fuera
- status: PASS

### V-073 Motor nativo en el equipo del usuario (Windows, i7-9700K, RTX 5060 Ti)
- requirement: confirmar la velocidad real del motor nativo y del instalador
- commit: 7a0d3c1..HEAD
- environment: Windows del usuario (salida pegada por el usuario)
- execution: `install.ps1` (descarga del binario del CI), `render:test`, `render:bench`
- expected: —
- observed: la 1.ª descarga falló por un fallo mío (el `.sha256` llega como bytes y se comparaba el primer byte: «esperado 51»); corregido; la 2.ª instalación descargó y verificó `native\bin\cms-render.exe`. **`render:test` nativo: 4,1 s** (x264, 24 fps; vídeo de 9 s) frente a **24,6-26,6 s de HyperFrames (el mejor)**, ≈ 6×; nativo con NVENC 4,0 s (igual: el cuello de botella no es el codificador, es el dibujo de fotogramas en CPU). Tras ello: tubería a ffmpeg en YUV420 (1,5 B/píxel en vez de 4) y escritura en un hilo aparte solapada con el dibujo: −21 % en el sandbox (11,5 → 9,1 s en un vídeo de 15 s con todos los recursos de retención); **sin re-medir en el equipo del usuario**
- status: USER_REPORTED

### V-074 Primera prueba completa con el motor nativo (feedback del usuario) y ajustes
- requirement: flujo noticia → guion → voz → vídeo nativo → aprobación en el equipo real
- commit: cambios de esta sesión
- environment: Windows del usuario (logs y salida de `dev.ps1` pegados por el usuario); ajustes verificados en el sandbox
- execution: `dev.ps1` completo con qwen2.5:14b, Edge TTS y motor nativo
- expected: —
- observed: funcionó de extremo a extremo (`engine: native`, 6 escenas, render de 19 s incluidos TTS/imágenes, 6 subtítulos con tiempos por palabra, gráfico de barras, foto de Openverse). Feedback: tiempo aceptable (la IA podría ir más rápido: la 1.ª noticia paga la carga en frío del modelo, ≈ 35 s → ahora se precarga al arrancar los workers), animaciones/transiciones/sonido correctos, **legibilidad: pedido un velo de cristal esmerilado oscuro a pantalla completa sobre la foto** (hecho: foto desenfocada σ=6 una sola vez al cargar + sombreado más oscuro cuando hay foto; sin coste por fotograma), GIPHY no se vio (estaba apagado: `GIPHY_ENABLED=false` y clave vacía; es lo esperado), falsa alarma de «frase poco respaldada» con «la concejala… anunció la medida» (mínimo subido a 4 palabras de contenido), Openverse devolvía SVG (ahora se descartan antes de descargar), y `dev.ps1` con 3 terminales era incómodo → una sola terminal (`cms dev`). Pendiente de comprobar por el usuario: el nuevo velo con una foto real, `giphy:test`
- status: USER_REPORTED

### V-075 Noticias reales por URL o por tema, y terminal con progreso
- requirement: poder ejecutar el flujo con una noticia real (URL, texto propio o un tema) sin el ejemplo predefinido; cabecera ASCII e indicador de progreso en `dev`
- commit: cambios de esta sesión
- environment: sandbox (sin salida a Bing ni a editores reales)
- execution: tests con HTML/RSS de ejemplo (`packages/media-search/test/article.test.ts`: extracción de título/idioma/párrafos, JSON-LD, SSRF y redirecciones revalidadas, entidades, búsqueda RSS con descarte de enlaces no https/privados); `cms dev` y `article:add --text` ejecutados en el sandbox (menú, banner, cancelar, salir)
- expected: —
- observed: (actualizado tras el uso real) la búsqueda por tema devuelve titulares, pero **la lectura de las páginas falla con 403 o sin texto extraíble** (bloqueo de bots / muros de pago, USER_REPORTED). Decisión: NO se elude (sería saltarse la decisión del editor); en su lugar se usa lo que ofrece el RSS: texto completo del feed (`content:encoded`) > página > resumen del titular como **fuente limitada** (aviso y revisión humana obligatoria), lectura directa de feeds RSS/Atom de medios, y archivo .txt propio. Pruebas con fixtures; la lógica original: **ninguna descarga real**: la extracción por regex puede fallar en webs con muro de pago, contenido dinámico o maquetación atípica (el error sugiere `--text`/`--file`), y la búsqueda por tema depende de que Bing Noticias siga ofreciendo el RSS y la URL real en el parámetro `url`. El spinner y el degradado del banner solo se ven en una terminal real (en el sandbox no hay TTY). Pendiente de comprobar por el usuario
- status: NOT_RUN

### V-076 Catálogo de feeds RSS (awesome-rss-feeds)
- requirement: tener catalogada toda la lista de feeds de awesome-rss-feeds para elegir fuentes por país, tema, categoría e idioma
- commit: cambios de esta sesión
- environment: sandbox (clon del repositorio, licencia CC0 1.0; sin salida a Internet hacia los medios)
- execution: `tools/build-feed-catalog.ts` sobre los 66 OPML (25 países + 41 temas) → 834 feeds únicos (256 países, 578 temas, 112 no aptos para noticias, 145 en http); tests de catálogo (unicidad, filtros, ocultado de temas no noticiosos, OPML, `checkFeeds` con respuestas simuladas); comandos `feeds:groups|list|export` ejecutados; `feeds:check` ejecutado: 0/6 por falta de DNS en el sandbox
- expected: —
- observed: el catálogo y sus consultas funcionan; **no se ha verificado cuántos feeds siguen vivos** ni cuántos traen texto completo (hay que ejecutar `feeds:check` en el equipo del usuario); la clasificación por categoría de los temas es nuestra (mapa en la herramienta) y el idioma de los feeds temáticos se asume inglés
- status: NOT_RUN

### V-077 Atlas Feed (cotejo e importación opcional)
- requirement: revisar https://atlasfeed.saynete.com y cotejarlo con nuestro catálogo
- commit: cambios de esta sesión
- environment: sandbox con el host permitido por el usuario (`update_environment`: atlasfeed.saynete.com)
- execution: lectura de la página, del cargador JS y de los XML (`atlas_des_flux_rss_ang_english_moteur_{1,2,3}.xml`); análisis con Python; tests del importador con XML de ejemplo
- expected: —
- observed: 8 892 feeds únicos (el tercer archivo viene vacío); campos nom/adr/sit/cat/cas/pay/con/reg/tag; solo 82 URL en común con nuestro catálogo (10 %), 3 372 con dominio compartido; ≈ 130 hispanos (21 España); **ninguna licencia declarada** → no se redistribuye: importador opcional a la carpeta de datos del usuario (3 peticiones, pausa de 2 s), sin entradas a red interna. Edición francesa (`atlasflux.saynete.com`) no leída (host no permitido). El importador NO se ha ejecutado contra el sitio real
- status: NOT_RUN

### V-078 Feeds → n8n (Docker) → Media Factory
- requirement: todo el catálogo de RSS reflejado en un workflow de n8n en Docker que alimente el pipeline local (Ollama, cms-render)
- commit: cambios de esta sesión
- environment: sandbox con PostgreSQL 16 real; SIN Docker ni n8n
- execution: `npx vitest run` (API: catálogo, suscripciones validadas y auditadas con URL https, ingesta con HTML→texto y límite por hora 429; `tests/n8n.test.ts`: estructura del workflow, nodos permitidos, sin secretos, y **ejecución del código real de «Normalizar y limitar» con entradas simuladas**; endurecimiento del compose; SSRF de URL de feeds)
- expected: —
- observed: la lógica propia está probada; **el JSON del workflow y el compose NO se han importado/levantado en un n8n real** (tipos/versiones de nodos de n8n 1.x pueden pedir ajustes; la imagen `latest` no está fijada; el arranque y `import:workflow` están sin probar); acceso del contenedor a la API en Windows (`API_HOST`, firewall) sin probar
- status: NOT_RUN

### V-079 Análisis lineal de entradas hostiles y límites de decodificación
- requirement: ningún HTML/RSS/XML hostil puede agotar la CPU; imágenes y GIF hostiles no pueden agotar la memoria del renderizador
- commit: cambios de esta sesión
- environment: sandbox Linux, Node 26, Rust estable
- execution: `/tmp/redos.mts` antes (agotó 300 s: O(n²)) y después del escáner lineal `packages/media-search/src/scan.ts`; `npx vitest run packages/media-search`; `cargo test --release` en native/cms-render
- expected: entradas de 2-8 MB sin cerrar en < 1,5 s; tests existentes intactos
- observed: HTML 74-135 ms, RSS 11 ms, Atlas 21 ms; 41 tests de media-search en verde (6 de ellos con límite de tiempo); 7 tests de Rust en verde con los límites (imagen ≤ 8192 px y 256 MiB; GIF ≤ 2048 px y 192 MiB). La atestación de procedencia (`attest-build-provenance`) está en el workflow pero NO se ha ejecutado (solo corre en GitHub Actions). Limitación conocida: la validación anti-SSRF resuelve el DNS antes de conectar (riesgo residual de DNS rebinding).
- status: PASS

### V-080 Validación editorial laxa (avisos vs bloqueos)
- requirement: la IA no debe pedir revisión por falta de «lugar» en contenido genérico (p. ej. «10 consejos para apps iOS»); solo lo grave bloquea
- commit: cambios de esta sesión
- environment: sandbox, Ollama simulado (mocks); NO se probó con un modelo real
- execution: `npx vitest run` (ai.test, fast.test): guía sin lugar → sin aviso; noticia sin lugar → aviso `notes`; 1 frase dudosa → aviso, 2+ → bloqueo; cifra inventada → bloqueo; fuente < 120 car. → bloqueo, < 300 → aviso
- expected: `needsHumanReview` solo por cifras inventadas, sensibilidad, varias frases sin respaldo o fuente mínima
- observed: 257 tests en verde; el campo nuevo `notes` se muestra en `dev` como «ℹ». Falta ver el comportamiento con qwen real y el modo `full`
- status: PASS

### V-081 Variedad de imágenes y proveedor Pixabay
- requirement: la foto no debe ser siempre la misma; segunda fuente estilo Openverse (Pixabay) con atribución, caché de 24 h y límite 100/60 s
- commit: cambios de esta sesión
- environment: sandbox sin Internet hacia Pixabay (fetch simulado); SIN clave real
- execution: `npx vitest run packages/media-search` (pixabay.test): conversión de hits, caché 24 h (1 petición para 2 búsquedas; expira a las 25 h), sin clave no hace nada, el error no filtra la clave, Remaining=0 bloquea nuevas peticiones, la semilla (id del artículo) reparte la elección (> 2 fotos distintas con 8 semillas); consulta por palabras del titular (`topicQuery`)
- expected: —
- observed: lógica PASS con mocks. **NO verificado contra la API real de Pixabay** (formato de respuesta tomado de su documentación). **Vídeo de fondo de Pixabay NO implementado**: requiere convertir el clip a secuencia de fotogramas para el nodo nativo; queda como trabajo pendiente. Crédito «Pixabay · autor» en el vídeo y en `article_visuals`.
- status: NOT_RUN

### V-082 Idioma de publicación (CONTENT_LANGUAGE) y traducción con Ollama
- requirement: la fuente en otro idioma se traduce al idioma ISO configurado en `.env`, que es el predeterminado de las publicaciones
- commit: cambios de esta sesión
- environment: sandbox, Ollama simulado; NO se probó la calidad de traducción con un modelo real
- execution: `npx vitest run packages/ai packages/config` (fast.test): prompt con «español (es)» y «TRADÚCELO», `analysis.language=es` (la voz y las etiquetas lo siguen), título = primera frase del guion, sin escena de cita, sin comprobación léxica, «4.5»≈«4,5» no cuenta como cifra inventada; sin traducción si la fuente ya está en el idioma
- expected: —
- observed: lógica PASS con mocks. La calidad real depende del modelo (qwen2.5:14b probado antes solo en español). Los hashtags de categoría siguen en español. Código ISO validado por regex de 2 letras (los nombres se obtienen con `Intl.DisplayNames`).
- status: NOT_RUN

### V-083 Contraste de iconos y elementos sobre foto
- requirement: el velo detrás de los subtítulos también debe dar contraste a iconos y demás elementos superpuestos
- commit: cambios de esta sesión
- environment: sandbox Linux, `cms-render` compilado, fondo de prueba `testsrc2` (barras saturadas, peor caso)
- execution: plan con foto → `cms-render --snap 3` y revisión visual de la captura; `npx vitest run packages/renderer`
- expected: icono, texto y placa legibles sobre cualquier foto
- observed: velo central 0,26 → 0,42 y «escenario» elíptico oscuro bajo los iconos (1 nodo estático, sin coste por fotograma); icono amarillo, placa y subtítulos legibles sobre el peor fondo. No se midió la relación de contraste numéricamente (3:1/4,5:1 son objetivo de diseño, no una medición).
- status: PASS

### V-084 `dev`: pantalla de posición fija, tablas ASCII y pista SPREAD
- requirement: `dev.ps1` compacto y estructurado; cabecera con título, licencia y creador; progreso de arranque con modo y URLs; menú sin scroll; tabla ASCII para elegir feed; acciones s/N legibles; SPREAD como concepto visual en cada decisión
- commit: cambios de esta sesión
- environment: sandbox Linux, tmux 100×30 y 80×24, PostgreSQL y Redis reales, SIN Ollama; NO se ejecutó en Windows (PowerShell 5.1/Windows Terminal)
- execution: `npx vitest run apps/cli` (11 tests: tablas alineadas en 60/80/120 columnas, recorte sin romper colores, pista SPREAD, cabecera ≤ 80 columnas con licencia y creador, el fotograma mide SIEMPRE filas×columnas); sesión real en tmux: arranque, menú, `f` → «Spain»/«ireland» → tabla de feeds con columna Idioma (`es→en` marca traducción), Esc, búsqueda sin resultados + tecla, `q` (salida limpia, sin procesos huérfanos)
- expected: —
- observed: PASS en Linux/tmux. Se corrigió un fallo real: «texto + Enter» llegando en un solo bloque no enviaba la línea (ahora se procesa tecla a tecla). NO probado: flujo completo guion→vídeo→aprobación en la pantalla nueva (necesita Ollama), ni la aparición de los iconos Unicode en la consola clásica de Windows (cae a ASCII si no hay Windows Terminal).
- status: NOT_RUN

### V-085 Todo en 1: Dockerfile + docker-compose.full.yml
- requirement: un solo `docker compose` con PostgreSQL, Redis, API, workers (cms-render, FFmpeg, Edge TTS) y n8n con el workflow importado, sin fugas
- commit: cambios de esta sesión
- environment: sandbox SIN Docker, SIN n8n
- execution: `tests/n8n.test.ts` (solo loopback en los puertos, no-new-privileges, cap_drop ALL, read_only, sin secretos, workflow hacia http://api:3100, `USER node`, `.dockerignore` excluye `.env`); el YAML se parsea con PyYAML
- expected: —
- observed: **la imagen NO se construyó y el compose NO se levantó**: es configuración revisada, no probada. Riesgos conocidos: imagen `node:26-bookworm-slim` y `n8n:latest` sin fijar; `read_only` puede requerir más `tmpfs` (caché de tsx); `host.docker.internal` en Linux depende de `host-gateway`; la credencial de n8n hay que crearla a mano.
- observed (usuario, Windows + Docker Desktop, `up -d --build`): la imagen SE CONSTRUYE y el stack arranca: api/postgres/redis `healthy`, migrate `Exited (0)`, n8n y workers `Up`, puertos solo en 127.0.0.1. Resultado comunicado por el usuario, no reproducido aquí. SIN comprobar todavía: logs de workers, importación del workflow, credencial de n8n y un render real dentro del contenedor.
- status: USER_REPORTED

### V-086 /admin: Panorama 360° con analítica por plataforma
- requirement: panel de gestión 360° con analítica de canales y rendimiento por plataforma, en estilo propio
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL 16 real con 40 noticias sembradas, Chromium (Playwright) a 1200 px
- execution: `npx vitest run apps/api/test/admin.test.ts` (endpoint `/v1/admin/analytics`: exige API key, serie de N días acotada a 90, sin secretos; el JS sigue sin innerHTML/eval y la CSP estricta no cambia); captura visual del panel real
- expected: —
- observed: KPIs, embudo SPREAD (S-P-R-E-D), «Requiere tu atención», tarjeta por plataforma (anillo de éxito, estados, tiempo noticia→publicación, última), actividad de 14 días, fuentes, categorías/idiomas y errores frecuentes renderizan sin errores de consola. Limitación: son métricas de NUESTRO pipeline; vistas/me gusta por red social NO se consultan (haría falta la API de analítica de cada plataforma). No se revisó en móvil ni en modo oscuro (hay CSS responsive y variables de tema, sin comprobar).
- status: PASS

### V-087 `dev` detecta una API ajena con otra API_KEY
- requirement: si el puerto lo ocupa otra API (p. ej. el stack Docker), `dev` no debe fallar con «unauthorized» a cada paso
- commit: cambios de esta sesión
- environment: sandbox, API real en el puerto 3918 con una clave y `dev` con otra
- execution: `dev` con claves distintas
- expected: parada inmediata con explicación
- observed: sale con código 1 y el mensaje (parar el stack Docker, cambiar `API_PORT`, o usar `/admin` con la clave de `docker.env`). Origen del problema: informe del usuario con el stack Docker en el mismo puerto 3100 (síntoma `/v1/articles: unauthorized`).
- status: PASS

### V-088 Validación de calidad de los feeds (nota A/B/C/X)
- requirement: saber cuáles de los feeds del catálogo sirven realmente
- commit: cambios de esta sesión
- environment: sandbox SIN salida a Internet (`curl` a feeds.bbci.co.uk devuelve 000)
- execution: `npx vitest run packages/media-search apps/cli` (gradeFeed con los cuatro casos; checkFeeds sigue pasando sus tests con fetch simulado); `tsc`
- expected: —
- observed: la herramienta (`feeds:check --limit all --out`, `feeds:subscribe --report --grade`) funciona con datos simulados. **La validación REAL de los ≈ 830 feeds NO se ha ejecutado**: aquí no hay red; el resultado depende de tu conexión y del día. Umbrales A/B/C (5 entradas, 30/90 días, texto completo ≥ 50 %) son criterio de diseño, no medición.
- observed (usuario, Windows, `feeds:check --limit all`): 722 feeds de noticias → A 109, B 309, C 80, X 224 (403: 38, 404: 34, 429: 32, demasiado grande: 27, fetch failed: 23, no RSS: 22, sin entradas: 20, no pública: 10, http tras redirección: 8). Informe del usuario, no reproducido aquí. Tras verlo se corrigió: 429 (espaciado por host + 1 reintento), lectura parcial de feeds enormes (y tope real en streaming en `get`), ventana de detección de RSS a 8 KB y mensajes para HTML/redirección http. NO se ha vuelto a validar con esos cambios.
- status: USER_REPORTED

### V-089 Catálogo filtrado a los feeds utilizables (+ validación profunda del texto)
- requirement: tras el check, el catálogo debe quedarse solo con los feeds que responden y cuyo texto se puede tratar
- commit: cambios de esta sesión
- environment: sandbox sin Internet; fetch simulado
- execution: `npx vitest run packages/media-search apps/cli` (61 tests): `saveHealth` + `isUsable`/`listFeeds({onlyUsable})` con tu validación sobre la incluida, sin validar fuera salvo `unchecked`; `deep`: web legible → B (text=page), web 403 + resumen corto → C; `tsc`
- expected: —
- observed: lógica PASS con mocks. NO ejecutado el `--deep` real ni con Atlas: el coste de red (una lectura extra por feed) y qué porcentaje de feeds B sobrevive es desconocido hasta que lo ejecutes. Efecto lateral a tener en cuenta: tras un check, `dev` solo mostrará feeds A/B validados.
- status: NOT_RUN

### V-090 `dev`: feeds suscritos marcados (★) y vista «Mis feeds»
- requirement: que los feeds suscritos aparezcan en `dev.ps1`
- commit: cambios de esta sesión
- environment: sandbox Linux, tmux 100×28, API y PostgreSQL reales; 1 feed suscrito por PUT a `/v1/feeds/subscriptions`
- execution: sesión real de `dev`: tecla `m` (tabla con 1 feed ★) y tecla `f` + «Spain» (7 feeds A/B, el suscrito primero con ★)
- expected: —
- observed: PASS. No probado en Windows ni el paso siguiente (leer titulares del feed y crear el vídeo, que necesita red y Ollama).
- status: PASS

### V-091 `dev`: tabla catalogada de países/temas y «Mi propio texto»
- requirement: el catálogo se elige en una tabla ASCII catalogada; poder poner texto propio para el vídeo
- commit: cambios de esta sesión
- environment: sandbox Linux, tmux 100×30, API y PostgreSQL reales; SIN Ollama
- execution: sesión real de `dev`: `f` → tabla de 57 grupos (Tipo, País/tema, Feeds, A) con paginación 1/8; `t` → título, pegado de 3 líneas con una vacía (bracketed por tmux), «.» + Enter, idioma → pantalla de confirmación con 176 caracteres; `npx vitest run` (test de rendimiento: filtrar los 57 grupos < 1,5 s)
- expected: —
- observed: PASS. Un bug propio detectado y corregido en esta prueba: la validación se releía del disco por cada feed y grupo (la tabla se quedaba procesando); ahora está cacheada. NO probado: el guion y el vídeo desde un texto propio (necesita Ollama), ni en Windows; el pegado con «.» como terminador no se ha comprobado con textos que contengan una línea que sea solo un punto.
- status: PASS

### V-092 Vídeo de ejemplo «Cómo funciona SPREAD» generado con el propio software
- requirement: incluir en el README un vídeo de ejemplo generado con nuestro software explicando cómo funciona
- commit: cambios de esta sesión
- environment: sandbox Linux, `cms-render` compilado, FFmpeg 6.1; SIN Edge TTS (sin Internet)
- execution: `node --import tsx tools/make-demo-video.ts --lang es|en` → MP4 1080×1920, 24 fps, H.264+AAC, 39-40 s, 6 escenas; revisión visual de 5 fotogramas; GIF de vista previa y póster con FFmpeg
- expected: —
- observed: se genera y se ve bien (gancho, iconos animados, cifra 834, tarjeta final). **Mudo**: subtítulos repartidos uniformemente (sin tiempos reales de voz) y efectos sintéticos. Con `--voice` NO probado (necesita Edge TTS y Internet). Los ficheros pesan ≈ 5 MB en el repositorio.
- status: PASS

### V-093 `dev`: resumen compacto de funciones activables por `.env`
- requirement: `dev.ps1` debe mostrar todo lo activable por `.env` y su estado de forma compacta
- commit: cambios de esta sesión
- environment: sandbox Linux, tmux 110×32; sin Ollama ni edge-tts instalados
- execution: `npx vitest run apps/cli` (features: activo/apagado/revisar, falta de clave, sin cms-render, ningún secreto en la salida); sesión real de `dev`: línea resumen en el menú («● 8 ○ 4 ▲ 2 ✗ 1») y tecla `e` con tabla paginada de 17 funciones
- expected: —
- observed: PASS. Las sondas reales (Ollama, FFmpeg, edge-tts, n8n) marcaron correctamente lo ausente en este sandbox. NO probado en Windows.
- status: PASS

### V-094 /admin: gestor de feeds (tabla con búsqueda, filtros, orden, suscripción y validación)
- requirement: gestión de feeds con tabla, búsqueda, ordenación…, interfaz propia de un gestor de contenido profesional
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL 16 real, Chromium (Playwright) 1360 px
- execution: `npx vitest run apps/api/test/admin.test.ts` (8 tests; el gestor: > 700 feeds, paginación, filtro «utilizables» solo A/B, búsqueda + orden por título, orden numérico, suscribir/quitar en bloque, límites y validación de entradas, 401 sin clave); capturas de la tabla y del panel de detalle
- expected: —
- observed: PASS. La interfaz carga 834 feeds con nota, barra de texto completo, estrella de suscripción, panel lateral y atajos; el JS sigue sin innerHTML/eval y la CSP no cambia. NO probado: «Validar» desde el panel (necesita Internet), en móvil, modo oscuro ni con miles de feeds de Atlas.
- status: PASS

### V-095 /admin: editor de vídeos (ver, cambiar y regenerar)
- requirement: en Vídeos, ver de forma sencilla fondos, título, texto, categoría e iconos; cambiarlos con acceso a los servicios (Openverse/Pixabay) y enviarlo a regenerar
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL 16 real, Chromium (Playwright); vídeo y fondos de prueba reales en disco; SIN Internet (la búsqueda externa no se ejercitó), SIN Edge TTS
- execution: `npx vitest run apps/api apps/workers`: API (detalle, edición de título/texto/categoría/iconos con validaciones, fondos por token —nunca por URL—, caducidad de la búsqueda, iconos con SVG, 401/403/404, regenerar solo una vez y no si ya está publicado, no editar durante el render, auditoría) y e2e del worker (el render usa el fondo elegido sin volver a buscar, registra autor y licencia, guarda copia para la vista previa, «sin fotos» no descarga nada); capturas del listado y del editor
- expected: —
- observed: PASS. Decisiones y límites: (1) lo que escribe el editor NO pasa por la regla «todo texto debe figurar en la fuente»: la persona que aprueba es la autoridad; (2) regenerar rehace voz y vídeo (el texto nuevo cambia la locución) y solo se permite desde «pendiente de aprobar» o «rechazado» y sin publicaciones hechas; (3) las vistas previas de fondos se sirven desde nuestro servidor (la CSP no admite hotlinking; Pixabay lo prohíbe). NO probado: la búsqueda real en Openverse/Pixabay y su vista previa (sin Internet), un regenerado real con voz, ni en Windows ni en móvil.
- status: PASS

### V-096 n8n: credencial «Media Factory API key» creada y enlazada al importar (todo en 1)
- requirement: que el workflow importado funcione sin asignar la credencial a mano
- commit: cambios de esta sesión
- environment: sandbox SIN Docker ni n8n
- execution: informe del usuario (n8n real): «InvalidCredentialError: Node "Leer suscripciones" uses invalid credential» (credencial sin asignar tras importar, como diseñado); `tests/n8n.test.ts` comprueba la configuración del compose
- expected: —
- observed: el error del usuario queda explicado y documentado (solución manual). El arreglo automático (`n8n import:credentials` con datos en claro y un id fijo, más `sed` del id en el workflow) está escrito pero **NO se ha ejecutado**: depende de que la versión de n8n acepte credenciales con `data` sin cifrar en la importación.
- status: NOT_RUN

### V-097 /admin: Revisión inmersiva (cola de aprobaciones y publicación por redes)
- requirement: flujo inmersivo para gestionar la publicación con las aprobaciones en cola; y saber si el Docker sirve la versión nueva
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL real, Chromium (Playwright) con una cola sembrada (1 vídeo + 1 guion, 2 cuentas)
- execution: `npx vitest run apps/api` (cola ordenada —vídeo antes que guion—, detalle con motivos/notas/objetivos, texto y etiquetas de la publicación con validación, aprobar publicando SOLO en las cuentas elegidas: una queda PENDING y encolada, la otra CANCELLED; `accountIds` inválido → 400; auditoría `chosen/published_to`; huella del panel en `/v1/admin/overview`); navegación real: tecla `A` aprobó el vídeo en Telegram (YouTube quedó cancelado) y pasó al guion con aviso de éxito
- expected: —
- observed: PASS. La huella del panel permite distinguir un contenedor desactualizado (la imagen lleva el panel dentro: hay que reconstruir con `up -d --build`). NO probado: la publicación real a cada red tras la aprobación, la aprobación de un guion que dispara render y voz reales, ni en Windows/Docker.
- status: PASS

### V-098 Revisión: corregir los avisos con Ollama (propuesta que la persona acepta)
- requirement: si aparecen warnings en la revisión, enviarlos a Ollama para que los arregle
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL real, Chromium; Ollama SIMULADO (servidor HTTP local y mock de `fetch`); SIN modelo real
- execution: `npx vitest run packages/ai apps/api` (assessScript: cifras inventadas bloquean, 4.5≈4,5; fixScriptWithOllama: el artículo va como dato no confiable, avisos e indicaciones en el prompt, respuesta validada —palabras— y Ollama remoto rechazado; API: 503 sin OLLAMA_MODEL, 200 con propuesta que NO se guarda, al aceptarla los avisos se recalculan, 401 sin clave, 502 si Ollama cae); navegación real con Ollama simulado: «Corregir con Ollama» → propuesta («resuelve 3 · quedan 3») → «Usar propuesta» rellena el guion
- expected: —
- observed: PASS con simulación. La CALIDAD de las correcciones con un modelo real NO está medida. Diseño: Ollama solo propone; los avisos se recalculan con las reglas deterministas (no confía en el modelo para decir que «ya está bien»); editar el guion a mano también recalcula los avisos (antes quedaban obsoletos). El contexto que la fuente no da (p. ej. el nombre de un cargo) no se puede arreglar y queda como aviso.
- status: NOT_RUN

### V-099 /admin: Nueva publicación (el flujo de la terminal en el navegador)
- requirement: apartado de publicación individual: elegir un feed principal o URL, elegir una noticia, pasar a Ollama, encolar en el motor, aprobar el vídeo y publicar
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL real, Chromium; `fetch` simulado y hosts por IP (sin DNS/Internet); worker simulado por SQL (sin Ollama ni render reales)
- execution: `npx vitest run apps/api`: URL de feed → titulares con token → resolver (título, idioma, traducción, extracto) → crear (202, encola `editorial`; repetir = 200 sin duplicar) → seguimiento; URL de noticia suelta; texto propio (validaciones, idioma normalizado); tokens falsos/caducados → 410; ftp/URL inválida → 400; `127.0.0.1` → 502 (SSRF); 401 sin clave. Navegación real: «Mi propio texto» → crear → «Ollama está escribiendo el guion» → (SQL simula a Ollama) aparece la revisión del guion → aprobar → «Generando la voz y el vídeo»
- expected: —
- observed: PASS con simulaciones. NO probado: la lectura real de feeds/URLs/temas desde el navegador (sin Internet), el guion con Ollama real, el render y la publicación reales desde este asistente, ni Docker/Windows. El buscador por tema y los feeds del catálogo usan hosts reales: aquí responden 502 controlado.
- status: NOT_RUN

### V-100 /admin: síntesis de menús y accesibilidad (WCAG 2.2 AA)
- requirement: revisar cada menú y sus acciones y sintetizar para mayor UX y accesibilidad
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL real, Chromium (Playwright) en claro/oscuro y 1280/375/320 px, datos sembrados
- execution: línea base con `tools/a11y-audit.cjs` sobre las 12 secciones antiguas (tema claro, 1280 px): **82 hallazgos** (sin «saltar al contenido», 37 objetivos < 24 px, 23 de contraste, 7 tablas sin título, sin contorno de foco, 1 control sin nombre). Tras la reestructuración (9 secciones, paleta calculada, diálogos nativos, foco, títulos, tablas con título y scroll): **0 hallazgos** en claro 1280, oscuro 1280, claro 375, oscuro 320; `tools/a11y-flows.cjs`: **19/19** flujos con teclado; `tests/admin-a11y.test.ts`: 8 tests (contraste de los tokens en ambos temas, estructura, sin alert/confirm/prompt, sin innerHTML, atajos desactivables)
- expected: —
- observed: PASS en lo automatizable. Se arregló en la propia prueba una condición de carrera: con clave incorrecta, el mensaje de error de la vista sobrescribía la pantalla de acceso. LÍMITES: NO se ha probado con lector de pantalla ni con usuarios reales; el contraste sobre fotos/vídeo no se evalúa; la paleta de comandos no implementa el patrón completo combobox/listbox. Las secciones «Resumen», «Guiones» y «Calendario» desaparecen (sus funciones pasan a Panorama, Revisión y Publicaciones).
- status: PASS

### V-101 Editor de vídeos: reordenar y subir una imagen propia (fondo o superpuesta)
- requirement: durante la edición poder arrastrar el orden de imágenes e iconos y poner una imagen propia para quemar en el vídeo; en «Nueva publicación», ordenar por categoría
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL real, Chromium (Playwright), `cms-render` real
- execution: `npx vitest run` (API: orden de iconos persistido; subida: tipo real por los primeros bytes —un SVG que dice ser PNG se rechaza—, 8 MB, sin clave, mismo contenido = mismo archivo; vista previa firmada, firma falsa y salida de carpeta → 403; fondos «propia»/«fijar los actuales»/reordenados, archivo inexistente → 400; imagen superpuesta con validación; barrido de archivos sin uso. Renderer: la imagen superpuesta cabe en el lienzo, conserva la proporción, desplaza la insignia/el lugar y es semitransparente en el centro). Navegador real: botón ‹ › y arrastrar con ratón reordenan los iconos y se guarda; subida de un logotipo, posición «centro» y guardado. Render real con `cms-render --snap`: las tres posiciones se ven bien
- expected: —
- observed: PASS. Se encontró y corrigió un fallo real: los fondos de un render se leían en orden aleatorio (misma marca de tiempo en la transacción) y los créditos podían asociarse a otra foto; ahora `article_visuals.position` (migración 0004). LÍMITES: la imagen superpuesta solo la dibuja el motor nativo (con HyperFrames se omite y se registra); NO probado un regenerado real con voz y fondos de Internet; el arrastrar con pantalla táctil no se probó (los botones ‹ › sí funcionan con teclado); las subidas no se envían a ningún servicio externo.
- status: PASS

### V-102 Estudio de vinculación de cuentas (OAuth) con la documentación oficial
- requirement: estudiar cómo vincular cuentas de redes de forma sencilla («Conectar»)
- commit: cambios de esta sesión
- environment: sandbox con los dominios de documentación permitidos para `curl` (los agentes `web-fetch` usan otra red y no podían leerlos)
- execution: lectura de las páginas oficiales de Google/YouTube, Meta, LinkedIn, X y TikTok (URLs en `docs/OAUTH.md`)
- expected: —
- observed: verificado: redirección loopback y PKCE en Google; refresh token de 7 días en «Testing»; **YouTube sin verificar NO fuerza privado** (corrige lo que se afirmó de memoria; `docs/PLATFORMS.md` actualizado); 100 subidas/día; Meta en Desarrollo solo para usuarios con rol y Live con App Review; Instagram exige URL pública para el vídeo; LinkedIn `w_member_social` autoservicio y tokens de 60 días sin refresh; X con PKCE y token de 2 h (refresh con `offline.access`); TikTok: sin auditoría todo queda privado. NO verificado: redirección a localhost en Meta/LinkedIn/X/TikTok, permisos de Páginas, precios de la API de X, tokens de TikTok. NO se ha implementado nada.
- status: PASS

### V-103 «Conectar con…» en /admin → Cuentas (YouTube, Meta, LinkedIn, X, TikTok y Telegram)
- requirement: vincular cuentas desde el panel con asistente y pasos/enlaces concretos
- commit: cambios de esta sesión
- environment: sandbox; red de las redes SIMULADA en los tests; Chromium (Playwright) para la interfaz
- execution: `apps/api/test/oauth.test.ts` (13 tests); comprobación en navegador del asistente de YouTube; `npm run a11y:audit` y `npm run a11y:flows`
- expected: flujo código→token completo por red, `state` de un solo uso y con caducidad, secretos cifrados y ausentes de respuestas/BD/auditoría
- observed: 13 tests OK con redes simuladas; asistente de YouTube: 6 pasos, 5 enlaces externos, copia de la URL de redirección, credenciales guardadas cifradas y ventana abierta a Google (respondió `invalid_client` al ID falso: la URL está bien formada); a11y 0 incidencias y 19/19 flujos
- status: PASS

### V-104 «Conectar con…» contra las redes reales
- requirement: que el botón funcione de verdad con cuentas reales
- commit: n/a
- environment: no ejecutado (el sandbox no tiene cuentas ni apps de desarrollador)
- execution: ninguna
- expected: conexión completa por red con la app registrada por la persona usuaria
- observed: sin ejecutar. Sin verificar: que Meta/LinkedIn/X/TikTok acepten `http://127.0.0.1` como redirección; que LinkedIn necesite OpenID Connect para `userinfo`; parámetros de token de TikTok; plan de pago de X para vídeo. Limitaciones conocidas: LinkedIn exige reconectar cada ~60 días; Instagram necesita URL pública (S3/R2); TikTok publica en privado hasta su auditoría
- status: NOT_RUN

### V-105 Publicar un vídeo ya aprobado en cuentas conectadas después del render
- requirement: poder publicar en la cuenta/canal elegido un vídeo que ya estaba listo
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL de test
- execution: test de `apps/api/test/admin.test.ts` (envío creado a posteriori, sin duplicados, cuenta desactivada omitida, solo vídeos aprobados); `node --check` del panel
- expected: `POST /v1/admin/videos/:id/publish` crea y encola el envío; aprobar desde la cola también crea el envío de cuentas nuevas
- observed: 313 tests OK. La tarjeta «Publicar en tus cuentas» del editor de vídeos NO se ha revisado en navegador; la subida real a YouTube NO se ha probado
- status: PASS

### V-106 TikTok: redirección https mediante relé en GitHub Pages
- requirement: poder conectar TikTok aunque su consola exija https
- commit: cambios de esta sesión
- environment: sandbox (red simulada); consola de TikTok observada por la persona usuaria
- execution: captura de la consola de TikTok con `https://127.0.0.1:3100/...` en pestaña Web; test `apps/api/test/oauth.test.ts` del relé
- expected: la API usa la página https como redirect_uri y el flujo termina
- observed: TikTok Web rechaza esa URL («Enter a valid URL beginning with https://»); con el relé, 14 tests OK en simulado. NO probado: despliegue real de la página, aceptación de TikTok del relé ni de la pestaña Desktop con http://127.0.0.1
- status: PASS

### V-107 Guion de Playwright para el vídeo de demostración de TikTok
- requirement: vídeo mp4 del flujo completo (conectar cuenta, aprobar y publicar) para la revisión de TikTok
- commit: cambios de esta sesión
- environment: sandbox, Chromium sin ventana, API local con datos de prueba; pantalla de TikTok sustituida por un stub SOLO para probar el guion
- execution: `HEADLESS=1 DEMO_STUB=1 node tools/record-tiktok-demo.cjs`
- expected: recorre Cuentas, TikTok, activar cuenta, vídeo, publicar y publicaciones con rótulos
- observed: grabó 49 s en mp4 (0,9 MB); los rótulos se ven y el envío a TikTok quedó PENDING en la base de datos. NO probado: autorización y publicación reales en TikTok (las hace la persona usuaria con su cuenta Sandbox); el vídeo de prueba con stub NO sirve como demo
- status: PASS

### V-108 Rediseño pixel de /admin y enrutamiento por hash
- requirement: estilo pixelado con los colores del logotipo, compacto, botones homogéneos, animaciones pequeñas y rutas por página
- commit: cambios de esta sesión
- environment: sandbox, Chromium (Playwright) contra la API local con datos de prueba
- execution: `npm run a11y:audit`, `npm run a11y:flows`, `tests/admin-a11y.test.ts`, capturas de Revisión, Vídeos, Cuentas, Panorama y Editor; prueba de navegación
- expected: 0 incidencias de accesibilidad y rutas funcionales
- observed: 0 incidencias en las 9 secciones, 19/19 flujos, contrastes de la paleta nueva ≥ 4,5:1 en oscuro y claro; `#/seccion`, `#/videos/<id>`, Atrás, Adelante y enlace directo funcionan. Se corrigió que la animación de entrada creaba un bloque contenedor que desbordaba el cajón de Feeds. No se ha revisado en navegadores reales de la persona usuaria ni en móvil físico
- status: PASS

### V-109 Gráficos de bolsa con datos reales
- requirement: gráficas animadas de bolsa con datos reales, con el instrumento inferido de la noticia
- commit: cambios de esta sesión
- environment: sandbox con `api.twelvedata.com`, `data-api.binance.vision` y `stooq.com` permitidos para `curl`/Node (con `NODE_USE_ENV_PROXY=1`)
- execution: `curl` a cada proveedor; `resolveMarketChart` contra Binance real; Twelve Data con la clave `demo` (solo AAPL); render de una captura con `cms-render`; `packages/market/test` y `packages/renderer/test/chart.test.ts`
- expected: serie real validada y escena dibujada con la forma de la serie
- observed: Binance devuelve velas diarias (BTC −14,5 % en 10 días en la fecha de la prueba) y la escena se dibuja con precio contado, variación, línea, máximo/mínimo y fuente; Twelve Data devuelve cierres reales de AAPL (347,15 a 4-dic-2026) pero exige clave propia para el resto (la `demo` da 401); **Stooq bloquea clientes automáticos** (reto de JavaScript) y se descartó. Instrumentos fuera del catálogo o sin mención suficiente no generan gráfico (tests). NO probado: Twelve Data con una clave real para NVDA/SPY…, el render de un vídeo completo con gráfico dentro del worker, ni la fiabilidad de los ETF como sustitutos de índices
- status: PASS

### V-110 Portadas (miniaturas) con el título
- requirement: sistema de portadas llamativas con el título superpuesto para elegir la miniatura
- commit: cambios de esta sesión
- environment: sandbox, `cms-render` nativo y Chromium (Playwright) contra la API local
- execution: render de 4 estilos × 2 formatos con una foto de fondo; flujo completo en el panel (generar, elegir); test de API y del publicador de YouTube
- expected: JPEG < 2 MB con el título legible; la elegida queda como activo `thumbnail` y se sube a YouTube al publicar
- observed: los 4 estilos se ven bien en horizontal y vertical (se corrigieron título solapado, centrado del estilo Neón y el choque de textos en «Bolsa» vertical); el panel genera, muestra y elige; el publicador llama a `thumbnails.set` tras publicar y, si falla, deja el vídeo PUBLISHED con aviso. NO probado: la subida real de la miniatura a YouTube (exige canal verificado) ni que las portadas se vean bien con fotos reales muy claras
- status: PASS

### V-111 Sondeo de APIs de contraste por categoría
- requirement: encontrar, por categoría, una API real de contraste y un visual realizable en el flujo
- commit: cambios de esta sesión
- environment: sandbox con los dominios de cada API permitidos (IP compartida del proxy: algunos límites diarios no son representativos)
- execution: `curl` a Frankfurter, Banco Mundial, Eurostat, INE, Open-Meteo (geocoding, aire, previsión), USGS, NASA, TheSportsDB, npm, Hacker News, MusicBrainz, Wikipedia, Wikidata, GDELT, REST Countries, Open Library y GitHub
- expected: respuesta con datos reales y formato utilizable
- observed: ✅ con datos reales: Frankfurter, Banco Mundial, Eurostat, INE (con la ruta correcta `wstempus`), Open-Meteo geocodificación y aire, USGS, TheSportsDB (la clave `3` está desactivada; sirve la de pruebas `123`), npm, Hacker News, MusicBrainz, Wikipedia, Wikidata. ⚠️ Open-Meteo previsión y NASA `DEMO_KEY` devolvieron límite; GDELT limita a 1 petición/5 s. ❓ sin comprobar: REST Countries, Open Library (sin respuesta) y GitHub (bloqueado por el sandbox). No se ha implementado ninguna escena nueva: es un estudio de viabilidad
- status: PASS

### V-112 Marcador de deportes con datos reales (TheSportsDB)
- requirement: marcador de deportes animado con el partido inferido de la noticia y datos reales
- commit: cambios de esta sesión
- environment: sandbox; `www.thesportsdb.com` permitido; `r2.thesportsdb.com` (escudos) permitido después
- execution: `resolveMatch` contra la API real con el titular «El Barça gana 2-1 al Atlético…»; render de capturas con `cms-render` y escudos de prueba locales; `packages/sports/test`, `packages/renderer/test/chart.test.ts`
- expected: partido real inferido, marcador que cuenta y contraste con el texto
- observed: la API real devolvió Barcelona 2-1 Atlético Madrid (La Liga, 2-dic-2026, FT) y la escena se dibuja con goles contando, ganador resaltado, fecha y fuente; el contraste detecta marcador coincidente, distinto y ausente; con la clave de pruebas `eventslast` solo devuelve el último partido de cada club. Escudos reales: con `r2.thesportsdb.com` permitido, `curl` bajó los dos PNG (512×512, `image/png`) y la escena los dibuja bien (Barcelona y Atlético). NO probado: la función `withBadges` de la propia aplicación, porque el sandbox solo sale por proxy y la protección SSRF resuelve el DNS localmente (`ENOTFOUND`); en un equipo con DNS normal debería funcionar, pero no se ha visto. Tampoco un vídeo completo renderizado por el worker con marcador; cobertura limitada a ≈ 50 clubes de fútbol
- status: PASS

### V-113 Barras de indicadores con datos reales (Eurostat / Banco Mundial)
- requirement: visual de economía/sociedad con datos reales contrastados (paro, inflación, PIB)
- commit: cambios de esta sesión
- environment: sandbox con `ec.europa.eu` y `api.worldbank.org` permitidos
- execution: `resolveIndicator` contra las APIs reales con 5 titulares; render de una captura con `cms-render`; `packages/indicators/test` y `packages/renderer/test/chart.test.ts`
- expected: país e indicador inferidos, dato real del último periodo y contraste con la cifra del texto
- observed: España paro 10,3 % (oct 2026) frente a UE 6,2 %, Alemania 4,1 %, Francia 8,3 %; inflación de Alemania, PIB de España (T3 2026, 2,7 %) desde Eurostat; México y EE. UU. desde el Banco Mundial (anual, 2025); el contraste dio OK para «10,3 %» y «distinto» para «3 %» frente a 3,8 %. Se descubrió que `prc_hicp_manr` está descontinuado y se usa `prc_hicp_minr`. NO probado: un vídeo completo con indicador dentro del worker, ni países/indicadores fuera del catálogo; el Banco Mundial tiene retraso de un año o más
- status: PASS

### V-114 Mapa de terremotos con datos reales (USGS)
- requirement: visual de mundo/ciencia con datos reales: mapa del terremoto
- commit: cambios de esta sesión
- environment: sandbox con `earthquake.usgs.gov` y `raw.githubusercontent.com` (contorno de Natural Earth) accesibles
- execution: `resolveQuake` contra USGS real con «magnitud 5,7 … Alaska» y «sismo … Japón»; render de capturas con `cms-render`; `packages/quakes/test` y `packages/renderer/test/chart.test.ts`
- expected: sismo real compatible, mapa con costas reales y epicentro en su sitio
- observed: Alaska → M5,7 a 262 km al OSO de Adak (3-dic-2026, 18 km) con 30 sismos vecinos; Japón sin magnitud → M5,0 a 36 km al ONO de Naha; el mapa dibuja las costas reales, las ondas y los sismos del recuadro. Al probar sin magnitud salió un sismo de 5 días antes: se limitó a las últimas 48 h. NO probado: un vídeo completo con mapa dentro del worker, noticias con lugares fuera de la lista, sismos cerca de la línea de fecha (el epicentro de Alaska a 179,8° E queda en el borde del mapa)
- status: PASS

### V-115 Avisos de contraste en el panel, portadas de marcador y terremoto, y formato del código
- requirement: mostrar en la revisión los avisos de contraste; portadas con marcador y mapa; código con sangría
- commit: cambios de esta sesión
- environment: sandbox, PostgreSQL de test, `cms-render` y Chromium
- execution: tests de `apps/workers/test/data-scenes.test.ts`, `apps/api/test/admin.test.ts` (motivos y notas sin duplicar, `needsReview`), `packages/renderer/test/cover.test.ts`; render de portadas con datos reales (La Liga y USGS); `npm run a11y:audit` y `a11y:flows`; Prettier sobre todo el código
- expected: los motivos de contraste obligan a aprobar el vídeo y se ven en el panel; las portadas se dibujan; el formato no rompe nada
- observed: 364 tests OK; a11y 0 incidencias y 19/19 flujos tras reformatear el CSS y el JS del panel (los tests estáticos de CSS ahora compactan el texto antes de comprobarlo); las portadas de marcador y terremoto se ven bien en horizontal y vertical y el mapa cruza la línea de fecha. NO probado: un vídeo completo en el worker con motivo de contraste real, ni las portadas de marcador con escudos descargados por la propia aplicación
- status: PASS

### V-116 Ajustes de interfaz del panel (acceso, revisión, noticias, cuentas, feeds, cabecera)
- requirement: acceso centrado sin tarjeta; vídeo de la revisión con los fondos en tira lateral; estado en una línea y margen en el buscador; botones de cuentas alineados abajo; Feeds con el ancho común; cabecera pegada arriba
- commit: cambios de esta sesión
- environment: sandbox, Chromium (Playwright) a 1280 y 1440 px de ancho
- execution: capturas de cada pantalla, medición del ancho del contenido, de la altura de la cabecera y de la base de los botones de las tarjetas de cuentas; `npm run a11y:audit` y `a11y:flows`
- expected: mismo ancho en todas las secciones, cabecera a 0 px, botones a la misma distancia de la base, tabla de Feeds sin desplazamiento lateral
- observed: ancho 1180 px en Revisión, Noticias, Cuentas y Feeds; cabecera a 0 px (el hueco venía de una regla `.top` del Panorama que colisionaba con la cabecera); botones de las seis tarjetas a 12 px de la base; la tabla de Feeds cabe en 1280 y 1440 px; a11y 0 incidencias y 19/19 flujos. NO probado en móvil físico ni con listas de feeds mucho más largas de lo habitual
- status: PASS

### V-117 Portada como previsualización, texto sin cortar, escudo y moneda
- requirement: portada elegida visible sobre el vídeo con el play; texto de la portada sin cortarse; escudo siempre en deportes y moneda en economía
- commit: cambios de esta sesión
- environment: sandbox, Chromium (Playwright) y `cms-render`
- execution: flujo en el panel (generar, elegir, ver el poster en el editor y en la revisión); portadas de peor caso (80 caracteres con palabra de 19 letras) en seis estilos y dos formatos; render de la escena y portadas de bolsa con icono y glifo; portada de marcador sin escudo; tests de mercado, deportes, worker y renderer
- expected: poster con botón de play sobre el vídeo; ninguna palabra cortada; placa de la moneda; escudo o color del club
- observed: el reproductor muestra la portada entera con el play translúcido y la tarjeta de portadas una previsualización con la duración; el ajuste de título ya no corta palabras (baja la letra hasta 24 px si hace falta); el gráfico y la portada de bolsa llevan la placa de la moneda (₿, €, monedas, barril o ticker); el escudo se cachea en disco y, si falla, el club se dibuja con su color e iniciales y la revisión recibe una nota. NO probado: la descarga real de escudos por la propia aplicación (DNS del sandbox), ni posters con portadas verticales en un reproductor horizontal
- status: PASS

### V-118 Tarjeta local (Open-Meteo), descargas de npm y marca de propiedad
- requirement: empezar por «local» y «tecnología» del catálogo de categorías; logotipo pequeño como marca de propiedad
- commit: cambios de esta sesión
- environment: sandbox con `open-meteo.com` (geocodificación, calidad del aire), `api.npmjs.org` y `registry.npmjs.org` accesibles; la previsión de Open-Meteo responde 429 (límite diario de la IP compartida del sandbox)
- execution: `resolveLocal` y `resolveTech` contra las APIs reales; render de capturas con `cms-render`; logotipo en un vídeo y en portadas de varios estilos y formatos; tests de `@cms/local`, `@cms/tech`, worker y renderer
- expected: datos reales de ciudad y paquete, tarjetas legibles y logotipo pequeño sin tapar el texto
- observed: calidad del aire de Valencia con datos reales (índice 50, PM2,5 11, PM10 16,2, «moderada»); React con 38,8 M descargas/día, +7,18 % y versión 19.3.1 (datos reales de npm); la tarjeta del tiempo se dibuja bien con datos de ejemplo con el formato documentado de Open-Meteo, pero la previsión real NO se pudo obtener aquí (429), así que ese formato solo está comprobado contra los datos simulados de los tests; el logotipo aparece abajo a la derecha en el vídeo y las portadas y los títulos le dejan sitio. NO probado: un vídeo completo con estas escenas dentro del worker ni la geocodificación de ciudades homónimas fuera de España
- status: PASS

### V-119 Importar listas de feeds (OPML / URLs) con comprobación segura
- requirement: importar una lista de feeds desde /admin con comprobación segura y de calidad antes de guardar
- commit: cambios de esta sesión
- environment: sandbox, API local, PostgreSQL de test y Chromium (Playwright); los servidores de feeds son SIMULADOS (el sandbox no sale a Internet)
- execution: `packages/media-search/test/import.test.ts`, `apps/api/test/feeds-import.test.ts` (6 tests); flujo completo en el navegador (pegar OPML → vista previa → comprobar → importar y suscribir); `a11y:audit` y `a11y:flows`
- expected: la vista previa no usa la red; las URL internas se rechazan también en el servidor; las notas las decide el servidor; solo se guarda lo comprobado
- observed: OPML con carpetas, entidades, comillas simples, `feed://` y un intento de XXE se leen como texto; la vista previa no hizo peticiones; `192.168.x.x`, `localhost` y credenciales se rechazan (400 en la comprobación); notas A/B/C/X correctas contra feeds simulados; guardar una URL no comprobada da 400; se guardan `importados.local.json` y la nota, y la suscripción; en el navegador el flujo termina con «Importados 1 · suscritos 1»; a11y 0 incidencias y 19/19 flujos. NO probado: contra feeds reales de Internet (la comprobación real depende de la red del equipo) ni listas de 300 feeds
- status: PASS

### V-120 Ficha de persona (política) con Wikidata
- requirement: ficha de persona con cargo y partido reales para noticias de política, con contraste del cargo que dice el texto
- commit: cambios de esta sesión
- environment: sandbox; la API de Wikidata está SIMULADA (desde la IP del sandbox respondió HTTP 429)
- execution: `packages/politics/test/politics.test.ts` (4), `apps/workers/test/data-scenes.test.ts` (política), `packages/renderer/test/chart.test.ts` (escena de persona); render real de una instantánea con `cms-render --snap`
- expected: solo se acepta una persona con cargos; cargo actual y partido correctos; un cargo del texto que Wikidata no recoge obliga a revisar y oculta la ficha; si la API falla no hay ficha
- observed: los tests pasan con datos simulados; la instantánea muestra nombre, descripción, tarjeta de cargo «Desde 2018», chip de partido y fuente sin solapes. NO probado: contra la API real de Wikidata (formato de respuesta tomado de su documentación), ni un vídeo completo del worker con ficha
- status: PASS

### V-121 Ficha de artista (cultura) con MusicBrainz
- requirement: ficha de artista con país, inicio y último álbum reales para noticias de cultura
- commit: cambios de esta sesión
- environment: sandbox; MusicBrainz SIMULADO (el servidor respondió «currently busy» a la petición real desde el sandbox)
- execution: `packages/culture/test/culture.test.ts` (4), reutiliza la escena de persona ya probada en V-120
- expected: solo una coincidencia exacta y única; último álbum de estudio sin directos; si la API falla, sin ficha
- observed: los tests pasan con datos simulados. La instantánea del render con icono de música, país, último álbum y género se ve sin solapes. NO probado: contra la API real de MusicBrainz ni un vídeo completo del worker
- status: PASS

### V-122 Portada de Hacker News (tecnología)
- requirement: escena de ranking con datos reales de Hacker News para noticias de tecnología que traten de una historia de la portada
- commit: cambios de esta sesión
- environment: sandbox; la lista `topstories` de Firebase respondió desde el sandbox, la API de Algolia usada por la escena no devolvió nada desde el sandbox (datos SIMULADOS en los tests)
- execution: `packages/tech/test/hn.test.ts` (3), `apps/workers/test/data-scenes.test.ts`, `packages/renderer/test/chart.test.ts`; instantánea con `cms-render --snap`
- expected: ranking por puntos con la historia resaltada solo si hay coincidencia de dos palabras; sin coincidencia o con la API caída no hay escena
- observed: los tests pasan y la instantánea muestra 5 filas (la principal resaltada, títulos recortados a una línea) sin solapes; NO probado contra Algolia real (formato `hits` con `title`, `points`, `num_comments` tomado de su documentación) ni un vídeo completo
- status: PASS

### V-123 Clasificación de la liga (deportes) con TheSportsDB
- requirement: escena de clasificación con datos reales y escudos para noticias deportivas que hablan de la tabla
- commit: cambios de esta sesión
- environment: sandbox con red hacia TheSportsDB (clave de pruebas `123`)
- execution: `curl` real a `lookuptable.php` de las 5 ligas (temporadas 2026-2027 y 2025-2026); `packages/sports/test/table.test.ts` (7), `apps/workers/test/data-scenes.test.ts`, `packages/renderer/test/chart.test.ts`; instantánea con `cms-render --snap`
- expected: tabla con puesto, club, PJ, DG y puntos enteros; liga por nombre o por club; contraste del líder; respaldo con iniciales si no hay escudo
- observed: la API real devuelve 5 filas por liga con la clave gratuita (La Liga 2026-2027: Barcelona 42, Real Madrid 36, Atlético 34, Betis 27, Sevilla 22, actualizada el 2026-12-04); los tests (con datos simulados con ese formato) y la instantánea (5 filas, club resaltado, iniciales RM/AM/RB sin escudo) pasan. NO probado: la descarga real de los escudos de la tabla desde la app (DNS del sandbox) ni un vídeo completo del worker
- status: PASS

### V-124 Dato contrastado (otras) con Wikipedia
- requirement: tarjeta con el resumen literal de Wikipedia y su fuente para noticias de categoría «otras», sin personas ni páginas ambiguas
- commit: cambios de esta sesión
- environment: sandbox con red hacia es.wikipedia.org (con User-Agent descriptivo)
- execution: `curl` real a `/api/rest_v1/page/summary/Banco_Central_Europeo` (tipo `standard`, `wikibase_item`, `extract`, `content_urls`); `packages/facts/test/facts.test.ts` (5), `apps/workers/test/data-scenes.test.ts`, `packages/renderer/test/chart.test.ts`; instantánea con `cms-render --snap`
- expected: solo páginas normales de entidades (no personas), resumen cortado en final de frase, fuente y licencia en pantalla
- observed: la API real responde con los campos que lee el código; los tests (datos simulados con ese formato) y la instantánea (título, tarjeta de 4 líneas, fuente con CC BY-SA, sin solapes; primero el rótulo se cortaba por el borde y lo corregí) pasan. NO probado: la detección de personas contra páginas reales variadas (es una heurística) ni un vídeo completo del worker
- status: PASS

### V-125 Escudo SSRF contra open redirect y DNS rebinding
- requirement: que ninguna URL ajena (RSS, noticia, imagen) pueda llevar al servidor a la red interna mediante redirecciones o cambios de DNS
- commit: cambios de esta sesión
- environment: sandbox; servidor HTTPS local con certificado autofirmado (openssl) para el test de conexión real
- execution: `packages/media-search/test/shield.test.ts` (direcciones, redirecciones, rebinding y conexión real), `apps/api/test/feeds-import.test.ts` (feed que salta a otro sitio y feed que redirige a metadatos), suites de `article`, `giphy`, `feeds` e `import` existentes; comparación con la copia literal de la función anterior
- expected: se rechazan IP privadas en todas sus formas (también IPv6 mapeada en hexadecimal, NAT64, 6to4, Teredo), redirecciones a metadatos/localhost/IP/`http`/otro puerto/credenciales/`file`, cadenas largas o en bucle, y nombres con una sola respuesta DNS privada; las legítimas se siguen y el salto a otro sitio se avisa
- observed: el código anterior dejaba pasar `::ffff:7f00:1`, `::ffff:a9fe:a9fe`, `64:ff9b::7f00:1`, `2002:7f00:1::1` y `::127.0.0.1` (ahora bloqueadas); todos los casos de prueba pasan, incluida una conexión TLS real que se niega a conectar a `localhost` por IP privada y otra, con IP permitida de prueba, que devuelve el 302 sin seguirlo. NO probado: contra un DNS rebinding real en Internet ni detrás de un proxy; las IPv6 son comprobaciones de la función, no tráfico real
- status: PASS

### V-126 Proteger la IP en las descargas de URLs ajenas (proxy de salida, UA neutro, límites)
- requirement: poder sacar por un proxy/VPN todo lo descargado de URLs ajenas sin perder la protección SSRF, no revelar el repositorio en el `User-Agent` y no actuar como escáner
- commit: cambios de esta sesión
- environment: sandbox; proxy HTTP y servidor HTTPS locales simulados (certificado autofirmado de openssl)
- execution: `packages/media-search/test/egress.test.ts` (configuración, UA, topes, pausas, túnel real por un proxy simulado); suites existentes de feeds, artículos, importación y `apps/api`
- expected: el proxy recibe el `CONNECT` hacia la IP validada (no el nombre) con su autenticación; una IP privada se rechaza antes de tocar el proxy; un certificado de otro nombre se rechaza; proxy caído o que rechaza = error, nunca conexión directa; UA neutro en URLs ajenas; topes por hora y por hosts; pausa tras dos 403/429 seguidos
- observed: todo lo anterior se cumple en los tests (un `CONNECT` a `93.184.216.34:443`, cabecera `Proxy-Authorization` correcta, `Host` original conservado, el origen solo recibió la petición hecha por el túnel). Corregí dos fallos míos durante la prueba (la pausa impedía el reintento de cortesía tras un primer 429; `agent:false` ignoraba la conexión por el túnel). NO probado: gluetun ni ninguna VPN real (`docker-compose.vpn.example.yml` es un ejemplo sin ejecutar), ningún proxy comercial, n8n por proxy, ni el efecto del UA neutro en servidores reales que bloqueen UA genéricos
- status: PASS

### V-127 `scripts/sync-env.ps1` (añadir variables nuevas a .env y docker.env)
- requirement: copiar las variables nuevas de los `.example` a los ficheros reales sin romper los existentes
- commit: cambios de esta sesión
- environment: sandbox Linux SIN PowerShell
- execution: ninguna; solo se comprobó la codificación (UTF-8 con BOM, CRLF) y la revisión del código
- expected: solo añade lo que falta, con su comentario; copia `.bak`; `-WhatIf` no escribe; no toca valores existentes
- observed: NO ejecutado (no hay `pwsh` ni Windows PowerShell 5.1 aquí); la lógica está escrita con construcciones de 5.1 pero no está probada
- status: NOT_RUN

### V-128 Buscador de feeds sin bloqueo y vuelta del editor a la revisión
- requirement: que escribir en el buscador de feeds no bloquee ni repinte la pantalla, y que al pasar de la revisión al editor completo se pueda volver al mismo vídeo sin perder lo escrito
- commit: cambios de esta sesión
- environment: sandbox con la API real y Chromium (Playwright); las respuestas de la API del panel se SIMULARON en el navegador
- execution: script de Playwright (escribir «a», esperar, seguir con «bc», respuesta de «a» con 1,2 s de retraso; editar el título en la revisión, abrir el editor y volver); `tests/admin-ux.test.ts` (comprobaciones estáticas)
- expected: el campo es el mismo elemento y conserva foco y texto, la pantalla no queda ocupada, la respuesta tardía se descarta; el título editado se guarda antes de abrir el editor y el botón vuelve a la revisión
- observed: el mismo campo (marca conservada), foco conservado, sin estado ocupado, lista final de «abc» (la respuesta tardía de «a» no la pisó); `PATCH {"title":"Título editado"}` enviado antes de abrir el editor, el editor mostró «← Volver a la revisión» y el botón volvió a `#/revision` con la tarjeta. NO probado: con datos reales de un vídeo ni con el flujo de «Nueva publicación» completo (en ese flujo el botón lleva a la Revisión enfocada en ese vídeo, no al asistente), ni lectores de pantalla
- status: PASS

### V-129 Ollama apagado: 3 intentos, aviso claro, ayuda para arrancarlo y reintento
- requirement: si Ollama no responde, parar tras 3 intentos, decirlo en la interfaz, ayudar a arrancarlo y poder reintentar; que el indicador marque el paso correcto
- commit: cambios de esta sesión
- environment: sandbox con la API real, PostgreSQL de test local (`media_test`), Redis local en la base 15 y Chromium (Playwright); Ollama NO está instalado aquí (es el caso real que se quería probar); respuestas del flujo de vídeo SIMULADAS en el navegador
- execution: `packages/ai/test/ai.test.ts` (clasificación de fallos), `packages/queue/test/queue.test.ts` (3 intentos reales en BullMQ), `apps/api/test/ollama.test.ts` (estado y reintento), `packages/database/test/guard.test.ts`, `tests/admin-ux.test.ts`; script de Playwright contra el endpoint REAL `/v1/admin/ollama/status`
- expected: máximo 3 intentos del guion; mensaje con host y causa; modelo sin descargar sin reintentos; panel con comandos; detección automática al arrancar Ollama; reintento sin gastar otro intento si sigue apagado; «Guion IA» marcado en el fallo; el texto escrito no se pierde
- observed: BullMQ ejecutó el trabajo exactamente 3 veces; el endpoint real devolvió «conexión rechazada: Ollama no está arrancado»; en el navegador salió el panel (texto y título conservados), se habilitó «Crear el vídeo» al responder Ollama (detección automática), el indicador marcó «P» trabajando y luego «Guion IA (falló)» con «!», y «Reintentar el guion» llamó al endpoint de reintento. Se corrigió además un fallo que sí existía: el seguimiento del vídeo no se repintaba al pasar de «reintentando» a «falló», por lo que la pantalla se quedaba en «Ollama está escribiendo el guion…» (probablemente lo que viste). NO probado: con Ollama real arrancándose, con el modelo realmente sin descargar en la interfaz (solo en los tests del servidor), ni en Docker Desktop
- status: PASS

### V-130 Protecciones de los tests destructivos
- requirement: que un test automatizado no pueda tocar datos de desarrollo o producción
- commit: cambios de esta sesión
- environment: sandbox
- execution: `packages/database/test/guard.test.ts`, `packages/queue/test/queue.test.ts`
- expected: `assertTestDatabase` exige nombre `_test` y host local; los tests que vacían Redis exigen host local y base 1–15 (nunca la 0); los tests nuevos no hacen `DROP SCHEMA` ni `FLUSHDB`
- observed: los rechazos se comprueban con URLs de ejemplo; la suite completa pasa con `TEST_REDIS_URL=redis://127.0.0.1:6379/15` y la base 0 conserva sus claves (5 antes y 5 después). Los tests antiguos de PostgreSQL siguen haciendo `DROP SCHEMA` en la BD de test (ahora solo si es local y `_test`); el CI usa la base 15 de Redis. NO se cambiaron esos tests antiguos
- status: PASS

### V-131 Menú lateral estirado en pantallas estrechas y aviso de panel desactualizado
- requirement: que el menú no ocupe media pantalla en ≤ 900 px y que una pestaña con el panel antiguo avise cuando el servidor se actualiza
- commit: cambios de esta sesión
- environment: sandbox con la API real y Chromium
- execution: medición de la altura de `nav#side` con y sin el arreglo CSS (reiniciando el servidor en cada caso) en una página corta (#/revision)
- expected: el menú mide lo que necesita (≈ 65 px) en 880 y 600 px
- observed: sin el arreglo 490 px (880 px de ancho) y 387 px (600 px); con el arreglo 65 px en ambos. El aviso de versión nueva solo está comprobado con una prueba estática (el comportamiento en el navegador NO se probó)
- status: PASS

### V-132 Vistas previas de imágenes candidatas (Flickr/Openverse sin miniatura)
- requirement: que las vistas previas de los fondos no fallen tanto (Flickr vía Openverse) y que se vea por qué cuando fallan
- commit: cambios de esta sesión
- environment: sandbox SIN acceso a Openverse ni a Flickr (DNS bloqueado); servidores SIMULADOS; Chromium para la interfaz
- execution: `apps/api/test/thumbs.test.ts` (6), `tests/admin-ux.test.ts`; prueba en Chromium de `previewImg` con tres miniaturas (buena, siempre rota, rota la primera vez)
- expected: respaldo a la imagen original, un reintento en fallos pasajeros, máximo 3 descargas simultáneas, identificación del proyecto solo para Openverse, sin pausar servidores por 429, motivo visible
- observed: todo se cumple en los tests; en el navegador la buena carga, la que falla una vez se recupera a los 6 s y la siempre rota pasa a «Sin vista previa | miniatura: HTTP 424 · original: HTTP 403». La causa REAL de los fallos que ves no la he podido confirmar (no hay red a Openverse/Flickr desde aquí): las hipótesis tratadas son los 424/429 de la miniatura de Openverse para Flickr, la ráfaga de peticiones, la identificación genérica y la pausa por rechazos que introduje con los límites de salida (la miniatura de Openverse recibía 429 y el servidor entero quedaba en pausa). Si siguen apareciendo, el motivo del cuadro y el registro del servidor (`vista previa no disponible`) dirán cuál es
- status: PASS

### V-133 Publicaciones: fallidas de generación y calendario con gráfico de aportación
- requirement: que «Fallidas» incluya lo que no llegó a publicarse y que el calendario tenga un mes navegable y un gráfico de aportación por red
- commit: cambios de esta sesión
- environment: sandbox con la API real, PostgreSQL de test y Chromium; los datos de publicaciones, calendario y fallos se SIMULARON en el navegador (110 días, 4 redes)
- execution: `apps/api/test/ollama.test.ts` (endpoint `/v1/admin/failures` y contador), `tests/admin-ux.test.ts`; script de Playwright con captura
- expected: «Fallidas» suma publicaciones fallidas y noticias sin generar; contador del menú coherente; calendario mensual con detalle por día; gráfico por red con 17 semanas; sin desbordar en móvil
- observed: chips «Todas 4 · Fallidas 3», filtro Fallidas con 3 filas, contador 3, calendario de diciembre 2026 con 31 días y chips por red, detalle del día, navegación de mes, 5 filas de gráfico (todas las redes + 4) con 119 cuadrados, sin desbordamiento a 380 px. NO probado: con datos reales de publicaciones tuyas ni con lectores de pantalla; las fechas son las del servidor (UTC), no las de tu zona horaria; no hay programación futura
- status: PASS

### V-134 Fallidas en Panorama 360° con filtro y «marcar como visto»
- requirement: que un aviso de Panorama lleve a la sección filtrada y que el usuario pueda marcarlo como atendido para que desaparezca
- commit: cambios de esta sesión
- environment: sandbox con la API real, PostgreSQL de test local (migración 0005 aplicada), Redis en la base 15 y Chromium; los fallos del navegador se simularon sobre la respuesta real de analytics
- execution: `apps/api/test/ack.test.ts` (7), `tests/admin-ux.test.ts`; Playwright (Panorama → Noticias filtradas → marcar → Panorama)
- expected: el aviso abre Noticias con «Fallidas»; marcar como vistas lo quita de Panorama y del contador pero lo deja en la lista; un cambio de estado lo devuelve a pendiente; entradas inválidas rechazadas; auditado
- observed: se cumple todo (el contador baja y «acknowledged» sube; el disparador de la BD limpia «visto» al cambiar de estado; 400 con tipo/ids inválidos o sin ids; 401 sin clave; auditoría `attention.ack`). Además se corrigió un fallo existente: el aviso «Guiones por revisar» llevaba a una sección «guiones» que ya no existe (ahora va a Revisión). NO probado con tus datos reales ni con lector de pantalla
- status: PASS

### V-135 Progreso estimado y menos sondeos en el seguimiento
- requirement: dar un progreso al usuario y reducir las peticiones repetidas a la cola
- commit: cambios de esta sesión
- environment: sandbox con la API real, PostgreSQL de test (migración 0005) y Chromium; las respuestas de seguimiento del navegador se SIMULARON con tiempos crecientes
- execution: `apps/api/test/progress.test.ts` (7), `apps/api/test/follow.test.ts` (4, BD), `tests/admin-ux.test.ts`; Playwright (barra, mismo elemento, pestaña oculta)
- expected: una petición por sondeo, barra que avanza sin repintar, 0 peticiones con la pestaña oculta, progreso coherente por fase
- observed: la barra pasó de 50 % (≈ 50 s) a 55 % (≈ 45 s) en el mismo elemento; solo se pidió `/follow` (0 a `/v1/articles`); con la pestaña oculta 0 peticiones en 6 s. El progreso es una estimación por tiempos medios, NO un avance real del renderizador (el motor no informa de su porcentaje). NO probado con un render real largo ni medido el ahorro de tráfico en Docker
- status: PASS

### V-136 TikTok exige PKCE (code_challenge en hexadecimal)
- requirement: conectar TikTok sin el error «code_challenge»
- commit: cambios de esta sesión
- environment: sandbox; TikTok SIMULADO; documentación leída desde Login Kit (desktop, web) y la página de tokens
- execution: `apps/api/test/oauth.test.ts` (URL de autorización y flujo de conexión de TikTok)
- expected: la URL lleva `code_challenge_method=S256` y `code_challenge` = SHA-256 hexadecimal del verificador; el intercambio envía ese verificador; el resto de redes siguen en base64url
- observed: se cumple en los tests (64 caracteres hexadecimales, coincide con el SHA-256 del `code_verifier` enviado al endpoint de token). La documentación dice literalmente «You must use hex encoding of SHA256». NO verificado contra el TikTok real; si tu app es Web (no Desktop), la guía web no menciona PKCE y no sé si TikTok lo aceptará igualmente: si vuelve a fallar, copia el mensaje exacto
- status: PASS

### V-137 Diagnóstico del error «client_key» de TikTok
- requirement: poder ver qué clave se envía a TikTok y detectar confusiones habituales
- commit: cambios de esta sesión
- environment: sandbox; TikTok SIMULADO
- execution: `apps/api/test/oauth.test.ts` (máscara, avisos y respuesta de `/oauth/start`), `tests/admin-ux.test.ts`
- expected: la respuesta de inicio incluye la clave enmascarada y avisos (secret pegado, claves iguales, clave de Sandbox) sin exponer la clave entera
- observed: se cumple en los tests. La causa REAL de tu error no la puedo determinar desde aquí (no hay acceso a tu app de TikTok ni a su respuesta): se listan las causas habituales y el panel enseña la clave enviada para comparar. La regla «las claves de Sandbox empiezan por sb» es una convención que recuerdo y NO está comprobada en la documentación
- status: PASS

### V-138 Corrección: «Cannot read properties of undefined (reading 'idLabel')» al conectar
- requirement: que al pulsar «Conectar» no salga un error de JavaScript después de abrir la ventana de la red
- commit: cambios de esta sesión
- environment: sandbox con la API real y Chromium; solo se simularon las respuestas de inicio y estado de la conexión
- execution: Playwright con el diálogo real de TikTok, antes y después del arreglo; `tests/admin-ux.test.ts`
- expected: el diálogo muestra «Esperando…», la clave enviada enmascarada y los avisos
- observed: con el código de V-137 salía exactamente «Cannot read properties of undefined (reading 'idLabel')» (el panel llama al campo `fields`, no `appFields`; lo escribí mal y mi prueba de V-137 solo comprobó el servidor y el texto, no el navegador). Con la corrección sale «Se envió Client key: awab…56 (18 caracteres)…» sin errores. Aviso: cualquier cambio de interfaz debe probarse en el navegador, no solo con pruebas de texto
- status: PASS

### V-139 TikTok: producción sin aprobar y claves (lo que la documentación NO dice)
- requirement: saber si una app de TikTok en producción sin aprobar puede iniciar sesión con su client_key
- commit: cambios de esta sesión
- environment: documentación de TikTok leída (Sandbox, App Review, Login Kit web/overview, Content Posting API, registro de app, errores OAuth); sin acceso a tu app
- execution: lectura de las páginas oficiales
- expected: una respuesta clara sobre producción sin aprobar y sobre el error «client_key»
- observed: la documentación NO responde a ninguna de las dos preguntas (no menciona «Something went wrong» ni «client_key» como causa; no dice que Sandbox tenga claves distintas). Sí dice: la demo de revisión debe grabarse en Sandbox si la app nunca fue aprobada; hay que verificar la Terms URL, la Privacy URL y la Web/Desktop URL (apps creadas desde el 9-sep-2024); Web exige redirect https; Desktop admite http://127.0.0.1:PUERTO y PKCE. Se corrige un texto mío anterior que afirmaba que cada entorno tiene su propia clave (no verificado). El fallo real de tu app sigue SIN diagnosticar
- status: PASS

### V-140 Aviso de Redirect URI no https en TikTok (app Web)
- requirement: avisar cuando TikTok Web va a recibir una Redirect URI http://127.0.0.1 (no https) y mostrarla
- commit: cambios de esta sesión
- environment: sandbox con la API real y Chromium; TikTok SIMULADO
- execution: `apps/api/test/oauth.test.ts` (con y sin relé), `tests/admin-ux.test.ts`; Playwright con el diálogo real
- expected: sin relé, aviso con `OAUTH_RELAY_URL`; con relé, sin aviso; el diálogo enseña la Redirect URI enviada
- observed: se cumple (sin relé 1 aviso; con relé `warnings: []` y `redirectUri` = relé; en el navegador sale «Redirect URI enviada: http://127.0.0.1:3100/oauth/callback/tiktok…»). El error «client_key» de tu app sigue SIN diagnosticar: no sé si usas el relé en tu docker.env
- status: PASS

### V-141 Pantalla de TikTok con «client_key»: evidencia del vídeo del usuario y confirmación previa
- requirement: encontrar por qué TikTok responde «client_key» y evitar abrir TikTok a ciegas con una Redirect URI no https
- commit: cambios de esta sesión
- environment: sandbox con la API real y Chromium para la interfaz; el vídeo de tu equipo (mp4 de 58 s) se analizó fotograma a fotograma
- execution: extracción de fotogramas del vídeo; Playwright con el diálogo real y el nuevo aviso; `apps/api/test/oauth.test.ts`, `tests/admin-ux.test.ts`
- expected: el panel pide confirmar antes de abrir TikTok si la Redirect URI enviada no es https
- observed: en el vídeo, la URL de autorización llevaba `redirect_uri=http%3A%2F%2F127.0.0.1%3A3100%2Foauth%2Fcallback%2Ftiktok` (sin relé) y `client_key=aw…` de 16 caracteres, y la clave del formulario era la misma (no hay confusión con el secret); el PKCE ya no daba error. Con el cambio el panel enseña «La Redirect URI no es https…» y deja continuar solo a quien tenga una app Desktop. La causa es una HIPÓTESIS (Redirect URI http con app Web); no la he podido comprobar con TikTok ni verificar desde aquí que tu GitHub Pages esté publicado
- status: PASS

### V-142 TikTok: la demo de revisión debe grabarse con credenciales de Sandbox
- requirement: explicar por qué `npm run demo:tiktok` sigue dando «client_key» con el relé https ya configurado
- commit: cambios de esta sesión
- environment: sin acceso a tu app de TikTok; documentación ya leída (V-139) y vídeo del usuario (V-141)
- execution: ninguna prueba nueva; revisión de lo conocido y ajuste de guía y script (aviso inicial)
- expected: guía clara para usar el Sandbox en la demo
- observed: HIPÓTESIS NO CONFIRMADA: la app de producción aún no está aprobada y TikTok no acepta su clave para iniciar sesión; encaja con que el error cite solo `client_key` (no `redirect_uri` ni `code_challenge`) y con que la documentación exija Sandbox para la demo de una app nunca aprobada. La documentación NO afirma que Sandbox tenga claves propias; es lo habitual del portal. Pendiente: que pruebes con las credenciales de Sandbox y me cuentes el resultado
- status: NOT_RUN

### V-143 TikTok Sandbox/Desktop rechaza la Redirect URI de loopback
- requirement: saber si se puede registrar `http://127.0.0.1:3100/oauth/callback/tiktok` en la plataforma Desktop del Sandbox
- commit: cambios de esta sesión
- environment: documentación leída (login-kit-desktop, login-kit-overview, crear app, sandbox); la consola NO es accesible desde aquí
- execution: lectura de las páginas; la prueba la hizo el usuario en su consola
- expected: Desktop acepta loopback con puerto (según la documentación)
- observed: la consola respondió «Enter a valid redirect uri (localhost is not supported)». Contradice la documentación (que permite `localhost` y `127.0.0.1` con puerto, sin parámetros ni fragmento, con barra final en todos los ejemplos). Desconozco qué valor exacto se tecleó y si la barra final importa. Salida propuesta: plataforma Web + relé https; la documentación dice que en Sandbox solo Content Posting API exige verificar URLs
- status: PASS

### V-144 TikTok «non_sandbox_target»: el Sandbox funciona; falta añadir la cuenta como Target user
- requirement: conectar TikTok en Sandbox y entender el último error
- commit: cambios de esta sesión
- environment: URL de autorización real pegada por el usuario (clave `sb…`, Redirect URI https del relé, scope `user.info.basic,video.publish`, PKCE S256 en hexadecimal, `state` con red y puerto); TikTok SIMULADO en los tests
- execution: lectura de la URL devuelta por TikTok; `apps/api/test/oauth.test.ts` (explicación del error y página de retorno sin scripts)
- expected: el panel explica `non_sandbox_target` y dice qué hacer
- observed: la URL muestra que la app YA es aceptada (se pasó el PKCE, la clave de Sandbox y el relé; TikTok devolvió un error de cuenta, no de aplicación). Confirma las hipótesis de V-139/V-141/V-142: la demo debe usar Sandbox. El panel muestra ahora «la cuenta con la que iniciaste sesión no está en Target users…». NO probado: el resultado tras añadir la cuenta (TikTok puede tardar hasta una hora)
- status: PASS

### V-145 TikTok: «redirect_uri» al enviar https://127.0.0.1:3100 (segundo vídeo del usuario)
- requirement: entender por qué TikTok responde «redirect_uri» y evitarlo
- commit: cambios de esta sesión
- environment: vídeo del usuario analizado fotograma a fotograma; TikTok SIMULADO en los tests
- execution: lectura de la URL de autorización de TikTok en el vídeo; `apps/api/test/oauth.test.ts` (servidor con `OAUTH_REDIRECT_BASE=https://127.0.0.1:3100`)
- expected: el panel avisa antes de abrir TikTok con https hacia el propio equipo
- observed: la URL llevaba `redirect_uri=https%3A%2F%2F127.0.0.1%3A3100%2Foauth%2Fcallback%2Ftiktok` (no el relé) y `client_key=sbaw…`; TikTok citó solo `redirect_uri`. Los tests confirman el aviso (`redirectProblem: "https_loopback"`) y el diálogo de confirmación. HIPÓTESIS (no confirmada por TikTok): esa dirección no está registrada/validada en su consola; y aunque lo estuviera no funcionaría sin TLS en el panel. Volver al relé fue lo que hizo avanzar a `non_sandbox_target`
- status: PASS

### V-146 TikTok Desktop con http://127.0.0.1 aceptada por la consola: `TIKTOK_APP_TYPE`
- requirement: poder usar la Redirect URI de loopback sin relé cuando la app de TikTok es Desktop
- commit: cambios de esta sesión
- environment: sandbox; TikTok SIMULADO; la aceptación de la consola es lo que cuenta el usuario
- execution: `apps/api/test/oauth.test.ts` (servidor con `TIKTOK_APP_TYPE=desktop`); `sync-env` ya cubre la variable nueva
- expected: con `desktop`, redirect `http://127.0.0.1:3100/oauth/callback/tiktok`, PKCE, `state` sin red/puerto y sin avisos de https; con `web` (por defecto) siguen los avisos
- observed: se cumple en los tests. El usuario indica que la consola de Sandbox ahora deja guardar esa Redirect URI (antes la rechazó con «localhost is not supported»; la causa del cambio la desconozco). NO probado contra TikTok real el resto del flujo (cuenta como Target user, token, `video.publish`)
- status: PASS

### V-147 TikTok «scope»: permisos configurables
- requirement: poder aislar qué permiso rechaza TikTok
- commit: cambios de esta sesión
- environment: sandbox; TikTok SIMULADO; documentación de scopes leída
- execution: `apps/api/test/oauth.test.ts` (por defecto y con `TIKTOK_SCOPES=user.info.basic`, validación del formato), `tests/admin-ux.test.ts`
- expected: la URL lleva exactamente los scopes configurados, el diálogo los muestra y se avisa si falta video.publish
- observed: se cumple en los tests. La documentación NO dice qué error sale por un scope no habilitado ni si Sandbox admite video.publish; que ese sea tu caso es una hipótesis (el progreso del error lo apunta: ya no cita client_key ni redirect_uri). NO probado contra TikTok real
- status: PASS

### V-148 TikTok: la conexión funciona; publicar falla con `unaudited_client_can_only_post_to_private_accounts`
- requirement: entender y explicar el fallo al publicar en TikTok (vídeo del usuario)
- commit: cambios de esta sesión
- environment: vídeo del usuario (1:29) analizado; TikTok SIMULADO en los tests; documentación de Direct Post, Content Sharing Guidelines y creator info leída (la página de auditoría dio 401)
- execution: `packages/publishers/tiktok/test/tiktok.test.ts`; lectura de la documentación
- expected: el panel explica el código y qué hacer; un código desconocido no recibe explicación inventada
- observed: en el vídeo la conexión y el inicio de la publicación funcionan (hasta el `init` de Direct Post); TikTok responde 403 con ese código, que la documentación define como «Unaudited clients can only post to a private account» y las guías concretan: la cuenta debe estar en privado en el momento de publicar. Nuestro envío ya usa `privacy_level: SELF_ONLY`. «Reintentar» sin cambiar la cuenta falla igual (comportamiento correcto, pero no se explicaba). Ahora el resultado incluye la causa y la acción. La documentación NO dice dónde se pone la cuenta en privado; la ruta Perfil → ☰ → Ajustes y privacidad → Visibilidad → Cuenta privada se comprobó con tres capturas del usuario (5-dic-2026, TikTok en español; el perfil muestra «Tu cuenta es privada»). NO probado contra TikTok real
- status: PASS

### V-149 Demo de TikTok: espera infinita corregida y publicación privada sin enlace
- requirement: que la demo termine al publicarse y que el panel explique que una publicación privada de TikTok no tiene enlace
- commit: cambios de esta sesión
- environment: sandbox con la API real y Chromium; lista de publicaciones simulada; ffmpeg real para el montaje
- execution: prueba de `waitForPublished` (exportada por el guion) contra el panel real con tres escenarios; comprobación de la nota en la tabla; prueba del comando de montaje con dos vídeos sintéticos
- expected: la espera acaba al ver «Publicada» o «Fallida» y nunca supera el tope; la nota aparece cuando no hay enlace
- observed: «publica» terminó a los 2 s (3 consultas, recargando la lista), «falla» se detectó y «nunca» agotó el tope de 6 s fijado en la prueba (7 consultas). La causa de la espera larga: el guion buscaba el texto «PUBLISHED»/«Publicado» pero el panel dice «Publicada», y la lista no se refrescaba sola. La fila de TikTok sin enlace muestra la nota del candado. El montaje final produjo 1280×720 de la duración sumada. NO probado con TikTok real (la parte de TikTok la grabaste tú) ni que `ffmpeg` de tu equipo tenga los mismos códecs
- status: PASS

### V-150 Pantalla de publicación de TikTok según las Content Sharing Guidelines
- requirement: cumplir lo que TikTok pide en la UI para la demo y la auditoría (nickname, privacidad a mano, interacciones, contenido comercial, música, consentimiento)
- commit: cambios de esta sesión
- environment: sandbox con la API real, PostgreSQL de test (migración 0006) y Chromium; TikTok SIMULADO; guías y referencias de Direct Post / creator info leídas el 5-dic-2026
- execution: `packages/publishers/tiktok/test/tiktok.test.ts` (9), `apps/api/test/tiktok-post.test.ts` (5, BD), `tests/admin-ux.test.ts`; Playwright con la pantalla real (9 pasos)
- expected: botón bloqueado hasta cumplirlo todo; privacidad sin valor por defecto; interacciones sin marcar y desactivadas si el creador las desactivó; divulgación apagada; textos de la guía; el servidor rechaza sin consentimiento u opciones; el publicador respeta `creator_info`
- observed: se cumple todo en los tests y en el navegador (botón deshabilitado al inicio, con privacidad aún bloqueado por el consentimiento, con divulgación activada y sin elegir bloqueado con el texto de la guía, «Branded content» + «Solo yo» bloqueado con «Branded content visibility cannot be set to private.», y al final se envió `{privacy: SELF_ONLY, allowComment: true, …, yourBrand: true}` con `consent: true`). NO probado contra TikTok real: los campos `brand_content_toggle`/`brand_organic_toggle` los recoge la documentación pero su columna «obligatorio» era ambigua; la UI no permite editar el texto antes de publicar («should» en la guía); hay que quitar la marca de agua (`WATERMARK=false`) para cumplir «sin logotipos»; no se leyeron las páginas de Music Usage Confirmation ni Branded Content Policy ni la de requisitos de auditoría (401)
- status: PASS

### V-151 Revisión del primer vídeo de demostración completo (36a82fac, 1:24, 2,7 MB)
- requirement: decidir si el vídeo se puede enviar a TikTok
- commit: cambios de esta sesión
- environment: vídeo del usuario analizado fotograma a fotograma (17 fotogramas, uno cada 5 s) con ffprobe/ffmpeg
- execution: revisión visual frente a la lista de requisitos de TikTok y de privacidad
- expected: se ve el flujo completo incluida la pantalla de publicación con nickname, privacidad a mano, interacciones, música y consentimiento, y el resultado
- observed: formato válido (mp4, H.264, 1280×720, 84 s, 2,7 MB), conexión con Login Kit y cuenta conectada bien mostradas, secreto oculto. PERO el paso de publicar muestra el rótulo «(No hay cuenta de TikTok activa o el vídeo no está aprobado)» porque el vídeo elegido ya estaba publicado en TikTok (casilla desactivada, etiqueta «Publicado»): NO aparece la pantalla de publicación, y el resultado final es una publicación antigua (hace 33 min). La parte del móvil aún no está añadida. Conclusión: no subir este vídeo. Se corrige el guion para que busque un vídeo publicable y se detenga con un mensaje si no lo hay
- status: PASS

## Entorno de desarrollo (sandbox)

### V-040 Red del sandbox
- requirement: saber qué fuentes externas se pueden probar aquí
- commit: n/a
- environment: sandbox
- execution: `curl` a cada host
- expected: —
- observed: **bloqueados** (HTTP 403 del proxy): `api.openverse.org`, `commons.wikimedia.org`, `upload.wikimedia.org`; la API de Microsoft de Edge TTS no resuelve. **Accesibles**: registro npm, GitHub (git y `raw.githubusercontent.com`), PyPI, pip. Cambiar ajustes del repositorio en GitHub (rama por defecto) devuelve 403
- status: PASS

### V-041 Infraestructura de tests con PostgreSQL
- requirement: ejecutar tests reales de base de datos de forma segura
- commit: 535c472
- environment: sandbox
- execution: PostgreSQL 16 y Redis locales; tests con `TEST_DATABASE_URL`
- expected: aislamiento
- observed: el directorio de datos de PostgreSQL **no** puede estar en el scratchpad (el permiso cambia y aborta con PANIC): usar `/var/lib/pgtest` (propietario `postgres`); la base de tests debe acabar en `_test` (protección en `assertTestDatabase`); los ficheros con BD comparten esquema, por eso `fileParallelism: false`
- status: PASS

### V-042 Suite de tests y CI
- requirement: calidad mínima en cada commit
- commit: 535c472
- environment: sandbox + GitHub Actions
- execution: `npm run typecheck`; `npx vitest run` (con y sin servicios); CI
- expected: todo en verde
- observed: sin servicios 88 pasan y 26 se omiten; con PostgreSQL, Redis y render real, 42 de los tests de render pasan; CI en verde; `npm audit` sin vulnerabilidades
- status: PASS

### V-043 Playwright en el sandbox
- requirement: capturar hojas de contacto para revisión visual
- commit: n/a
- environment: sandbox
- execution: script ESM con `import "playwright"` y script CJS con `require("playwright")`
- expected: —
- observed: ESM falla (`ERR_MODULE_NOT_FOUND`); **CJS funciona** desde cualquier carpeta
- status: PASS

## Decisiones de diseño a preservar

- **La IA nunca escribe HTML ni JavaScript que se ejecute en el render.** Escribe un plan declarativo (JSON validado) que
  compila nuestro código a HTML/GSAP; así no puede elegir rutas, acceder a la red ni ejecutar nada (WORKING_PROTOCOL:
  *no puede elegir rutas arbitrarias*). Calidad: `hyperframes lint`/`check` sobre lo generado, con respaldo determinista.
- **Todo texto mostrado debe figurar literalmente en la fuente** (hechos, lugar, cifras, palabras destacadas, citas).
- **Sin retratar a personas reales**: solo iconos de oficio genéricos; el nombre, si aparece, es texto literal.
- **Iconos profesionales por defecto; el emoji es un toque opcional** (`emoji:<clave>`). La IA no escribe claves: da un nombre libre
  y `resolveIcon` lo resuelve o lo descarta.
- **Doble aprobación** (guion y vídeo final) en `review_all`; `UNKNOWN` en publicación nunca se reintenta a ciegas.

### V-152 Desconectar la cuenta de TikTok y segundo vídeo de demostración (64a59371)
- requirement: poder repetir la demo desde cero (desconectar → conectar → publicar) y detectar vídeos de demostración inservibles
- commit: ver historial (fix(tiktok): desconectar olvida los ajustes del creador)
- environment: sandbox (PostgreSQL y Redis locales de tests, TikTok simulado)
- execution: `apps/api/test/tiktok-post.test.ts` (nueva prueba: desconectar deja `enabled=false`, credenciales `{}` y vacía la caché de 30 s de `creator_info`); suite completa 67 ficheros / 571 pruebas; revisión con ffmpeg del vídeo 64a59371 (1:27, 4,2 MB)
- expected: tras desconectar no queda token ni ajustes del creador; el guion avisa si la publicación falla
- observed: PASS en tests. Antes del cambio la caché del creador sobrevivía 30 s a la desconexión (cuenta eliminada → seguía respondiendo). El vídeo 64a59371 ya mostraba la pantalla de TikTok completa, pero acababa con la publicación FALLIDA (`unaudited_client_can_only_post_to_private_accounts`, la cuenta ya no era privada), sin la parte del móvil y con avisos de ayuda en español en el diálogo de conexión (ahora el guion los oculta). NOT_RUN: la demo completa de conexión en vivo contra TikTok Sandbox.
- status: PASS (tests) / NOT_RUN (demo real)

### V-153 Avisos plegables en «Conectar», nombres largos de cuenta y política de TikTok en lenguaje claro
- requirement: modal de conexión de TikTok menos denso; nombres de cuenta largos sin romper el diseño; política de TikTok comprensible
- commit: ver historial (feat(panel): avisos plegables…)
- environment: sandbox (Chromium con Playwright contra la API real con TikTok simulado; PostgreSQL y Redis de tests)
- execution: servidor temporal con una cuenta de TikTok de nombre muy largo y un vídeo aprobado; captura del modal y de «Publicar en tus cuentas»; suite completa 67 ficheros / 574 pruebas
- expected: avisos plegados con título corto; nombre recortado con «…» en la fila y partido en el panel; frase exigida por TikTok intacta
- observed: PASS. 3 avisos plegados al abrir (0 abiertos), se despliegan al pulsar; la fila de la cuenta recorta el nombre (completo al pasar el ratón) y sin desbordamiento horizontal de la página; nickname y usuario largos se parten dentro del panel. «En palabras simples» se añade DEBAJO de la frase de TikTok, que no se cambia. NOT_RUN: pantallas reales de TikTok y revisión humana en móvil.
- status: PASS

### V-154 Demo de TikTok a pantalla completa (1920×1080)
- requirement: grabar la demo a pantalla completa
- commit: ver historial (feat(demo): pantalla completa…)
- environment: sandbox (Chromium headless con Playwright, ffmpeg)
- execution: grabación de prueba con el mismo contexto (viewport y recordVideo 1920×1080, rótulo escalado ×1,5) convertida con el mismo `ffmpeg`; unión con un vídeo vertical de prueba con el comando de la guía
- expected: mp4 1920×1080; la unión conserva 1920×1080
- observed: PASS (1920×1080 en ambos). NOT_RUN: la ventana headed `--start-fullscreen` (solo comprobable en tu equipo; si tu pantalla es menor de 1920×1080 usa `DEMO_SIZE=1280x720`), el peso real de la demo completa y una grabación completa contra TikTok.
- status: PASS (tamaño) / NOT_RUN (ventana real)

### V-155 El error `unaudited_client_can_only_post_to_private_accounts` no era (solo) la privacidad de la cuenta
- requirement: averiguar por qué la demo seguía fallando con la cuenta ya privada
- commit: ver historial (fix(tiktok): la demo elige «Solo yo»…)
- environment: sandbox (revisión de fotogramas del vídeo 64a59371 con ffmpeg); TikTok real NO consultado
- execution: fotograma de la pantalla de publicación de la demo (~95 s)
- expected: privacidad elegida = «Solo yo»
- observed: la demo eligió «Seguidores» (`selectOption({index:1})` toma la primera opción que ofrece TikTok, no la de «Solo yo»). Es la causa más probable del rechazo, por coherencia con el primer éxito (cuando se enviaba siempre SELF_ONLY), pero NO está confirmada contra TikTok: no se ha repetido la publicación. El texto de ayuda anterior atribuía el error solo a la cuenta pública (hipótesis mía de la documentación) y era incompleto. Ahora la demo elige `SELF_ONLY`, el panel avisa si se elige otra privacidad y la ayuda menciona ambas causas.
- status: PASS (cambio y pruebas) / NOT_RUN (publicación real tras el cambio)

### V-156 Aprobar en «Revisión» saltaba la pantalla de TikTok (corregido)
- requirement: la pantalla de TikTok (privacidad, permisos, consentimiento) debe aparecer SIEMPRE que se vaya a publicar en TikTok
- commit: ver historial (fix(tiktok): Revisión también exige la pantalla de TikTok…)
- environment: sandbox (PostgreSQL y Redis de tests, TikTok simulado, Chromium con Playwright)
- execution: fallo reportado por el usuario («al seleccionar TikTok no aparece nada de los puntos a marcar y publica»); código revisado: «Revisión → Aprobar y publicar» (`POST /v1/articles/:id/video-decision`) no pasaba por `checkTikTokPublish` y `decideVideo` creaba el envío sin ajustes; TikTok viene marcado de serie en Revisión (envíos pendientes). Corrección: el panel de TikTok pasa a un componente común (`ttKit`) usado en Vídeos y en Revisión; el botón «Aprobar y publicar» (y la tecla A) quedan bloqueados hasta completarlo; el servidor rechaza con 400 `tiktok_options_required` cuando falta algo, también si no se indica lista de cuentas; los ajustes se guardan en el envío. Pruebas: `tiktok-review.test.ts` (5 peticiones rechazadas sin cambiar nada; aprobada con ajustes → `options` guardado) y recorrido real en Chromium (panel visible, botón deshabilitado hasta elegir privacidad y consentir, `options` guardado en la BD).
- expected: sin ajustes elegidos a mano no se aprueba ni se encola nada para TikTok
- observed: PASS. LIMITACIONES conocidas: la publicación automática sin revisión humana (modo `auto`) y la CLI (`video:approve`) siguen enviando a TikTok con los valores seguros por defecto (SELF_ONLY, todo desactivado) y sin consentimiento por publicación; no se ha cambiado. NOT_RUN: publicación real en TikTok.
- status: PASS (tests y navegador) / NOT_RUN (TikTok real)

### V-157 Tercer vídeo de demostración (3d17034f): flujo completo correcto; falta la parte del móvil
- requirement: comprobar si la demo ya se puede subir a TikTok y publicar un ejemplo en la documentación sin datos sensibles
- commit: ver historial (docs(tiktok): ejemplo grabado…)
- environment: sandbox (revisión de fotogramas con ffmpeg); TikTok real no consultado por mí
- execution: 24 fotogramas + capturas a 1280 px de la conexión, la autorización, la pantalla de publicación y el resultado
- expected: conexión, pantalla de TikTok completa (privacidad a mano, permisos, música, consentimiento), publicación «Publicada», sin secretos
- observed: PASS en el flujo: 1920×1080, 2:00, 4,1 MB; se ve la conexión desde cero, la autorización de Sandbox, el panel con «Solo yo», comentarios marcado, dúo/stitch desactivados, divulgación apagada, consentimiento, y la publicación «Publicada» (solo para ti). Pendientes: (1) el rótulo final dice que el móvil está añadido y NO lo está; (2) la etiqueta «Falló» de un intento anterior aparece junto a TikTok al publicar; (3) el diálogo de conexión muestra textos de ayuda en español; (4) la demo recorre vídeos hasta encontrar uno publicable (se ve saltar). Datos sensibles vistos: Client key de Sandbox (visible) y código QR de inicio de sesión; el secreto sale enmascarado. Documentación: tres capturas de una copia con ambos pixelados (ffmpeg) en `docs/media/tiktok-demo-*.png`; el `.mp4` no se sube (el repositorio ignora `*.mp4`).
- status: PASS (flujo) / NOT_RUN (aceptación por TikTok)

### V-158 Parallax por profundidad en CPU (opción «Parallax»)
- requirement: fotos de fondo con profundidad e iluminación en movimiento sin GPU, activables por vídeo
- commit: ver historial (feat(parallax): …)
- environment: sandbox (4 núcleos, sin GPU, Node 22, cargo 1.97, ffmpeg, Chromium con Playwright)
- execution: (1) Depth Anything V2 Small q4f16 (del paquete npm `img-auto-parallax` 0.3.2, SHA-256 comprobado) con `onnxruntime-node` 1.31.1 en CPU sobre un recorte de fotos reales: mapa coherente (estatua/engranaje/guardia separados), 0,5–0,7 s por foto (≈ 1 s con ffmpeg y E/S); (2) nodo `par` en `cms-render` (trazado sobre el mapa + normales + luz + niebla): 5 pruebas unitarias de Rust (desplazamiento por capas, oclusión, luz, niebla, normales) y render real 1080×1920 de 4 s: ≈ 67 ms/fotograma (8,1 s) frente a ≈ 20 ms sin parallax; vídeo completo de 8 s con textos: 21,3 s con parallax frente a 10,8 s sin él; (3) plano TS (`buildNativePlan` emite `par` solo con `depthPath`), worker (profundidad por foto, omitida con aviso si falta motor nativo/modelo/librería o falla una foto; apagado por defecto), API (`parallax` en el detalle y en el PATCH, `parallaxReady`), panel en Chromium (interruptor en Fondos con aviso según haya o no modelo) y pruebas Vitest nuevas
- expected: el efecto funciona en CPU, es opcional y nunca rompe el vídeo
- observed: PASS. El efecto se ve en fotogramas con distinta posición de cámara y luz; en el vídeo final lo atenúa el velo oscuro de contraste de los subtítulos. NOT_RUN: una foto real de un banco de imágenes de extremo a extremo (las pruebas usaron recortes de fotos y una imagen sintética: el sandbox no tiene fotos libres), Windows, el modelo en el instalador/Docker (solo `npm run parallax:setup`), `onnxruntime-node` ocupa ≈ 570 MB en `node_modules` (binarios de todas las plataformas) cuando se instala.
- status: PASS (funcional) / NOT_RUN (Windows, foto real de banco, Docker)

### V-159 Parallax en Docker (opcional, `PARALLAX=true`)
- requirement: poder usar el parallax con la instalación «todo en 1» (el comando de `npm run parallax:setup` en el equipo no llega al contenedor)
- commit: ver historial (feat(docker): parallax opcional…)
- environment: sandbox sin demonio de Docker (no se pudo construir la imagen)
- execution: el paso `RUN` del `Dockerfile` se extrajo y se ejecutó como script `sh` en un directorio temporal con `NODE_ENV=production` y un proyecto con una dependencia de desarrollo; `onnxruntime-node` 1.31.1 se instaló con `--ignore-scripts` y cargó el modelo en CPU; el compose se analizó como YAML
- expected: instala solo la arquitectura de la imagen, no borra las dependencias de desarrollo (`tsx`), verifica el SHA-256 del modelo
- observed: PASS en la simulación (sintaxis sh correcta; `is-odd` de desarrollo se conserva; solo queda `linux/x64`; «SHA-256: OK»; sesión de inferencia creada sin el script de postinstalación). NOT_RUN: `docker build` real (sin demonio), la imagen resultante, ARM, y el efecto dentro del contenedor (sistema de ficheros de solo lectura con `/tmp` en tmpfs).
- status: NOT_RUN (construcción real) / PASS (simulación)

### V-160 Parallax: bordes más limpios y subtítulos a la zona segura
- requirement: quitar los «cortes» de píxeles que se veían en el parallax (vídeo del usuario 377661dc, 1080×1920, 19,5 s, 24 fps) y subir los subtítulos para que no los tapen los textos fijos de las redes
- commit: ver historial (fix(parallax): …)
- environment: sandbox (CPU 4 núcleos); vídeo del usuario revisado con ffmpeg
- execution: fotogramas del vídeo (el efecto se ve; en el segundo y tercer plano se aprecian escalones y un doble contorno oscuro en los bordes de lo cercano). Causa: el trazado usaba como máximo 14 pasos con saltos de 2–3 px y profundidad sin interpolar. Cambios: hasta 20 pasos de ≈ 1 px con refinado lineal entre los dos últimos niveles, profundidad interpolada en el resultado, mapa más suavizado (3,5 px) y amplitud 2,6 % del ancho (antes 3 %). Medido con la misma escena de prueba: 8,1 s (antes) → 25,4 s (pasos de 0,5 px) → 11,0 s (versión final) para 120 fotogramas. Subtítulos: `capBottom` 250 → 440 (el texto acaba en y ≈ 1480 de 1920 en vez de 1670)
- expected: bordes continuos y subtítulos por encima de la zona que tapan TikTok/Reels/Shorts
- observed: PASS en comparación de recortes (antes/después) y en un fotograma del plan completo (subtítulos en y ≈ 1380–1470). Persiste, atenuado, el «estiramiento» oscuro junto a los bordes de lo cercano: no hay información detrás de los objetos. La zona segura de cada red es una estimación mía (no consulté sus especificaciones oficiales ni las comprobé en la app). El pie de «Fuente/Imagen ilustrativa» sigue abajo (puede quedar tapado por la interfaz de la red).
- status: PASS (comparación visual) / NOT_RUN (vídeo real en cada red)

### V-161 Gráficos de datos sin tapar los subtítulos; voz configurable (ritmo, tono, respaldo, muestras)
- requirement: (1) con los subtítulos más arriba (V-160) la tarjeta «DATOS» los pisaba (vídeo del usuario f31ff5bf); (2) «la voz suena robótica; debe ser más humana y de noticiero de España»
- commit: ver historial (fix(layout)… / feat(tts)…)
- environment: sandbox (sin acceso a Edge TTS: `speech.platform.bing.com` no responde desde aquí → no se puede generar ni oír audio)
- execution: (1) causa: la tarjeta de datos ocupaba y = 960–1480 y los subtítulos pasaron a empezar en ≈ 1348. Cambios: escena (stage) de 900 → 870 px de alto (acaba en 1340), escena encogida a 0,46 mientras sale la tarjeta, filas más compactas y la tarjeta se coloca justo por encima de los subtítulos (mínimo: bajo la escena encogida). Comprobado con render real 1080×1920 (4 filas y 1 cifra): sin solape. (2) voz: nuevas `TTS_RATE`/`TTS_PITCH` (Edge TTS `--rate`/`--pitch`, validadas), voz de respaldo si la elegida falla, y `npm run cms -- tts:samples` que genera un mp3 por voz de España para elegir. Pruebas: ritmo/tono viajan a la CLI, el respaldo se usa, se rechazan valores raros
- expected: tarjeta y subtítulos no se pisan; poder ajustar y elegir la voz
- observed: PASS en (1) y en las pruebas de (2). NO se puede afirmar que la voz suene «más humana»: no la he oído (no hay acceso a Edge TTS desde el sandbox) ni se ha cambiado la voz por defecto (Elvira, es-ES). No se normaliza el texto hablado (p. ej. «15 %» → «15 por ciento») a propósito: los subtítulos salen de los tiempos de las palabras habladas y alterarían el texto que se ve. NOT_RUN: `tts:samples` contra el servicio real; la lista de voces es la que conozco de Microsoft y alguna puede no estar disponible en Edge.
- status: PASS (diseño y pruebas) / NOT_RUN (audio real)

### V-162 Barra de progreso arriba (color principal)
- requirement: barra de progreso en la parte superior del vídeo con el color principal (pedida a partir de dos Shorts de un canal de bolsa)
- commit: ver historial (feat(video): barra de progreso…)
- environment: sandbox; render nativo real y HTML de HyperFrames generado (sin Chrome)
- execution: nodo de pista tenue + relleno con la paleta que escala de 0 a 1 durante toda la duración, añadido el último (por encima del gancho); mismo elemento en HyperFrames; `PROGRESS_BAR=true|false` (por defecto sí). Fotogramas a 1 s, 5 s y 9 s de un vídeo de 10 s: relleno al ≈ 10 %, 50 % y 90 %. Pruebas Vitest (nativo, desactivable, HyperFrames)
- expected: la barra avanza de izquierda a derecha en todo el vídeo, con el color de la paleta
- observed: PASS en nativo (fotogramas) y en pruebas; HyperFrames solo con el HTML generado (NOT_RUN: render con Chrome). NO he podido ver los dos Shorts del usuario (YouTube no es accesible desde el sandbox ni desde el agente de lectura web), así que el grosor (12 px) y la posición son una elección mía, no copiada de ellos.
- status: PASS (nativo) / NOT_RUN (HyperFrames real, comparación con los Shorts)

### V-163 Contexto predeterminado por cuenta (canal de bolsa) y cuellos de botella del render
- requirement: (1) fijar en Cuentas un contexto predeterminado para un canal de bolsa (datos de bolsa + noticias asociadas, gráfico con datos reales del día; vídeos de ≈ 40 s); (2) «fieles al rendimiento (×100): ajustar desde el core los cuellos de botella»
- commit: ver historial (feat(context)… / perf(render)…)
- environment: sandbox (4 vCPU Xeon 2,3 GHz, sin GPU); los Shorts del usuario NO se pudieron ver (YouTube inaccesible)
- execution: (1) contexto guardado en `system_settings` (clave `channel_context:<cuenta>`; no en `social_accounts.config`, que se reescribe al reconectar): texto ≤ 1500, duración 20-90 s, una sola cuenta «predeterminada»; API GET/PUT/DELETE `/v1/admin/accounts/:id/context`; el worker de análisis lo lee y la IA recibe la instrucción (`<contexto_canal>`, la veracidad manda) y el intervalo de palabras de la duración (40 s → 82-106 palabras, 2,4 palabras/s; `num_predict` sube para guiones largos); botón «Contexto» en Cuentas con plantilla de bolsa; pruebas de API, de IA y de worker. (2) medido con un vídeo de 40 s (984 fotogramas, 3 fotos, tarjeta de datos): 33,7 s de render; tras ocultar el fondo animado cuando hay fotos opacas (nunca se ve) y evitar la máscara de recorte de un grupo que ya cubre el lienzo: 28,4 s (−16 %; por fotograma, un solo hilo: 64-73 → 50 ms). Con parallax ≈ ×1,7-2 sobre eso. En el worker, la voz, las fotos (con su mapa de profundidad), el logotipo, el sticker y los datos reales (bolsa, marcador…) se lanzan a la vez en vez de sumarse (prueba: las fotos empiezan antes de que acabe la voz)
- expected: contexto aplicado a los vídeos nuevos; menos tiempo total por vídeo
- observed: PASS en pruebas y en el render. LO QUE NO SE CONSIGUE: ×100. Ya estaba medido (V-070/V-073): el nativo es ≈ 6× más rápido que HyperFrames; con 4 núcleos el dibujo de fotogramas en CPU es el techo (≈ 28 s para 40 s de vídeo aquí; sin cambiar la calidad). El mayor margen restante es dibujar en GPU (no implementado) o bajar fps/resolución. No medido: la mejora de latencia por el paralelismo (depende de la red del usuario), ni en el equipo del usuario.
- status: PASS (funcional) / NOT_RUN (equipo del usuario, Shorts de referencia)

### V-164 GPU opcional para el motor nativo (`RENDER_NATIVE_GPU`)
- requirement: poder ejecutar el render en GPU con una variable de entorno (Docker incluido), sin romper nada si no hay GPU
- commit: ver historial (feat(gpu): …)
- environment: sandbox SIN GPU y sin controlador Vulkan (ni se pudo instalar uno por software): el shader NO se ha ejecutado
- execution: `gpu.rs` (wgpu 31, shader WGSL del parallax = mismo algoritmo que la CPU, búferes subidos una vez, comprobación inicial GPU↔CPU con un fotograma de 96×64); flag `--gpu on` y `cms-render --gpu-selftest`; `RENDER_NATIVE_GPU` en config/worker/compose/env; `docker-compose.gpu.yml` (reserva de GPU NVIDIA) y `libvulkan1` en la imagen. Pruebas: el WGSL se valida con naga (13 pruebas de Rust, incl. esa); sin adaptador el binario avisa («sin adaptador… se dibuja en CPU») y el render termina igual en CPU (120 fotogramas, 10 s); el flag solo viaja si la variable está activa (Vitest)
- expected: con GPU, el parallax se calcula allí y coincide con la CPU; sin GPU, nada cambia
- observed: PASS en el fallback y en la validación del shader. NOT_RUN y SIN GARANTÍA: el shader en una GPU real (puede haber errores que solo salgan al ejecutarlo; por eso existe la comprobación inicial contra la CPU y `--gpu-selftest`), la velocidad ganada (no medida) y Docker con GPU. Aviso: en WSL2 NVIDIA no ofrece Vulkan, así que dentro de Docker Desktop (Windows) lo esperable es NVENC sí y parallax en GPU no. Solo acelera el parallax; el resto del dibujo sigue en CPU.
- status: PASS (fallback, validación) / NOT_RUN (GPU real, Docker con GPU)

### V-165 GPU real: el parallax en la RTX 5060 Ti (salida pegada por el usuario)
- requirement: comprobar el shader de parallax en una GPU real (V-164 no pudo ejecutarlo)
- commit: 92fcab8 (binario `cms-render-win-x64.exe` de la pre-versión `native-latest`, instalado con `update.ps1`)
- environment: Windows del usuario, NVIDIA GeForce RTX 5060 Ti, Vulkan
- execution: `native\bin\cms-render.exe --gpu-selftest`
- expected: adaptador reconocido, coincidencia con la CPU y mejora de velocidad
- observed: «GPU: NVIDIA GeForce RTX 5060 Ti (DiscreteGpu, Vulkan)», «comprobación inicial contra la CPU: correcta» y, a 1080×1920, **CPU 51,4 ms/fotograma (todos los hilos) frente a GPU 3,2 ms/fotograma incluida la copia a la CPU (≈ 16×)**. Es el paso del parallax, no el vídeo entero: el resto del dibujo sigue en CPU. NO medido todavía: un vídeo completo con `RENDER_NATIVE_GPU=true`.
- status: USER_REPORTED

### V-166 Formato de bolsa (dossier): tema → dossier verificado → vídeo
- requirement: a partir de un tema, analizar noticias, extraer hechos veraces y montar un vídeo como los Shorts de referencia (gancho con cifra, gráfico con hechos, balance, veredicto, ranking)
- commit: ver historial (feat(bolsa): …)
- environment: sandbox (sin acceso a noticias ni a Twelve Data/Binance ni a YouTube; sin Ollama): búsqueda, lectura y series SIMULADAS; render real de los fotogramas con el binario nativo; Chromium para el panel
- execution: referencias: dos vídeos del usuario (66 s y 73 s, 720×1280, 30 fps) estudiados por fotogramas. `@cms/dossier` (16 pruebas: fechas, cifras con signo, sesión elegida, verificación, gancho, balance, veredicto, ranking, tema→dossier, recálculo del día del render, concurrencia), escenas nativas (5 pruebas de estructura y render real revisado a ojo), API `POST /v1/admin/sources/dossier` y `/create` (3 pruebas), worker (prueba de extremo a extremo: el dossier se adjunta al análisis, el render usa el precio de HOY y no busca fotos), panel (flujo real en Chromium: «Bolsa: analizar tema» → propuesta con hechos ✓/⚠ y botón crear)
- expected: cifras solo de series reales, hechos contrastados, vídeo parecido al de referencia
- observed: PASS en pruebas y en el render. LO QUE NO SE HA VERIFICADO: noticias y series reales (la extracción de fechas y cifras por reglas puede fallar con frases complejas o en otros idiomas), que el guion de la IA use bien los datos (sin Ollama), el audio y el ritmo, la comparación fina con tus vídeos (solo vi fotogramas), el panel «crear» (pide Ollama), y todo en el equipo del usuario. NO IMPLEMENTADO: datos oficiales (BCE/Fed/INE), etiquetas con el nombre del protagonista del hecho, instrumentos como Brent, plata o IBEX, más de 3 valores.
- status: PASS (pruebas, render) / NOT_RUN (datos reales, equipo del usuario)

### V-167 GPU NVIDIA dentro de Docker (salida pegada por el usuario)
- requirement: que el contenedor `workers` vea la GPU (`docker-compose.gpu.yml` vía `COMPOSE_FILE` en `docker.env`)
- commit: 4e668e0
- environment: Windows del usuario, Docker Compose v2 (Docker Desktop / WSL2), NVIDIA GeForce RTX 5060 Ti
- execution: `docker compose --env-file docker.env exec workers nvidia-smi`
- expected: el contenedor ve la GPU (nvidia-smi) con la reserva de docker-compose.gpu.yml
- observed: `nvidia-smi` funciona dentro del contenedor (controlador 620.73, CUDA 13.5, RTX 5060 Ti, procesos `/Xwayland` de WSL). Eso confirma la reserva y la capacidad `utility`. NO comprobado todavía: NVENC en `ffmpeg` del contenedor ni Vulkan (`cms-render --gpu-selftest`), que en WSL2 se espera que no encuentre adaptador.
- status: USER_REPORTED

### V-168 NVENC sí, Vulkan no, dentro de Docker en WSL2 (salida pegada por el usuario)
- requirement: saber qué parte de la GPU llega al contenedor `workers`
- commit: 06d895e
- environment: Windows del usuario, Docker Compose v2 (WSL2), RTX 5060 Ti; ffmpeg 5.1 de la imagen (Lavc 59.37)
- execution: `ffmpeg -f lavfi -i testsrc2=s=1280x720:d=2 -c:v h264_nvenc -f null -` y `/opt/cms/cms-render --gpu-selftest`
- expected: NVENC disponible en el ffmpeg del contenedor; Vulkan probablemente no en WSL2
- observed: **NVENC funciona** (50 fotogramas, 3,56× tiempo real). **El motor nativo no ve ningún adaptador** («No suitable graphics adapter found… vulkan drivers/libraries could not be loaded»): en WSL2 no hay Vulkan de NVIDIA en el contenedor, como se esperaba; el render sigue en CPU sin error. Fuera de Docker el parallax en GPU sí funciona (V-165).
- status: USER_REPORTED

### V-169 Falso aviso «Contexto: «mayor» aparece sin nombre» en español (corregido)
- requirement: entender y arreglar el aviso «Contexto: «mayor» aparece sin nombre» que salía en un guion en español
- commit: ver historial (fix(ai): «mayor» solo es cargo en inglés)
- environment: sandbox; lectura del código y pruebas
- execution: `missingContext` busca cargos (concejal, portavoz, ministro, alcalde, director… y, en inglés, mayor) en el TEXTO DE LA FUENTE sin un nombre propio de dos palabras a ≤ 70 caracteres detrás o ≤ 40 delante. «mayor» estaba en la lista de cargos por el inglés («alcalde»), pero en español es el adjetivo más común («la mayor subida»): falso positivo. Ahora solo cuenta como cargo si el idioma de la fuente es inglés. El aviso es informativo (no bloquea la publicación)
- expected: sin aviso con «mayor» en español; con aviso solo cuando de verdad falta el nombre de un cargo
- observed: PASS (pruebas: español sin aviso, inglés con y sin nombre, «portavoz» sin nombre sigue avisando)
- status: PASS

### V-170 Editor de vídeo compacto, contexto por vídeo y bolsa española (revisión de la prueba del usuario)
- requirement: (1) elegir el contexto/plantilla del canal al crear y verlo en el editor; (2) editor más compacto y usable (fotos del último render junto al vídeo, noticia original al lado, paleta, cuentas marcadas, fondos alineados, cambiar una foto concreta); (3) que un texto que habla del Ibex 35 saque datos de bolsa y gráfico
- commit: ver historial (feat(editor): …)
- environment: sandbox; Chromium con Playwright sobre un vídeo sembrado; Yahoo Finance SIMULADO (sin red)
- execution: (1) `resolveArticleContext` (elegido → predeterminado → ninguno), `context_used:<id>` guardado al analizar, selector en las tres vías de creación (noticia, texto, dossier), cabecera del editor; (2) recorrido real en Chromium: 3 fotos del último render junto al vídeo y sin la tarjeta antigua, 14 párrafos de la noticia con buscador y «＋ al texto» (el guion crece), paleta visible, portada plegada, cuenta pendiente marcada, 2 fondos fijados con clics, «↻» + otra foto = sustitución del primero, controles a la misma altura (alineados), sin errores de consola; (3) catálogo con IBEX 35 y 15 valores españoles y proveedor `yahoo` (cierres nulos descartados, 429 → aviso), 3 pruebas nuevas
- expected: lo anterior sin regresiones
- observed: PASS. LO QUE NO SE HA VERIFICADO: Yahoo Finance real (endpoint no oficial, puede bloquear), cómo queda en tu pantalla y en móvil, y que el guion use bien el contexto elegido (sin Ollama). La prueba del usuario no sacaba gráfico porque el IBEX no estaba en el catálogo (solo valores de EE. UU. y cripto): ahora sí; NO se comprueban todavía las cifras del guion contra la serie («19.600 puntos», «0,04 %»): siguen avisando como «no aparecen en la fuente».
- status: PASS (pruebas, navegador) / NOT_RUN (Yahoo real, equipo del usuario)

## V-171 · Editor: portada visible, noticia plegada y foto repetida alterna

- Requisito: la portada debe verse con peso; la noticia original queda plegada abajo; elegir la misma foto por dos vías (render y Pixabay) no da «repetida».
- Commit: ver historial (feat(admin) editor portada/noticia/duplicados).
- Entorno: contenedor Linux, vitest estático sobre `app.js`/`app.css`.
- Ejecución: `npx vitest run tests/admin-ux.test.ts tests/verified.test.ts`; `npx tsc --noEmit`.
- Esperado: las cadenas/estructura nuevas existen y las pruebas pasan.
- Observado: 42 pruebas OK, tsc sin errores.
- Estado: PASS para lo estático. NOT_RUN: comprobación en Chromium de este cambio concreto y en la pantalla del usuario.

## V-172 · Dossier: valores fuera del catálogo, comparativa base 100 y movimiento continuo

- Requisito: gráficos no limitados a una lista fija; varios gráficos en orden de mención con comparativa; dinamismo constante.
- Commit: ver historial (feat(dossier) valores dinámicos, comparativa y movimiento).
- Entorno: contenedor Linux sin red; vitest con red simulada; binario `cms-render` de `native/cms-render/target/release` para fotogramas.
- Ejecución: `npx vitest run packages/market packages/dossier packages/renderer`; render de un plan de 2 valores con `cms-render --snap` y revisión visual de los fotogramas (gráfico NVDA, gráfico Fluidra, comparativa).
- Esperado: coincidencia estricta de nombre; el dossier incluye el valor hallado por búsqueda ordenado por mención; la comparativa aparece con 2+ valores; todas las escenas llevan zoom y hay latidos.
- Observado: tests en verde; los fotogramas muestran la comparativa (leyenda de mejor a peor, +92,0 % / +29,3 % sobre datos sintéticos), el gráfico con punto vivo y el subtitulado.
- Estado: PASS con datos sintéticos y red simulada. NOT_RUN: búsqueda real de Yahoo (/v1/finance/search) y que el movimiento se perciba bien en vídeo (solo fotogramas sueltos); ajuste de alturas del editor sin ver en navegador.

## V-173 · Contraste con datos reales, editor reordenado y fondo de portada elegible

- Requisito: contrastar las cifras de la noticia con series reales, reescribir con los datos reales y el contexto del canal; avisos plegados, noticia bajo Contenido, portada e iconos juntos; elegir imagen de portada.
- Commit: ver historial (feat(contrast) …).
- Entorno: contenedor Linux sin red; Postgres/Redis de test; Chromium (Playwright) contra un servidor temporal con vídeo de prueba.
- Ejecución: `npx vitest run` completo; test e2e de worker con red simulada de Yahoo; carga del editor en Chromium, elección de la foto 2 para la portada y apertura de avisos y noticia.
- Esperado: un −3,62 % desmentido por la serie sale como corrección y llega al modelo en un bloque «CONTRASTE DE DATOS»; el editor carga sin errores de consola con el nuevo orden.
- Observado: tests en verde (el e2e comprueba el bloque con «CORRECCIÓN IBEX 35»); en Chromium el editor carga sin errores, el orden es Contenido → Noticia → Portada/Iconos → Fondos y la elección de foto cambia el selector de fondo. El navegador detectó un error real (`contrastList` fuera de ámbito) que corregí.
- Estado: PASS con datos simulados. NOT_RUN: contraste con Yahoo real, que un modelo real reescriba bien con el bloque, generación de portada con imagen elegida (necesita cms-render en el servidor temporal), no se verifica la atribución de fuentes.

## V-174 · Omitir del guion lo que no se puede contrastar

- Requisito: la noticia veraz sale en el guion; lo que no se puede contrastar se omite y se sigue.
- Commit: ver historial (feat(contrast): omitir …).
- Entorno: contenedor Linux sin red; Postgres/Redis de test; red de Yahoo simulada.
- Ejecución: `npx vitest run` completo; e2e del worker con un modelo simulado que «se deja» la cifra falsa (−3,62 %) y una predicción (25.000 puntos).
- Esperado: el guion guardado conserva lo confirmado y lo que no lleva cifra de mercado, y no contiene las dos frases; con menos de 2 frases restantes no se toca y se pide revisión.
- Observado: tests en verde (unitarios de poda, notas y anclas, y e2e del guion guardado).
- Estado: PASS con modelo y red simulados. NOT_RUN: poda sobre guiones de un modelo real; el prompt nuevo («OMÍTELA») no se ha medido con Ollama real. La poda es por frase: una frase con una parte buena y una cifra mala se omite entera.

## V-175 · Dossier válido con ^IBEX / EUR/USD y panel responsive en móvil

- Requisito: crear el vídeo desde el dossier no debe dar `dossier_invalid`; el panel debe funcionar en móvil.
- Commit: ver historial (fix(contracts) símbolo del dossier; feat(admin) responsive).
- Entorno: contenedor Linux; Chromium (Playwright, `isMobile`) contra un servidor temporal con vídeo, cuentas y feed de prueba.
- Ejecución: test de contrato con todos los instrumentos del catálogo; recorrido de las 10 secciones a 320/360/390/768 px midiendo `scrollWidth` frente al ancho visible; diálogo de conectar cuenta a 360 y 390 px.
- Esperado: todos los símbolos del catálogo pasan el contrato; ninguna sección desborda; el diálogo cabe y hace scroll.
- Observado: el contrato fallaba con `^IBEX` (regex sin `^`), corregido; el recorrido encontró un desborde real en el editor (rejilla de fotos del último render con ancho mínimo), corregido; tras el cambio ninguna sección desborda y el diálogo cabe.
- Estado: PASS en Chromium de escritorio emulando móvil. NOT_RUN: un teléfono real (táctil y teclado en pantalla); `pointer: coarse` no se activa en el Chromium headless, así que ocultar los atajos y los 40 px táctiles no se han visto en acción.

## V-176 · Segunda pasada: dossier y responsive

- Requisito: revisar de nuevo `dossier_invalid`, el contraste/omisión y el responsive móvil buscando fallos pasados por alto.
- Commit: ver historial (fix(dossier) … ; fix(admin) responsive 2.ª pasada).
- Entorno: contenedor Linux; Chromium con emulación móvil (320×640, 390×844, 844×390, 768×1024) contra un servidor temporal con análisis válido, fondos elegidos, 14 publicaciones con errores largos y nombres largos.
- Ejecución: prueba de robustez del contrato (frases de 1.500 caracteres, fuentes y URL enormes, 40 avisos) con todos los instrumentos; prueba de API analizar→crear con `^IBEX` y una cifra falsa; `npx vitest run` completo; recorrido de las 10 secciones midiendo desborde, objetivos táctiles <30 px y recortes.
- Esperado: el dossier cumple siempre el contrato; una frase «desde…» no se cuenta como movimiento de un día ni tapa al hecho bueno; ninguna sección desborda.
- Observado: la prueba de robustez falló en 5 instrumentos (fuente >120 y extracto >400 caracteres, avisos >20): `clampDossier` lo corrige en un solo sitio. La prueba de API destapó un fallo de diseño (una frase «alza del 22 % desde…» se trataba como hecho de un día y tapaba al hecho verificado → «sin hecho verificado»): corregido, y un dossier cuya noticia mentía ya es creable (se cuenta con los datos reales). La poda tolera ahora el redondeo del guion (11 % por 10,6 %). Responsive: desborde real del botón «Aprobar y publicar en…» en Revisión, chips y summary de 21–28 px, barra de guardar de ~130 px tapando contenido: corregidos.
- Estado: PASS (Chromium emulando móvil; datos y red simulados). NOT_RUN: teléfono real; Yahoo real; las casillas (24 px) de feeds y revisión siguen siendo pequeñas, aunque su etiqueta es clicable.

## V-177 · Tercera pasada: el dossier no bloquea

- Requisito: el dossier debe dejar continuar; revisar con pensamiento crítico lo que aún podía parar al usuario.
- Commit: ver historial (fix(dossier): no bloquear …).
- Entorno: contenedor Linux; Postgres/Redis de test; Chromium (móvil 390×844) contra un servidor temporal con la red de precios caída.
- Ejecución: tests de API (token caducado + tema → se rehace; precios caídos → vídeo normal con las noticias; sin noticias ni datos → mensaje claro), unitarios (límite de tiempo del contraste, símbolo raro), e2e del worker (el contraste cuenta como fuente al editar), `npx vitest run` completo y comprobación en el navegador del botón y los avisos.
- Esperado: nunca un 4xx por un dossier imperfecto si hay noticias o datos; el botón sigue activo y lo explica.
- Observado: antes, con precios caídos o propuesta caducada, «Crear» devolvía 422/410 y el botón estaba desactivado; ahora crea el vídeo normal (o rehace la propuesta). Se detectó además que al editar el guion las cifras del contraste salían como «sin respaldo» (la fuente era solo el texto original): corregido. En el navegador el botón queda activo como «Crear vídeo sin gráficos de bolsa» con el aviso, sin desbordes ni errores.
- Estado: PASS con red simulada. NOT_RUN: el flujo completo hasta el vídeo renderizado desde un dossier degradado (necesita Ollama real); Yahoo real. Decisión de criterio: si no hay ni una noticia ni un dato, se detiene con un mensaje (no hay de qué partir) en lugar de inventar contenido.

## V-178 · Búsqueda por texto con plan, 2.ª ronda y corroboración

- Requisito: que el «Tema» sea polivalente: buscar con un texto, atar cabos y sintetizar lo encontrado.
- Commit: ver historial (feat(search) …).
- Entorno: contenedor Linux sin red; buscador simulado; Chromium (1280 y 390 px) contra un servidor temporal.
- Ejecución: tests unitarios del plan y de la investigación en dos rondas (con un caso de consulta que falla y otro sin resultados), de la corroboración y de la API con un texto largo; `npx vitest run` completo; pegado del texto largo en el panel y comprobación de las búsquedas mostradas.
- Esperado: de un párrafo salen entidades (IBEX 35, Indra), no «Según Cinco Días»; consultas ≤ 100 caracteres; la 2.ª ronda busca «Amazon Web Services»; el tema se resume.
- Observado: el panel muestra 5 consultas de la 1.ª ronda y 1 de la 2.ª, con las entidades «IBEX 35, Indra, Cinco Días, OCU»; sin desbordes ni errores. Corregidos durante la prueba: el nombre propio devoraba la frase siguiente («Pentágono. Los»), y «Según X» encabezaba la búsqueda.
- Estado: PASS con buscador simulado. NOT_RUN: Bing Noticias real (calidad y límites de las consultas en paralelo). La calidad de las palabras clave es mejorable (a veces salen verbos como «cotiza»); no se probó con textos largos reales de otros temas.

## V-179 · Tema → informe con el modelo local → comparativa de hechos → guion

- Requisito: al escribir un tema, que el modelo local planifique la búsqueda, se investigue en internet (no solo Yahoo), se contraste en un informe y ese informe vuelva al modelo para el guion.
- Commit: ver historial (feat(dossier): informe con modelo local …).
- Entorno: contenedor Linux sin red; Ollama y buscadores simulados; binario `cms-render` real para ver la escena nueva.
- Ejecución: tests del planificador del modelo (JSON válido, repetidas, JSON roto, HTTP, Ollama remoto), de la resolución de fechas por consenso (Wikipedia + medio, año equivocado, fuente caída), de la reacción del mercado y la comparativa, de `analyzeTopic` con plan del modelo, de la API de punta a punta con un plan simulado (y con el modelo caído), de la escena; `npx vitest run` completo; render de fotogramas de la escena «Así reaccionó el IBEX 35».
- Esperado: de «elecciones 2026 respecto a 2023» salen las fechas 23-jul-2023 y 29-nov-2026 de las fuentes, la reacción de cada sesión desde la serie, la comparativa en el informe y en el texto base del guion, y el flujo sigue si el modelo no está.
- Observado: tests en verde; la comparativa sale `2023-07-23 → sesión 24 jul: +0,6 %` y `2026-11-29 → sesión 30 nov: −3,6 %` con series sintéticas. En el fotograma real la cifra grande quedaba pegada a la línea inferior y la fecha era solo «jul/23»: corregido (cifra más alta, fecha completa).
- Estado: PASS con modelo, buscadores y series simulados. NOT_RUN: Ollama real (que el modelo devuelva un plan útil y cumpla el JSON con tu modelo), Wikipedia y Bing reales desde tu red, que las fechas salgan en tus búsquedas reales, Yahoo con 5 años de histórico, y el guion final generado desde la comparativa. El plan del modelo con modelos pequeños puede ser flojo: por eso es opcional y hay respaldo con reglas.

## V-180 · Primera prueba real del tema → informe → guion: datos del informe y revisión del guion

- Requisito: el guion debe salir del informe, no de datos inferidos de una noticia; el texto debe revisarse de nuevo y tratarse en el propio modelo.
- Commit: ver historial (fix(dossier): calidad de hechos y revisión del guion).
- Entorno: contenedor Linux sin red; Ollama simulado; Postgres/Redis de test. Se usaron las frases reales de la captura del usuario como casos de prueba.
- Ejecución: tests con las frases reales (historia de 2023/2019, «podría pasar factura a Solaria», −1,0 % frente a −1,97 %, objetivo de 20.000 puntos, «29 de noviembre» sin año, y el guion generado con «1 % el 4 de diciembre», «CaixaBank −6 %», «13 de octubre»); e2e del worker con el modelo reescribiendo y con el modelo caído; `npx vitest run` completo.
- Esperado: sin hechos fabricados por frases históricas o sin movimiento; el guion que cita cifras o fechas fuera del informe vuelve al modelo con la lista de frases y, si no se corrige, se omiten; las frases que sí están en el informe se conservan.
- Observado: los casos pasan; el guion real del usuario queda con «Indra +2,06 % el 30 nov» y «tras las elecciones de 2026 … 0,04 %», y se omiten las frases del 1 %/CaixaBank/13 de octubre. En el e2e el modelo recibe «la cifra 6 no figura en los datos verificados: «CaixaBank…»».
- Estado: PASS con modelo simulado. NOT_RUN: con tu Ollama real (que reescriba bien con esa lista; modelos pequeños pueden repetir errores y entonces se omite), el vídeo final desde un informe real, y que el contexto de noticias ayude al modelo a explicar el porqué sin extraer cifras. Las frases genéricas («el mercado sigue atento…») se marcan como poco respaldadas y se devuelven al modelo: puede dejar el guion más seco.

## V-181 · Microcortes de conexión y banco de pruebas de modelos

- Requisito: detectar microcortes y dejar al usuario recrear cuando vuelva la conexión; valorar Qwen4 y mejorar rendimiento/resultados.
- Commit: ver historial (feat(net): … ; feat(ai): model:bench …).
- Entorno: contenedor Linux sin red ni GPU; red y modelo simulados; Chromium para el panel (`setOffline`).
- Ejecución: tests de clasificación de errores de red y de estados ok/flaky/offline; API `net/status` con sondas simuladas (429 = hay conexión; ENOTFOUND = corte) y análisis de tema con fallos durante la operación; navegador: aviso en línea con «Recrear informe», comprobación de conexión, pérdida y vuelta de la conexión con «Reintentar»; tests del banco de modelos con un modelo bueno y uno que inventa; `thinkField`/`stripThink`.
- Esperado: el aviso aparece solo si hubo fallos de red durante la operación; los botones dejan reintentar a voluntad; el banco distingue un modelo fiel de uno que inventa.
- Observado: todo lo anterior. El banco destapó un fallo real de la poda de fechas (una frase «en 2023 … el 24 de julio» se comparaba con el año del informe y se marcaba como inventada): corregido. En el navegador, mi primer intento de «Reintentar» no se ocultaba por un selector erróneo del propio test, no del panel.
- Estado: PASS con red y modelo simulados. NOT_RUN: Qwen4 (no verificable aquí), cualquier modelo real, microcortes reales de tu red, y `think:false` contra tu versión de Ollama (si tu Ollama lo rechazara para un modelo sin razonamiento, deja `OLLAMA_THINK=auto`). El llama-server del post no está soportado.

## V-182 · Soporte de llama-server (llama.cpp) y comprobación de los enlaces de Qwen4

- Requisito: Qwen4-35B-A3B necesita llama.cpp reciente (PR #33626, b12974+): poder usar `llama-server`.
- Commit: ver historial (feat(ai): dialecto llama-server …).
- Entorno: contenedor Linux sin red; la lectura de páginas se hizo con el agente de lectura web.
- Ejecución: lectura de los tres enlaces; tests de `chat()` en los dos dialectos (cuerpo, URL, JSON, max_tokens, think off, 503 reintentable, tasas de llama.cpp), del plan y la revisión con llama-server, del estado del panel con `/v1/models`; `npx vitest run` completo.
- Observado: el PR #33626 de llama.cpp existe y está mergeado (3 dic 2026, commit 74e7f44) según la página; **las dos páginas de Hugging Face no se pudieron leer** (dominio bloqueado) y el número de build no se confirmó (referencias de terceros: b12969 y b12973 del 4 dic). Las tareas del modelo pasan por una única función `chat()`; Ollama se comporta como antes (los 54 tests de `ai` siguen en verde; solo cambió el texto del error HTTP del plan).
- Estado: PASS con respuestas simuladas. NOT_RUN: un llama-server real, Qwen4, que `enable_thinking:false` sea el nombre correcto en la plantilla de Qwen4, y los parámetros de arranque propuestos (adaptados del post sin validar).

## V-183 · Configuración del modelo local en Docker y guía de LM Studio

- Hallazgo: `docker-compose.full.yml` solo pasaba `OLLAMA_BASE_URL` y `OLLAMA_MODEL` a los contenedores; `LLM_API`, `OLLAMA_THINK` y `OLLAMA_NUM_CTX` quedaban fuera, así que en Docker el dialecto llama-server/LM Studio no se podía activar.
- Cambio: las tres variables se pasan desde `docker.env` (con valores por defecto iguales a los anteriores); test que exige las cinco en el compose y en `docker.env.example`; sección «Usar LM Studio» en `docs/MODELS.md`.
- Estado: PASS (tests estáticos). NOT_RUN: LM Studio real; los nombres de los ajustes de su ventana de carga están escritos de memoria y marcados como no comprobados.

## V-184 · Revisión de la rama `feat/qa-overlay-noticias-porcentajes` (pop de porcentajes, portada, modo tema/producto, Strata)

- Requisito: revisar una rama de terceros (escrita con Qwen4) y arreglar el recuadro negro a mitad de pantalla del pop de porcentajes.
- Ejecución: `tsc`; suite completa; render real con `cms-render --snap` de un plan con foto de fondo (antes y después); comprobación del predicado de «losa oscura» contra el plan JSON de la rama original.
- Observado en la rama original (captura): (1) durante el pop, una losa `rgba(5,8,14,.88)` de 1080×874 de lado a lado con el panel «DATOS» fantasma detrás y la cifra pequeña; (2) en la escena `stat` con %, un velo `rgba(0,0,0,.42)`; (3) la cifra se repetía hasta 4 veces (titular, tarjeta DATOS, escena stat, pop); (4) **cualquier trozo de subtítulo que empezara antes de 2,7 s se descartaba entero** aunque siguiera hablando después (en la prueba desaparecían ~7 s de subtítulos y el primer porcentaje); (5) la portada ignoraba el ajuste `viral.hook` y dejaba el titular pequeño aunque no hubiera portada; (6) un test existente fallaba (esperaba el gancho antiguo).
- Arreglo: un único `popPlan` (dibujo y atenuación comparten ventanas); el pop es cifra gigante + halo de acento + barra de progreso proporcional, **sin panel ni velo**; la escena de debajo se atenúa solo mientras suena el pop; no hay pop si una escena `stat`/`compare` ya muestra esa cifra ni se solapan pops; subtítulos y pops se recortan al fin de la portada en vez de descartarse; `viral.hook:false` restablece el comportamiento anterior; el dossier no usa pops (sus escenas ya dibujan las cifras grandes). 6 tests nuevos (el predicado de losa detecta las dos de la rama original: 936×396 y 1080×874).
- Además: `start-system.ps1` escribía `docker.env` con `Set-Content -Encoding UTF8` (BOM en PowerShell 5.1) y la clave pasaba por `-replace` (un `$` en ella se interpretaría): ahora UTF-8 sin BOM y reemplazo literal; Prettier aplicado a los 13 archivos de la rama que no lo cumplían.
- Estado: PASS (tsc, suite, capturas del motor nativo). NOT_RUN: `start-system.ps1` (sin PowerShell aquí), vídeo completo con audio real y cues reales (las capturas usan temporización estimada, sin voz), Strata/Qwen4 reales, y la rama no trae tests propios para `admin-topic`, `admin-product`, la voz elegida ni la migración 0007.

## V-185 · Director de escenas: zonas y reglas de composición del formato noticias

- Requisito (del propietario): portada + barra de progreso; etiqueta de categoría y narrador (? pixel con ojitos) en SUBTOP sin ubicación; ESCENA al centro; SUBESCENA con subtítulos centrados que siguen la palabra; FOOTER con fuentes; la escena nunca solapa y cambia con el texto; varios porcentajes → comparativa; al final resumen, comparación y CTA.
- Ejecución: `tsc`; `vitest` (director + plan completo); renders reales con `cms-render --snap` (foto de fondo, temporización estimada sin voz) de la portada, escena `stat`, comparativa, resumen, gráfico de barras y CTA; un plan horizontal de humo.
- Observado: antes de esta pasada la rama tenía datos superpuestos (pop sobre la escena, tarjeta DATOS dentro de la zona de escena que llegaba a pisar los subtítulos, CTA como velo a pantalla completa). Ahora: una sola escena activa; la tarjeta de barras solo vive en su hueco del cierre, centrada en la zona ESCENA (y+h ≤ 1340); la CTA es la última escena; subtítulos centrados en y ≥ 1348; narrador pixel-art a la derecha de la etiqueta. En una prueba el cierre se comía el 2.º porcentaje («30 %»): el reparto del cierre ahora respeta ≥ 1,6 s para la última cifra y descarta piezas si no caben. 14 tests nuevos del director y del plan (zonas, detección, comparativa, no solapamiento, orden del cierre, hueco de la tarjeta, narrador, `viral.hook`).
- Estado: PASS (tests y capturas del motor nativo). NOT_RUN: vídeo completo con voz real y cues reales; ritmo/«se siente viral» (juicio subjetivo, sin medir retención); el formato dossier (no cambia); las etiquetas de cifras sin dato verificado son palabras literales del guion y pueden quedar cortas o raras; el narrador no sigue la voz real (la boca se mueve todo el vídeo).

## V-186 · Tests de lo que la rama del becario traía sin probar (tema verificado, guion de producto, voz, migración 0007)

- Requisito: cubrir con tests el modo «tema verificado», el «guion de producto», la voz elegida al aprobar el guion y la migración 0007, que la revisión V-184 marcó como sin tests.
- Ejecución: `packages/ai/test/topicverify.test.ts` (8, modelo simulado por `fetch`), `apps/api/test/topic.test.ts` (12; búsqueda, lectura, Wikipedia y modelo simulados con `vi.mock`), `apps/api/test/voice.test.ts` (6, Postgres de pruebas), un test nuevo en `apps/workers/test/e2e.test.ts` (render con voz elegida); `tsc`; suite completa.
- Observado: el cotejo normaliza estados en español, fuentes como texto y fechas null; una «corroborada» con < 2 fuentes reales se degrada y las fuentes inventadas se descartan; las fuentes viajan como datos no confiables; `verify` no crea nada y `create` genera el informe con certeza solo de lo corroborado (Wikipedia listada como fuente pero fuera del contexto) y es idempotente; propuesta caducada → 410 o se rehace con el tema; 6 llamadas/min en las dos rutas; el guion de producto valida el cuerpo, usa el idioma del canal por defecto, traduce fallos (409/502 con tipo) y no crea artículos; la voz solo admite «elvira»/«alvaro», se guarda al aprobar (nunca al rechazar), queda en el audit log, la lee el render y llega a la síntesis (`es-ES-AlvaroNeural`/`es-ES-ElviraNeural`; sin elegir, la de configuración); la migración añade `scripts.voice` nula y es repetible. Matiz encontrado: el límite de 6/min cuenta TODAS las llamadas, también las de petición inválida (no se cambió: es decisión de diseño de la rama, pero un formulario mal rellenado gasta cuota).
- Estado: PASS con búsqueda, lectura y modelo simulados. NOT_RUN: el modo tema/producto contra Ollama, llama-server o Strata reales y contra Bing/Wikipedia reales; el panel (`app.js`) de estos modos en un navegador.

## V-187 · Auditoría del historial por datos de máquina de Strata (informe del becario)

- Requisito: comprobar si `data/strata/native-instances/*.json` (rutas internas, API key de la instancia) o rutas `C:\` se subieron al repositorio.
- Ejecución: `git log --all` y `git grep` en TODAS las revisiones alcanzables (`origin/main`, `origin/claude/public-repo-security-30f7kw`, `origin/feat/qa-overlay-noticias-porcentajes`, 193 commits); búsqueda de valores tipo clave/token/hex largo en los 13 commits de la rama; PR #1 vía `gh api`.
- Observado: **no existe ningún archivo `data/strata/**` ni `native-instances/*.json` en ningún commit**, ni ningún valor de `api_key` ni de clave/token; no hay rutas `C:\Users`. Lo único hallado: una ruta fija a un ejecutable de Strata en un disco local (unidad `E:`) en `scripts/start-system.ps1` (10 commits) y menciones genéricas de la ruta relativa `~/.strata/data/native-instances/<id>.json` en docs/ejemplos (sin contenido). `/data/` ya estaba en `.gitignore`.
- Cambio: la ruta fija sale del script (solo `STRATA_EXE`) y `.gitignore` bloquea `**/native-instances/` y `.strata/`.
- Estado: PASS para «no hay JSON ni claves en el historial visible». NOT_RUN: refs que GitHub conserve fuera de las ramas (p. ej. `refs/pull/1/head`, el commit 4fdb9d7 de la PR #1 cerrada), forks o clones, y el clon local del becario (el JSON pudo no haberse llegado a subir, o subirse y borrarse antes de que lo viéramos).

## V-188 · Render completo del director de escenas (31,9 s) y ajuste de etiquetas largas

- Requisito: ver el director en un vídeo entero, no solo en capturas sueltas, y corregir lo que saliera mal.
- Ejecución: `cms-render` real (24 fps, x264) de un vídeo de 31,9 s con 4 porcentajes, foto de fondo sintética, locución SIMULADA (tiempos por frase a ≈ 15 caracteres/s, audio mudo; no hay TTS sin internet) y datos de ejemplo rotulados como tales en el pie; contact sheet y fotogramas a tamaño real; `tsc`; suite completa.
- Observado: secuencia coherente (portada → escena del plan → stat 11,9 % → comparativas 11,9/56 y 56/30 → stat 18 % → resumen → barras → CTA). Defectos hallados con etiquetas largas y corregidos: (1) en el gráfico de barras, tres líneas de etiqueta pisaban el pie «Fuente: …» (ahora ≤ 2 líneas y alto reservado); (2) en la comparativa, la etiqueta larga quedaba diminuta frente a la corta (ahora mismo tamaño en las dos tarjetas, hasta 2 líneas, valores alineados). 2 tests de regresión.
- Estado: PASS (tests y fotogramas reales). NOT_RUN: voz y cues reales, y audio real; comparar de forma consecutiva porcentajes que no son del mismo asunto (p. ej. paro frente a contratos temporales) es lo que manda la norma y puede leerse raro; el resumen muestra solo las 3 primeras cifras (la 4.ª, 18 %, queda fuera); la línea de tendencia del gráfico roza el valor de la primera barra.

## V-189 · Portada «disruptiva»: palabra principal enorme en el primer fotograma y titular por fases

- Requisito (del propietario): el primer fotograma de entrada del título debe captar al usuario: más grande y por fases si se detectan palabras principales.
- Ejecución: `tsc`; `vitest` completo; `cms-render --snap` en 0, 0,3, 0,7, 1,4 y 2,4 s con tres titulares (cifra con %, nombres propios, sigla + cifra).
- Observado: antes, el primer fotograma era casi un fondo vacío (las palabras entraban desde opacidad 0). Ahora: fase 1 (0 s) la palabra principal enorme (hasta 290 px, la cifra primero) con golpe de escala 1,12→1 y destello de acento; fase 2 (0,45 s) la segunda palabra principal; fase 3 (desde 0,9 s) el titular completo palabra a palabra con la principal resaltada. `keyWords`: cifra con su «%»/unidad, sigla + cifra («IBEX 35»), nombre propio o palabra larga; máximo 2; todo literal del titular. Si no hay palabras principales, el titular completo llena la portada como antes. Vale también para la portada del dossier (con su kicker). 4 tests nuevos (selección de palabras, primer fotograma sin entrada desde vacío, tiempos de las fases, ancho).
- Estado: PASS (tests y fotogramas reales en el formato noticias). NOT_RUN: la portada del dossier de bolsa vista en pantalla (solo cubierta por tests y por compartir el mismo código); el efecto con foto de fondo real; si capta más (retención), que solo se mide publicando. La elección de palabras es heurística: puede elegir una palabra poco interesante en titulares sin cifras ni nombres propios.

## V-190 · Ideas del tutorial de intros virales: promesa cumplida en la primera frase, orden narrativo y vibración de entrada

- Requisito (del propietario): tomar ideas de un tutorial sobre intros (el título y la miniatura prometen algo → la intro lo cumple en los primeros ≈ 5 s; ritmo acorde al género; contar presentando primero y revelando después; editar con gráficos/sonido/subtítulos/transiciones cada pocos segundos; superar las expectativas).
- Ejecución: análisis del propio vídeo del tutorial con `ffprobe`/`ffmpeg` (417,9 s, 1280×720; 18 cortes de escena con umbral 0,3 en los primeros 90 s ⇒ un cambio visual cada ≈ 2-5 s; en los primeros 24 s: «90 %» enorme con efecto glitch desde el primer fotograma, luego «Genius» y «SNEAKY STRATEGIES» por fases); `tsc`; suite completa.
- Cambios: (1) `hookProblems` (determinista): la primera frase del guion debe decir la cifra que promete el titular, o al menos una de sus 2 palabras más largas, tener ≤ 16 palabras y no empezar con saludo; entra en la revisión del guion (el modelo recibe el aviso y reescribe la primera frase, hasta 2 rondas; sin modelo no bloquea). (2) Los prompts del guion piden «promesa cumplida» en la 1.ª frase, presentar el sujeto antes de revelar el efecto y que la 2.ª frase dé una razón para quedarse (solo con datos del artículo). (3) La palabra principal de la portada vibra al entrar (glitch de ≈ 0,18 s). (4) Corregido un fallo previo: `splitSentences` cortaba en el punto de «11.9» o «3.000».
- Estado: PASS (11 tests nuevos: gancho, revisión con modelo simulado, vibración, separación de frases). NOT_RUN: el efecto de los prompts con un modelo real (no se puede medir aquí); si la promesa-cumplida sube la retención. Ya existían y no se tocaron: sonidos y zoom en cada cambio de escena y cambio visual ≈ cada 2,6 s; no se ha añadido un «avance» de datos futuros más allá del prompt.

## V-191 · Indicador del estado de los modelos en el panel (/admin)

- Requisito (del propietario): ver en el panel si el modelo o los modelos están conectados, como en `dev.ps1`; y el caso real de un `401 missing or wrong API key` de Strata (su clave se renueva).
- Ejecución: `GET /v1/admin/models/status` (modelo de lenguaje + modelo de profundidad); 4 tests de API con el servidor simulado; 5 tests estáticos del panel; panel real en Chromium (Playwright) contra un servidor temporal con modelo simulado en tres estados (conectado, clave rechazada, caído), escritorio y móvil 390 px; `tsc`; suite completa.
- Observado: el indicador de la cabecera pasa de «Modelo conectado» a «Modelo: clave rechazada» y «Modelo desconectado» al cambiar el servidor simulado y pulsar «Comprobar ahora»; el detalle muestra servidor, latencia y «con clave de API», y para el 401 explica cómo renovar la clave de Strata; la clave nunca viaja en la respuesta (comprobado con una clave de prueba); sin scroll horizontal en móvil; sin errores de consola ni de página. El asistente de «Ollama no responde» también reconoce el 401. Antes, un 401 se mostraba como «llama-server respondió 401» sin explicación.
- Estado: PASS con Ollama/Strata SIMULADOS. NOT_RUN: contra un Strata, llama-server, LM Studio u Ollama reales; que el 401 del Strata real tenga exactamente el código 401/403 (el mensaje que me pasaste lo confirma, pero otras versiones podrían variar); no se comprueba la voz (TTS) ni se avisa de la caída del modelo con una notificación: solo se ve en el indicador.


## V-192 · Revisión del código Rust de `cms-render` (clippy, robustez y fallo temprano de ffmpeg)

- Requisito (del propietario): revisar `cms-render` a nivel de código Rust y proponer mejoras (apoyándose en The Rust Programming Language).
- Ejecución: `cargo clippy --release --all-targets`, `cargo test --release`, lectura de `main.rs` y de las partes calientes de `draw.rs`; comparación antes/después con el binario antiguo sobre un plan real de 31,9 s (766 fotogramas, 4 hilos): instantáneas PNG, fotogramas del vídeo decodificados y tiempos.
- Observado (antes): 25 avisos de clippy, sobre todo código sin uso (`Ctx`, `svg_color`, `over`, `rc`, campos `mask`/`lines`/`asc`/`draw`); un `if` con dos ramas idénticas en `radial_sprite`; `unwrap` sobre `Pixmap::new` con medidas del plan sin validar (el perfil de release aborta el proceso); ancho/alto impares rompían la conversión a I420 y a x264; y, sobre todo, **si ffmpeg terminaba al arrancar (audio inexistente, filtro inválido) el bucle de dibujo seguía renderizando TODO el vídeo antes de dar el error** (el emisor de TypeScript reintenta sin efectos de sonido, así que ese coste se duplicaba).
- Cambios: `validate()` del plan (lienzo 16..8192 y par, fps 1..120, duración 0..3600 s) con mensajes claros; el bucle se detiene en cuanto la tubería de ffmpeg se cierra y el error cita el código de ffmpeg y los fotogramas hechos; conversión RGBA→I420 con iteradores por filas/bloques (sin indexar); `--bench` mide también la conversión (2,5 ms por fotograma a 1080×1920); eliminado el código sin uso. 3 tests nuevos (la conversión nueva es idéntica a la original sobre datos pseudoaleatorios, niveles de blanco y negro, rechazo de planes inválidos).
- Resultado: instantáneas PNG idénticas byte a byte en 6 instantes; el hash de los fotogramas de vídeo decodificados es el mismo con el binario antiguo y con el nuevo; **tiempo ante fallo de ffmpeg: 11,6 s → 1,9 s**; render completo 15,9–16,7 s (antes) frente a 15,7–15,9 s (ahora): la conversión no era el cuello de botella (2,5 ms de ~21 ms por fotograma), así que no se espera ganancia de velocidad.
- Estado: PASS (16 tests de Rust, equivalencia de píxeles). NOT_RUN: Windows y NVENC (solo Linux/x264 aquí); no se ha aplicado `rustfmt` (reformatearía casi todo el código, que usa líneas largas a propósito); quedan 6 avisos menores de clippy (`this operation has no effect` en tests de parallax y asignaciones tras `Default::default()`); no se han tocado la ruta wgpu ni el reparto por lotes.

## V-193 · Cifras con unidad y «de X a Y», comparativas más prudentes, fondo más claro con grano

- Requisito (del propietario, a partir de un vídeo real de 67 s): las escenas no solo para porcentajes sino también para números asociados («El gasto público pasó de 503.000 a más de 766.000», con su € y la representación gráfica del incremento); comparativas con etiquetas débiles («Puntos en», «En en») y encadenadas; fondo demasiado oscuro; textura de grano sobre fondo y contenido.
- Ejecución: `tsc`; tests de renderer y de la suite; renders reales con `cms-render --snap` de la escena nueva y del fondo con y sin grano (con foto y sin foto); `--bench` con y sin grano; 7 tests de Rust y de TS nuevos para el modo de mezcla.
- Cambios: (1) `quantityFigures`: cifras en formato español («503.000», «1,602»), unidad del propio guion («euros» → «€», «millones de euros» → «millones de €», «puntos») o, si falta, **de la noticia** (`unitsFromText`; nunca se inventa una moneda); años y números pequeños sin unidad no cuentan. (2) Escena interna `change` para «de X a Y / desde X hasta Y»: sujeto literal del guion («Gasto público»), dos barras proporcionales, la segunda crece cuando el guion dice el segundo valor, contador animado de X a Y, la unidad y una flecha (verde si sube, roja si baja); no se muestra ningún cálculo (ni porcentaje de variación). (3) Comparativas: solo entre cifras de la misma unidad que se relacionan (casi a la vez, o con enlace «frente a», «respecto a», «mientras»… y etiquetas con contenido); como mucho 2 seguidas; `cleanLabel` quita preposiciones colgantes («Puntos en» → «Puntos») y descarta etiquetas sin contenido. (4) Velo oscuro sobre las fotos más suave (centro 0,42 → 0,30; arriba 0,62 → 0,50; abajo 0,80 → 0,72) y degradado sin foto con un toque del color de acento. (5) Grano fino (`assets/grain.jpg`, generado por `tools/make-grain.py`, semilla fija, 732 KB) superpuesto en modo `soft-light` sobre el escenario y en la portada; `RENDER_GRAIN=false` lo quita. (6) `cms-render`: estilo `blend` en nodos `img` (soft-light, overlay, multiply, screen, hard-light, lighten). (7) Los prompts piden dar la unidad de las cifras de dinero y cantidades.
- Observado: en un render con las frases de tu vídeo salen `duo → hero → change → rise → stat → cta` y la escena «Gasto público» muestra 503.000 €, la barra B creciendo, el contador hasta 766.000 € y la flecha. **Coste del grano medido** (un solo hilo, plan de 17 s): 53,2 → 66,6 ms por fotograma (+25 %); dibujar solo la imagen sin mezcla ya cuesta +7,6 ms, el modo de mezcla suma ≈ +5,8 ms más (overlay/hard-light/multiply: +8,5 a +11,5 ms). En un render completo a 4 hilos eso supone unos 3 s más cada 30 s de vídeo.
- Estado: PASS (tests y fotogramas reales). NOT_RUN: el vídeo completo de 67 s de verdad con voz; la textura de referencia que enviaste (llegó solo como imagen pegada en el mensaje, no como archivo: el grano incluido es de generación propia con aspecto parecido, no una copia); el efecto del fondo más claro sobre el contraste de los subtítulos con fotos muy claras (el velo de abajo sigue siendo 0,72, pero no se ha medido con fotos reales claras); «de X a Y» solo se detecta dentro de un mismo trozo de subtítulo (≤ 70 caracteres) y con la forma «de|desde X a|hasta Y».

## V-194 · El camarógrafo (plano, ángulo y movimiento por escena) y cifras que cruzan subtítulos

- Requisito (del propietario): un camarógrafo que coopere con director y guionista aplicando el lenguaje de planos (tamaño, ángulo, movimiento) para vídeos más dinámicos, apoyándose en HyperFrames con 3D «sin impactar el rendimiento de `cms-render`».
- Ejecución: `tsc`; 12 tests de camarógrafo (reglas de plano, ritmo, límites de zoom, integración en el plan); render con `cms-render --snap` con y sin cámara; `--bench` por fotograma con y sin cámara; lectura del registro de HyperFrames por un agente (solo se leyeron de verdad `glitch` y `grain-overlay`).
- Observado: `planCamera` da un plano por escena (p. ej. `PG · normal · pull-out | PP · contrapicado · push-in | PM · normal · static …`) y los aplica con un grupo envolvente con ≤ 5 tweens. **Defecto hallado y corregido**: con zoom, la etiqueta superior de la escena `change` quedaba recortada por el borde del escenario (se bajó al 8,5 % y se redujeron los zooms: PP 1,09 → 1,05, recorrido 4,5 → 3 %). Coste medido: ≈ +5 ms por fotograma (+10 % en fotogramas con zoom, ≈ +5 % de media); los planos estáticos de texto no reescalan (coste cero). También: «de X a Y» ahora se detecta aunque se parta entre dos subtítulos (ventana de dos trozos). **Defecto de la flecha de la escena `change` (señalado por el propietario sobre una captura): la punta se dibujaba con desplazamientos fijos y no seguía la curva; ahora sale de la tangente de la cuadrática en su extremo (dos trazos de 30 px a ±28°), el valor final se alinea al borde de su barra y se sube para no tocar la flecha; 2 tests comprueban que la bisectriz de la punta coincide con la tangente (< 1°) y la abertura de 56°, subiendo y bajando.**
- Estado: PASS (tests y fotogramas reales). NOT_RUN: el efecto en un vídeo completo con voz; el aspecto de picado/contrapicado en escenas reales variadas (aquí solo se vio contrapicado en la escena `change`); **no hay 3D**: los bloques 3D/WebGL de HyperFrames no se pueden ejecutar en `cms-render`, la propuesta es renderizarlos fuera de línea a clips con alfa y reproducirlos como textura (no implementado); los nombres de bloques de HyperFrames salvo `glitch` y `grain-overlay` solo se vieron en el listado del registro, no se abrieron.

## V-195 · Optimización del coste del grano y la cámara (de +22 % a ≈ +4 %) y grano de 33 KB

- Requisito (del propietario): con el grano y la cámara el render subía ≈ 30 %; bajarlo a ≈ 5 %. Y que la imagen del grano pese menos (es solo una textura).
- Ejecución: render completo de un plan de 34,5 s (828 fotogramas, foto de fondo, 9 escenas) en las 4 combinaciones grano/cámara, 2-3 pasadas por combinación y mínimo (tiempo de pared y CPU de usuario); `--bench` por fotograma; `cargo test`; `tsc`; suite; comparación visual del grano antes/después.
- Medido ANTES (pared, mejor de 2): sin nada 17,56 s · grano +2,86 s (**+16 %**) · cámara +0,46 s (+2,6 %) · ambos +3,86 s (**+22 %**). Causa: el grano mezclaba una imagen de 1080×1920 con `soft-light` en cada fotograma (+13 ms/fotograma; solo dibujarla ya costaba +7,6 ms).
- Cambio: el grano pasa a ser un **mosaico de 256×256 sin costuras (33 KB, antes 732 KB: −95 %)** que `cms-render` repite por todo el lienzo (bandas de filas desplazadas 89 px para que no forme rejilla) y SUMA al fotograma con sumas y restas saturadas de bytes (nodo `grain`, `grain.rs`, vectorizable; tabla en RGBA con alfa 0 para no tocar el alfa); intensidad recalibrada para parecerse al aspecto sutil anterior (σ ≈ 5,5 niveles con amount 0,5). Es estático (no cambia por fotograma) para no encarecer el códec. 5 tests de Rust (peso del mosaico, media y alfa sin cambios, saturación sin dar la vuelta, repetición sin rejilla y determinista, rutas/tamaños absurdos).
- Medido DESPUÉS (CPU de usuario, mínimo de 3 pasadas): sin nada 55,80 s · grano 54,67 s (**dentro del ruido, ≈ 1,3 ms/fotograma en el banco**) · cámara 59,10 s (+5,9 %) · ambos 58,27 s (**+4,4 %**; pared 17,31 → 18,06 s, +4,3 %). En otras sesiones de medida: cámara +1,9 % y ambos +0,9 %: la máquina de pruebas tiene ruido de ±2 puntos. Resumen: **de +22 % a entre +1 % y +4,4 %**.
- Estado: PASS (23 tests de Rust, `tsc`, suite). NOT_RUN: Windows/NVENC (solo Linux/x264 aquí); el efecto del grano sobre el tamaño del MP4 y la calidad con x264 (no se ha medido: es estático, pero cualquier ruido sube la entropía); la cámara es el coste que queda (≈ +2 % a +6 %): viene de remuestrear con bilinear los sprites de la escena mientras hay zoom; la vía para bajarla más sería una resamplificación propia de una sola pasada o limitar el zoom a las escenas de énfasis (no hecho). `RENDER_GRAIN` y `RENDER_CAMERA` siguen como interruptores. El modo de mezcla `blend` de nodos `img` (V-193) se mantiene pero ya no lo usa el grano.

## V-196 · Escena de mapa de localización (ciudades, regiones, países)

- Requisito (del propietario): al indicarse una ciudad existente, mostrar su representación en un mapa en pantalla.
- Ejecución: catálogo `packages/quakes/src/places.ts` (≈ 120 lugares, sin red), detección con rótulo literal, escena `map` en `native.ts`, interruptor `MAP_DATA`; render real con `cms-render --snap` de Ceuta, Sevilla y Japón; tests de Vitest (detección, mayúscula inicial, «Palma de Mallorca» una sola vez, prioridad frente al terremoto, rótulo/atribución/ondas).
- Observado: el contorno real sale encuadrado con la chincheta en su sitio (Ceuta en el estrecho, Sevilla en el valle del Guadalquivir, Tokio en Honshu); el rótulo es el literal del titular.
- Estado: PASS. NOT_RUN: un vídeo completo con el worker y la voz; la precisión de las coordenadas fuera de los casos mirados (son del autor, aproximadas); el contorno 1:110m es tosco a escala de ciudad; no se han añadido teselas de OpenStreetMap (decisión consciente: política de uso y dependencia de red).

## V-197 · Transiciones del camarógrafo (mosaico, desenfoque, negro, blanco, quemar, bandas) y mapa sin recuadro

- Requisito (del propietario): transiciones tipo «Atenuaciones y desenfoques» elegidas por el camarógrafo con director y guionista; el mapa debe integrarse sin que se note una forma geométrica.
- Ejecución: nodo `fx` en `cms-render` (`fxpost.rs`: mosaico por baldosas y desenfoque, 2 tests nuevos de Rust), `planTransitions` + `transitionFx` en TS, interruptor `RENDER_TRANSITIONS`; render real de un plan de 30 s con `--snap` en el pico de un desenfoque y de un mosaico; mapa con máscara radial SVG (sin borde, sin fondo, sin recorte).
- Observado: el desenfoque y el mosaico se ven bien; al principio el desenfoque dejaba un recuadro tenue (región = zona de escena) y se corrigió aplicándolo a todo el lienzo; el mapa ya se funde con el fondo sin recuadro. Coste en un render de 30 s con 2 transiciones (3 pasadas): ≈ +0,6 s de media sobre ≈ 15,3 s (≈ +4 %, con ruido de ±1 s); el desenfoque pasó a media resolución para bajarlo.
- NOT_RUN: las superposiciones (negro, blanco, quemar, bandas) no se han mirado en un fotograma (son rectángulos con opacidad); la elección por vídeo real; el efecto sobre el tamaño del MP4; el mapa de terremotos sigue con su recuadro (no se ha cambiado).

## V-198 · Corrección de transiciones (parpadeos), cifra cortada, mapa con varios lugares y director de bolsa

- Requisito (del propietario, tras ver un vídeo real): (1) «frames de transición como un blink completamente blanco» y un recuadro en la zona de escena; (2) cifra «27,85%» cortada en la tarjeta; (3) el mapa de España no mostraba «Ceuta, Asturias y Melilla» nombradas en el texto; (4) en el vídeo de bolsa, escenas de 15-20 s sin cambio visual.
- Causa (1): los fundidos en blanco/negro/quemar/bandas eran RECTÁNGULOS opacos del tamaño de la zona de escena con opacidad 1 (medido en el vídeo real: luminancia media 115 frente a 56 en el fotograma del pico). Corrección: todas las transiciones son ahora nodos `fx` de lienzo completo (Rust, `fxpost.rs`) con mezcla topada (blanco 34 %, negro 55 %, quemar 40 %, bandas 60 %): ningún fotograma queda liso ni aparece una forma. Verificado renderizando un plan de 35 s con las seis transiciones forzadas y leyendo la luminancia de todos los fotogramas.
- Causa (2): el tamaño de la cifra se calculaba sin la unidad y con 0,62 em por carácter; ahora se mide con la unidad, con el texto más largo del par y 0,7 em (negrita), y las dos tarjetas comparten tamaño. Comprobado en el fotograma real y con test.
- (3) `pickMapScene` devuelve el lugar principal y los demás lugares cercanos del mismo texto (máx. 4) con su rótulo literal; el mapa los enmarca todos, con una chincheta y un rótulo por lugar (sin solaparse). Comprobado visualmente con España + Ceuta, Asturias, Melilla, País Vasco.
- (4) `directDossier` (en `dossier-plan.ts`): ninguna escena de bolsa aguanta más de 9,5 s sin cambio visual; una serie larga muestra además su vista ampliada a las últimas sesiones (datos reales recalculados) y el resto se rellena con tarjetas «EN CORTO» con la narración literal del tramo; el veredicto sigue siendo lo último. Tests: 93 s con 4 partes → ≥ 10 escenas, ninguna > 9,6 s, sin huecos ni solapes.
- NOT_RUN: el vídeo de bolsa real regenerado con el worker y la voz; las tarjetas de frase clave son solo texto (con pocas partes salen muchas seguidas: se vigilará con un vídeo real); el mapa dentro del worker con un texto real.

## V-199 · Velas japonesas para explicar patrones y vista ampliada con aspecto de gráfica real

- Requisito (del propietario): un gráfico como el de bolsa y otro de velas con nuestros colores para explicar «el colgado» y otros conceptos; las gráficas deben verse con sus picos reales.
- Ejecución: `detectCandlePattern`, `patternCandles` y `candleScene` en `dossier-plan.ts` (colgado, martillo, estrella fugaz, doji); render real de un guion que nombra «hombre colgado» y lectura de fotogramas; la vista ampliada de la serie real pasa a exigir ≥ 45 puntos y conserva ≥ 30 (en una prueba anterior con 18 puntos se veía más suave que una gráfica real).
- Observado: velas verdes/rojas con volumen debajo, anillo sobre la vela clave y la serie real del IBEX con picos irregulares antes y después. Tests: forma del patrón (cuerpo pequeño, sombra ≥ 2× el cuerpo, tendencia previa, confirmación), detección literal y que la escena solo entra si el guion nombra el patrón.
- NOT_RUN: velas con datos reales (OHLC) de un valor: el proveedor actual solo guarda cierres; la escena es una ilustración sintética y así se rotula; otros patrones (envolvente, estrella de la mañana…); la escena de velas en vídeos que no son del formato de bolsa.

## V-200 · Conceptos de bolsa representativos (soporte, resistencia, tendencias, media móvil, rotura, gap, volatilidad) e indicador MACD

- Requisito (del propietario): poder explicar otras terminologías de bolsa con gráficas representativas; como ejemplo, indicadores como el MACD.
- Ejecución: catálogo de 12 conceptos con generador determinista de velas ilustrativas (`patternCandles`), `detectCandleConcepts` (literal del texto, hasta 2 por vídeo), niveles/recta/media/gap en la escena y panel MACD con `ema`/`macdSeries`/`bullishCross` (EMA12−EMA26, señal EMA9, histograma); render real de los 10 conceptos de velas + MACD + media móvil y lectura de fotogramas.
- Observado: cada concepto se reconoce a simple vista (líneas de soporte/resistencia tocadas varias veces, rectas de tendencia, rotura con volumen, hueco real del gap, rangos grandes y luego pequeños en la volatilidad, MACD con histograma rojo→verde y cruce alcista rodeado). Tests: formas (sombra ≥ 2× cuerpo, hueco real, nivel en el extremo, vela de rotura sobre el nivel), EMA con valores calculados a mano (k = 2/(p+1)), histograma = línea − señal, cruce posterior al giro, detección literal.
- NOT_RUN: datos reales (OHLC) de un valor con MACD/medias (el proveedor guarda solo cierres: sería el siguiente paso); RSI, Bollinger, volumen relativo, soportes dinámicos; la elección automática cuando el guion nombra más de 2 conceptos (se muestran los 2 primeros); un vídeo de bolsa completo con voz y worker. Todas las escenas están rotuladas «ILUSTRACIÓN»: no son datos de mercado.

## V-201 · Estudio de un manual de análisis técnico para planificar los vídeos de bolsa

- Requisito (del propietario): tomar documentación para saber qué falta y cómo permitir elegir los conceptos a explicar; el texto no debe copiarse, es solo para aprender.
- Ejecución: lectura del índice completo (19 capítulos) y de varias páginas del PDF escaneado, convertidas a imagen y leídas a mano (no hay OCR en el contenedor); cruce con lo que ya dibuja el motor; resultado en `docs/BOLSA_CONCEPTS.md` (mapa capítulo→concepto→gráfico→estado, decisiones de diseño, propuesta de selección de conceptos, hoja de ruta, riesgos, preguntas).
- Observado: hay ≈ 45-50 conceptos dibujables; hoy se cubren 12 + MACD. Las páginas muestreadas que salieron eran de puntos y figuras y Elliott (el desfase entre páginas impresas y PDF no permitió llegar con precisión a las de MACD/velas), así que las definiciones de esos conceptos salen del índice y del conocimiento general, no de una lectura detallada del capítulo.
- NOT_RUN: lectura capítulo a capítulo (con OCR); implementación del selector/registro; el PDF no se guarda en el repositorio ni se copia texto o figuras.

## V-202 · Registro de 39 conceptos de bolsa, tutorial en tema libre y selector en el panel

- Requisito (del propietario, tras ver un vídeo «MACD» sin gráficos): integrar los conceptos del manual en el tema libre (sin contraste), elegirlos en el panel (2-3, hasta 4), con rendimiento cuidado.
- Causa del vídeo sin gráficos: el vídeo salió por el pipeline de noticias, y las escenas de velas solo existían en el formato de bolsa (dossier). Además el texto «12 días / 26 días» generaba comparativas y «Bolsa» una ubicación.
- Ejecución: `concepts.ts` (catálogo con familia, nivel, requisitos y definición; detección con literal; 39 generadores; EMA, MACD, RSI, estocástico y Bollinger calculados), escena de un SVG + barrido `clipR`, layout `concept` en el pipeline de noticias (ancla = rótulo, camarógrafo estático), `tutorial`/`concepts` en el render, `figures:false` en el director, `POST /v1/admin/topic/tutorial` + `GET /v1/admin/topic/concepts`, worker que lee `CONCEPTOS_IDS`, salta contraste y datos, y selector en el panel. Renders reales de los 39 conceptos y de un tutorial MACD + soporte en la zona de escena.
- Observado: cada concepto se reconoce en el fotograma; el tutorial sincroniza cada escena con la frase que la nombra; sin comparativas de «días» ni ubicación; sin recuadro oscuro en la zona de escena. Tests: 867 (catálogo coherente, reconocimiento de los 39 por su nombre, «el más largo gana», selección y orden, indicadores contra valores a mano, formas por familia, ≤ 12 nodos por escena, API con DB). Panel verificado con Playwright (casillas, límite de 4, botón). Rendimiento: 22,3 s con conceptos frente a 22,8 s sin ellos (44 s de vídeo).
- NOT_RUN: un tutorial completo con voz y modelo reales (el guion lo escribe el modelo local; no se probó que nombre cada concepto con el literal exacto: si no lo hace, el rótulo es el nombre del catálogo); datos reales OHLC; `a11y:flows` (falla igual sin mi cambio por esperar una tabla con datos en una base vacía); prerrequisitos automáticos.

## V-203 · Tutoriales sin fotos de fondo, con el gráfico resaltado sobre un panel y visible mientras se explica

- Requisito (del propietario, tras ver un tutorial real): el gráfico debe verse sobre un fondo que lo resalte (legibilidad/accesibilidad, como en el formato de bolsa); un tutorial no lleva imágenes de fondo; en el vídeo MACD la transición era muy rápida y no se veían las líneas mientras se explicaba.
- Causa: la escena del segundo concepto (MACD) duraba ≈ 2 s porque los iconos de relleno que seguían heredaban el tiempo al empezar antes (cada escena dura hasta que entra la siguiente), y las líneas del indicador entraban a los ≈ 4 s de la escena.
- Corrección: en un tutorial solo hay escenas de concepto (más el cierre), así que cada gráfico dura hasta que se nombra el siguiente; el worker no busca fotos ni sticker; panel de fondo con `bg0` de la paleta (≈ 92 % opaco) y borde del color de acento, rejilla más visible; barrido y líneas más cortos en escenas breves; cámara PM con acercamiento lento. Prueba e2e: sin búsqueda de imágenes ni de GIPHY, solo la marca de agua como imagen, una escena «ILUSTRACIÓN» por concepto.
- Observado: render con el guion del vídeo adjunto: SOPORTE ≈ 10 s y MACD ≈ 20 s en pantalla con el panel MACD (línea, señal, histograma y cruce) visibles de principio a fin.
- NOT_RUN: el contraste numérico del panel con cada paleta (solo revisado a ojo con la verde); un tutorial con voz real.

## V-204 · Guionista de tutoriales con arnés y modo clase pausado

- Requisito (del propietario, tras ver el guion que escribió el modelo): un guion «digno de maestría», con más salida (el modelo escribía ≈ 50 palabras), apoyado en director, guionista, camarógrafo y transiciones; en una clase la transición debe ser pausada.
- Causa del guion corto: los tutoriales usaban el prompt de noticias (55-90 palabras, «usa solo hechos del artículo», tono neutral, gancho de noticia) y el contexto del canal (30-40 s).
- Ejecución: `tutorial.ts` (prompt de profesor, `tutorialWords`, `checkTutorialScript`), integración en `analyzeFast` (hasta 3 intentos con los avisos como corrección, sin comprobación de «frases poco respaldadas», sin contexto del canal), orden de los conceptos por la voz, fundido de 0,85 s y solape de 0,9 s tras un concepto (también en el director y al desplazar por la portada), sin transiciones especiales, y tres tiempos de aparición repartidos en escenas largas. Pruebas con modelo simulado: primer guion sin «MACD» → segunda llamada con el aviso → se queda con el bueno; tres fallos → se acepta con aviso.
- Observado: render de un tutorial de 86 s con un guion del tipo esperado (≈ 230 palabras): SOPORTE ≈ 35 s y MACD ≈ 40 s en pantalla; en el MACD las líneas entran hacia los 11 s de la escena y el anillo de la señal hacia los 20 s. Hallado y corregido en el camino: el orden de los conceptos se calculaba con el título primero y, con huecos de «subida/bajada» en el plan, el último concepto ocupaba el primer hueco.
- NOT_RUN: el guion real del modelo local con este prompt (puede tardar más por escribir 4-5 veces más; `num_predict` sube a ≈ 740 tokens con 2 conceptos); que respete la estructura sin repetir el nombre del concepto de forma forzada; la voz real; si 80-100 s es la duración que prefieres para YouTube Shorts/TikTok (el contexto del canal ya no la limita).

## V-205 · Tutorial escrito por bloques

- Observación del propietario: con el modelo local el guion del tutorial (MACD y soporte) salió con ≈ 85 palabras, sin analogías ni «cómo se ve en el gráfico» ni cuándo falla, y sin sección de gancho propia.
- Diagnóstico honesto: ese texto es compatible con el prompt antiguo de noticias (55-90 palabras) y NO habría pasado el arnés de V-204 (mínimo ≈ 165 palabras), que habría pedido una segunda versión; por eso lo más probable es que el sistema del propietario aún no tuviera esa versión (hay que actualizar: `git pull` y volver a construir los contenedores/`update.ps1`). Pero aunque la tuviera, una sola petición larga a un modelo pequeño puede quedarse corta: no se pudo comprobar con el modelo real.
- Cambio: el tutorial se escribe por partes (gancho → bloque por concepto → cierre), cada una con su prompt, comprobación y reintento, y se ensambla; el arnés global queda como último control. Con modelo simulado: 4 llamadas para 2 conceptos, guion de ≈ 200 palabras que nombra cada concepto y termina con pregunta; un bloque corto o sin el nombre se reescribe solo ese bloque con el aviso; si sigue mal se acepta el mejor con aviso.
- NOT_RUN: el modelo local real (calidad de las analogías, si respeta las 5-7 frases, tiempo total: ahora son n + 2 llamadas cortas en vez de una larga); la voz real.

## V-206 · Ficha didáctica por concepto (el «spec» que amplía la petición)

- Observación del propietario: la petición del tutorial solo manda los ids de los conceptos (`macd`, `support`) y el modelo, sin más contexto, rellena con texto vago; además había quitado el contexto de la cuenta del canal de bolsa. Respuesta: el contexto de la cuenta solo cambiaba la longitud (y en la versión que probó, la duración de 30-40 s o los 55-90 palabras por defecto sin contexto); la nueva versión ya no lo usa en tutoriales. Lo que faltaba era un spec que ampliase la petición: ahora cada concepto lleva su ficha (analogía, cómo se ve, cómo se lee, cuándo falla, regla) y el guionista la recibe en cada bloque.
- Ejecución: 39 fichas redactadas por nosotros y comprobadas contra la forma que dibuja cada concepto; `conceptBriefFull` las incorpora al texto base; `tutorialDefs` las lee y el prompt de bloque las incluye («Ficha de apoyo»). Tests: las 39 existen y están completas, sin precios; ida y vuelta del texto base; el prompt de bloque recibe la ficha.
- NOT_RUN: calidad del guion con el modelo real; revisión de las fichas por un especialista (están redactadas con cuidado pero no validadas por un profesional del sector).

## V-207 · Revisión funcional y visual de las 10 pantallas del panel

- Requisito (del propietario): repasar la interfaz y cada pantalla a nivel de funcionalidad, como en la reestructuración de menús.
- Ejecución: servidor real sobre la base de pruebas con 3 noticias sembradas; capturas de las 10 secciones (escritorio, oscuro/claro y 375 px), `a11y:audit` en 3 configuraciones (0 incidencias en las 10 secciones), y un recorrido funcional con Playwright (`tools/ui-tour.cjs`): 14 comprobaciones.
- Hallazgos y cambios: (1) Panorama mandaba a la terminal (`npm run cms -- accounts:add`) pese a existir el asistente de Cuentas → ahora ofrece «Conectar una cuenta»; (2) Vídeos vacío y Publicaciones sin resultados no ofrecían salida → «Crear el primero» y «Ver vídeos listos»; (3) `docs/ADMIN.md` decía 9 secciones y omitía «Guion de producto» y el tutorial de bolsa → actualizado.
- Observado correcto: sin errores de consola ni respuestas HTTP ≥ 400 en el recorrido; filtros de Noticias y Feeds; «Conectar» desactivado y explicado cuando falta la clave de cifrado; el tutorial sin Ollama avisa con claridad; Ctrl K y «?»; el selector de conceptos no desborda en móvil.
- NOT_RUN: lector de pantalla real; flujos que requieren cuentas conectadas, vídeos renderizados o publicaciones (la base de pruebas no los tiene: Revisión, Vídeos y Publicaciones se vieron solo en estado vacío/mínimo); `a11y:flows` (espera una tabla en base vacía y falla igual sin mis cambios).

## V-208 · Rendimiento: dos revisiones del código y mejoras medidas

- Requisito (del propietario): revisar el código dos veces buscando rendimiento y aplicar los cambios.
- Revisión 1 (perfilado, 4 núcleos): construir un plan cuesta 3-11 ms (no es el cuello); el render sí: 31-41 ms/fotograma de dibujo en un hilo (plan de tutorial) + x264 ≈ 12 ms/fotograma en CPU. Desglose por variantes del plan en t = 12 s: fondo 13,6 ms (dos manchas desenfocadas), escena 24 ms (panel 6,3 + SVG de velas 8 + SVG de líneas 5,5), velo 2,6, grano 1,4, subtítulos 1,5. Hallazgo: el camino general de tiny-skia para dibujar un sprite cuesta ≈ 10 ns/píxel y la escala de la cámara obligaba a reescalar cada sprite por separado.
- Revisión 2 (descartes y comprobaciones): ampliar las manchas una vez al preparar NO mejoraba (≈ 10,5 ms: el coste era componer, no escalar); `x264 superfast` NO mejora (más CPU y el fichero 3,5×); aplicar la «cámara en capa» a las escenas de iconos y al dossier EMPEORABA (+10 % y +130 %), así que solo se usa en conceptos; el plan JSON mide 55-68 KB y se construye en milisegundos.
- Cambios aplicados: (1) composición rápida `blit.rs` (SWAR) para source-over con traslación entera, también en las capas con fundido; (2) cámara en capa solo en escenas de concepto; (3) manchas desenfocadas ampliadas al preparar; (4) migración `0008_indexes.sql` con 7 índices.
- Medido (render completo, usuario CPU / pared, antes → después, 2 pasadas cada uno): tutorial 86 s 138,4 s → 125,7 s CPU y 39,8 s → 36,2 s (−9 %); dossier 75,5 s → 69,4 s (−8 %) y 21,7 s → 19,8 s; noticias 73,5 s → 68,6 s (−7 %); mapa 51,5 s → 48,8 s (−5 %). Fotograma suelto (banco de un hilo): fondo 13,6 → 6,5 ms; escena de tutorial 41 → 26,6 ms (−35 %); noticias en reposo 28,5 → 21,4 ms (−25 %); durante el fundido entre escenas sin mejora (≈ 62 ms). Calidad: PSNR ≈ 39 dB frente a la versión sin capa de cámara (diferencias de remuestreo, sin cambio visible).
- Base de datos (30.000 artículos y 60.000 análisis, Postgres local): cola de revisión (artículos en espera con su último análisis) 300 ms → 2,7 ms; recuento de ingestas de la última hora (se ejecuta en cada alta) 8,4 ms → 0,9 ms.
- NOT_RUN: Windows ni NVENC (solo Linux/x264); la mejora en el equipo del propietario (otra CPU, NVENC); el fundido entre escenas sigue siendo el fotograma más caro (≈ 2×) y es la siguiente mejora posible; el panel (JS) no se perfiló (carga en < 1 s en el recorrido).

## V-209 · Cámara de llegada: de +11-21 % a +2-3 % de coste

- Requisito (del propietario): reducir a 0 % el coste de la cámara.
- Revisión: con el motor actual la cámara costaba **+11 % de CPU en noticias (60 s) y +21 % en un tutorial** (render completo, 3 pasadas): la cámara reescalaba con filtro cada sprite en cada fotograma de toda la escena (el camino rápido de V-208 solo vale sin escala).
- Cambio: la cámara pasa a ser una «llegada» de ≈ 1 s que termina en escala 1 y desplazamiento 0 (`settlePoses`); el resto de la escena se dibuja por el camino rápido. Se mantiene la intención de cada plano (abierto = llega desde lejos, cerrado = desde cerca, travelling = más o menos recorrido, paneo = desplazamiento inicial) y el ángulo persiste.
- Medido (3 pasadas, CPU de usuario / pared): noticias: sin cámara 78,4 s / 24,5 s; cámara anterior 85-87 s / 26,3-27,1 s; cámara de llegada 80,3 s / 25,0 s (+2,4 %). Tutorial: sin cámara 75,0 s / 21,9 s; anterior 90,6 s / 26,0 s; de llegada 76,9 s / 22,4 s (+2,5 %). Acortar la llegada de 1,1 s a 0,75 s no cambia de forma medible (±0,5 %).
- Efecto secundario bueno: asentadas, las escenas se dibujan a escala 1, sin el suavizado de un sprite reescalado (texto más nítido, relevante para la accesibilidad).
- NOT_RUN: no se llega a 0 % (los ≈ 1 s de llegada se reescalan); un reescalado propio más rápido que el de tiny-skia (SWAR) podría bajar ese resto; si el propietario prefiere el movimiento continuo (más vivo, +11-21 %), es un cambio de una línea en `native.ts` (usar `shotPoses` en vez de `settlePoses`); no se ha mirado un vídeo completo con el nuevo movimiento (solo cifras y tests de pose).


## V-210 · Plan de clase JSON, voz en partes y dos cargas en la UI
- requirement: el guionista indica al motor qué poner en escena; voz y vídeo más rápidos y visibles
- environment: sandbox
- execution: `tsc`, suite completa (916+ pruebas, BD/Redis locales de test), `cargo test --release` (32), prettier
- observed: pruebas del plan (coincidencia con el guion, ignorado si se edita, tiempos por rol, escenas por bloque), de JSON tolerante y respaldo a texto plano, del tracker de fases y de las barras; el brief ahora usa `- Nombre [id]:`
- NOT_RUN: cumplimiento real de JSON por un modelo local; aceleración medida de Edge TTS en partes y concat real con ffmpeg; el vídeo c20b5109 salió de una compilación anterior y no se pudo reproducir con la actual (da 3 escenas en orden)
- status: PASS (con lo anterior sin ejecutar)

## V-211 · Casillas de fondos al crear un vídeo
- requirement (del propietario): al crear, una casilla «sin imágenes de fondo» marcada por defecto y «parallax» desmarcada
- execution: API (`visuals` en las 4 rutas de creación → `article_visuals:<id>`), worker editorial (aplica `imagesMode: "none"` / `parallax`), panel; Playwright contra la API real con la BD de test
- observed: al abrir «Mi propio texto» las casillas salen `[sin imágenes ✓, parallax desactivado]`; al desmarcar, parallax se habilita; e2e: «sin imágenes» llega al análisis como `imagesMode: "none"`; un valor inválido se ignora (manda la configuración)
- status: PASS

## V-212 · Apertura épica con la miniatura
- execution: `openerGroup` + `coverGroup({ t0 })` en noticias y dossier; worker `openerFor` (portada elegida `<id>-thumb.jpg` o portada «bold» compuesta al vuelo); render real con `cms-render --snap` a 0,02 / 0,5 / 0,8 / 1,1 / 2 s con portada vertical compuesta y con portada apaisada elegida
- observed: fotograma 0 = la portada; golpe con destello a 0,5 s; a 1,1 s ya no queda rastro del zoom y el titular disruptivo está formándose; la apaisada se ve entera como tarjeta sobre su foto desenfocada
- NOT_RUN: medida del coste de render (son ≈ 0,95 s de nodos ya existentes: imagen o el plan de portada); efecto real en la vista previa que eligen TikTok/YouTube (cada plataforma elige su fotograma o usa la miniatura subida)
- status: PASS

## V-213 · Columnas 3D, «por ciento» y cifras que caben
- execution: prismas SVG en la escena «change»; `percentFigures` con «por ciento/cien»; ajuste de tamaño y unidad en línea propia en «stat»; `subjectBefore` para la etiqueta; render real del guion «El gasto público pasó de 503.000 a más de 766.000 millones de euros… del 52 por ciento»
- observed: antes, el contador cortaba «millones de €» por la derecha, la etiqueta era «Década»/«Banco» y «52 por ciento» no tenía escena; ahora: columnas 3D con «503.000 millones de €» bajo la primera, contador hasta 766.000 sin pisar el título, «52 %» anclado al número y «Deuda pública» como etiqueta
- status: PASS

## V-214 · Mapas fuera del catálogo con OpenStreetMap (Nominatim)
- execution: `@cms/quakes/geocode.ts` (candidatos literales, caché, ≥ 1,1 s entre peticiones, UA genérico, coincidencia clara), `MAP_GEOCODE` (apagado por defecto), prueba del worker con `fetch` simulado; render real de «Getafe» con atribución
- observed: con una sola chincheta el mapa ignoraba la ventana del lugar (8°) y una ciudad de interior quedaba sin costa a la vista: ahora usa su `span` (14°, como el catálogo) y se ve la península con la chincheta
- NOT_RUN: **ninguna llamada real a Nominatim** (el sandbox la bloquea: HTTP 403 del proxy); la precisión de los candidatos en noticias reales; Overpass/teselas (no se usan)
- status: PASS (con lo anterior sin ejecutar)

## V-215 · Tutorial: requisitos previos, ejemplo real con velas OHLC y plan de curso
- execution: `missingPrereqs`, `coursePlan` (18 episodios, cada requisito antes), `realShape` con indicadores calculados con todo el histórico y recortados a 40 velas, `fetchOhlc` (Yahoo/Binance, caché por día), `EJEMPLO_REAL` en el texto, API (`example`, `prereqs`, `GET /topic/course`), panel; render real de un MACD con velas simuladas a ≈ 4 €; Playwright del panel
- observed: rótulo «EJEMPLO REAL · BANCO SANTANDER» y «Datos: Yahoo Finance · SAN · velas diarias hasta 04/12/2026»; el MACD ya se ve formado desde la primera vela (antes, calculado solo con 40 velas, empezaba plano); una figura con ejemplo pedido sigue siendo «ILUSTRACIÓN»; si Yahoo responde 429, ilustración y aviso; el panel pedía el plan de curso 10 veces por los repintados: corregido a 1
- NOT_RUN: **descarga real de Yahoo/Binance** (bloqueadas en el sandbox); que el guion de un modelo real respete «no describas precios del gráfico»
- status: PASS (con lo anterior sin ejecutar)

## V-216 · Guion visual por frase y simulación de tutoriales
- requirement (del propietario): simular el vídeo de un guion real (tendencia alcista, estrella fugaz, doji) y ajustar escena y contexto para que el gráfico acompañe a la voz
- execution: `tools/tutorial-sim.mts` con el guion del propietario; `conceptSteps`/`scheduleSteps`/`lintVisualScript`/`conceptScreen`; `SpeechTimeline.startOf`; render real con `cms-render --snap` en 12 instantes; pruebas del caso real (renderer) y del guionista (reintento sin nombre al inicio, cierre de plantilla)
- observed ANTES: la tendencia pasaba 36 s con 2 cambios y su recta tocaba solo 2 mínimos, mientras la voz decía «al menos tres» y «dos puntos no confirman nada»; las líneas entraban 2 s antes de nombrarlas; la estrella fugaz y el doji se rodeaban al final del bloque (48 s y 72 s) en vez de cuando se describen (38 s y 59 s); la «resistencia» y la «vela siguiente» no se dibujaban; el guion no tenía cierre
- observed DESPUÉS: tendencia con velas 3,4 s → escalera 7,9 s → recta 11,2 s → toques 21,2 s → repaso 30,6 s; estrella fugaz rodeada a 40,9 s, confirmación a 52,4 s y resistencia a 55,8 s; doji a 61,9 s y vela siguiente a 73,6 s; en los fotogramas, cada elemento coincide con su frase
- NOT_RUN: voz real (los tiempos son aproximados, 2,75 palabras/s); un modelo real con la nueva ficha «En pantalla»; el patrón de los avisos en otros conceptos fuera de estos tres
- status: PASS (con lo anterior sin ejecutar)

## V-217 · Revisión 360: guion literal, revisión genérica del vídeo y correcciones verificadas
- execution: revisor independiente de fallos (17 hallazgos, leídos uno a uno) + simulación genérica (`video:sim`) de un guion de noticia; pruebas nuevas en renderer, ai, tts, sports, api y worker (e2e)
- corregido (con prueba): JSON de bloque con comillas tipográficas dentro (la voz habría leído `{"frases":…`); NaN en el plan con un índice sin volumen (^IBEX); el regenerado escribía SOBRE el vídeo ya revisado (ahora temporal + renombrado tras validar); `bg{n}` del panel desalineado de su licencia si una foto fallaba; publicador que no se podía construir quedaba en UNKNOWN (ahora FAILED reintentable); horas y rangos tomados como marcador («a las 21:00», «de 3 a 5»); portadas `score`/`quake` con 403; categoría por subcadenas («votan» = OTAN, «obligado» = liga); voz partida en «EE.UU.»/«3.5»; palabra clave de la portada que se salía del lienzo; límite de Nominatim no atómico; IDs de 36 guiones → 500; nombre «..» en el fondo de portada → 500; valor de comparativa no literal; fase de voz sin «error»; límite de miniaturas superable; intervalos del panel que se solapaban o no se limpiaban
- encontrado con la simulación: título cortado en el punto de miles («…pasó de 503»); una cifra dicha durante la portada del titular se perdía (ahora su escena entra al despejarse si se dijo en sus últimos 4 s)
- rendimiento MEDIDO (render real de 20 s, 3 pasadas, 4 núcleos): la apertura con miniatura costaba +1,1 s (+10 %); portada rasterizada una vez en paralelo con la voz + titular sin dibujar mientras está tapado → ≈ +0,35 s (ruido ±0,3 s); mismo resultado visible
- NOT_RUN: el revisor de rendimiento independiente no terminó (límite de uso) — no se han buscado más ahorros en Rust/x264 en esta pasada; panel del guion literal probado por código y prueba de API, no en navegador
- status: PASS (con lo anterior sin ejecutar)

## V-218 · n8n autónomo con aprobación por Telegram (núcleo)
- execution: `apps/api/src/auto.ts` (`/v1/auto/prompt|check|videos|pending|ideas`, decisión y regeneración con guion nuevo que REHACE el análisis), aprobación automática del guion en el worker, `n8n/workflows/telegram-video-bot.json` (40 nodos, generado y probado), importador del «todo en 1» que enlaza solo la credencial de la API en los dos workflows (ejecutado en local con node)
- observed: 6 pruebas de API con PostgreSQL real, 1 e2e del worker (guion aprobado solo, `decided_by` = n8n), 8 pruebas del workflow ejecutando el código real de sus nodos (solo el chat del propietario; sin propietario no atiende a nadie; botones con uuid validado; corrección única ante 422; respuestas OpenAI/Ollama y `<think>`; el cambio pedido viaja como dato)
- NOT_RUN: n8n real, bot de Telegram real, LLM real en un VPS; los parámetros de los nodos de Telegram/Switch son de n8n 1.x y pueden requerir ajustes menores al importar
- status: PASS (con lo anterior sin ejecutar)

## V-219 · Telegram real: publicador y botones (sin n8n)
- execution: bot real con token por variable de entorno (nunca en el repo); `getMe`, `getWebhookInfo`, `getUpdates`, `sendMessage` al chat del propietario; `TelegramPublisher` (`validate`, `connect`, `getAccountInfo`, `publish` con un mp4 de 2 s generado con ffmpeg, `deletePublication`); script temporal (ya eliminado): mensaje con botones `acc|reg|dis:<uuid>` → pulsación → validación con el mismo patrón del workflow → `answerCallbackQuery`
- observed: el bot responde, no tiene webhook, el mensaje llegó al chat, el vídeo se publicó y se borró (`PUBLISHED`, borrado `true`); script de botones → `PASS botón recibido y validado (acc)` tras pulsar «Aceptar» en el chat real
- NOT_RUN: n8n real (el workflow `telegram-video-bot*.json` sigue sin ejecutarse importado); LLM real; publicación a un canal o grupo (solo chat privado)
- status: PASS (con lo anterior sin ejecutar)

## V-220 · HTTPS autofirmado en Docker (Caddy)
- execution: servicio `https` en `docker-compose.full.yml` + `infra/caddy/Caddyfile` (`tls internal`, host 18443 → n8n, 8444 → panel/API); `docker compose config`, `up -d` en Docker Desktop (Windows, n8n 3.4.4 con `latest`), importación `--profile import`
- observed: `config` válida; con 8443 ocupado en el host (proceso en WSL) Caddy no arrancaba → el host usa 18443 (el contenedor sigue en 8443); `curl -k https://localhost:18443/healthz` = 200 y `https://localhost:8444/health` = 200; Caddy obtiene el certificado de `localhost` (emisor `local`); n8n arranca con `N8N_PROXY_HOPS=1` sin avisos; el importador crea la credencial y los 3 workflows
- NOT_RUN: confianza en la CA desde el navegador (se probó con `curl -k`); que n8n use bien la IP real del cliente tras el proxy; ejecución de los workflows (V-218)
- status: PASS (con lo anterior sin ejecutar)

## V-221 · Bot local en n8n: parada, aprobación del guion y render nativo en Docker
- execution: workflow local importado y publicado en n8n 3.4.4 (Docker Desktop, Windows); mensajes reales de Telegram; LLM llama.cpp (IQ2) en el host; render nativo medido; pruebas `tests/n8n-telegram.test.ts` (19), `tests/n8n.test.ts` (7) y `apps/api/test/auto.test.ts` (8, con PostgreSQL real)
- observed: con el modelo razonador y `max_tokens: 700` el `content` llegaba vacío (`finish_reason: length`) → guion de 0 palabras → 422; con `enable_thinking:false` y 3000 tokens devuelve ~216 palabras; el offset de `getUpdates` guardado en datos estáticos no basta (las ejecuciones de 3 s se solapan): un solo «/stop» se reprocesó 40+ veces y creó 18 vídeos basura → se confirma el mensaje en Telegram al leerlo; con `RENDER_NATIVE_ENCODER=nvenc` sin GPU en el contenedor cada render falla 5 veces (CPU al 593 %); con x264 un vídeo de 26,5 s (1080×1920, 20 MB, `engine: native`) tarda 64,8 s en total; NVENC con `--gpus all` funciona pero 1,9 s frente a 2,0 s (x264 veryfast) en 10 s de vídeo
- NOT_RUN: el flujo completo por Telegram tras estos cambios (idea → guion → «ok» → vídeo → botones → publicación) con el workflow publicado; el rechazo del validador sobre ~10 guiones del modelo IQ2; el motor nativo con la GPU (wgpu/Vulkan) fuera de Docker
- status: PASS (con lo anterior sin ejecutar)

## V-222 · Por qué el render nativo tardaba 64,8 s en Docker y cuánto baja
- execution: `cms-render --bench` y renders completos con el mismo plan (20,56 s, 493 fotogramas, 1080×1920) en el contenedor de workers (8 vCPU) y en Windows con `native/bin/cms-render.exe` (i7-9700K, RTX 5060 Ti); pipeline real de 26-29 s de vídeo medido con `renderMs`; prueba de Vulkan en el contenedor (`--device /dev/dxg`, Mesa 22.3 y 25.0 de backports)
- observed: el 87 % de los 64,8 s era el dibujo (fase vídeo 56,5 s; la voz 0,08 s). `PARALLAX_DEFAULT=true` en `docker.env` (el repo trae `false`): el parallax en CPU cuesta 65 ms/fotograma frente a 4,5 ms en GPU, y es el 76 % del tiempo de cada fotograma. Mismo plan: Docker CPU 32 s · Windows CPU 35,5 s · Windows GPU+x264 12,3 s · GPU+NVENC 11,2 s · CPU sin parallax (fondo de foto normal) 9,5 s. Pipeline real con `PARALLAX_DEFAULT=false`: 64,8 → 22,5-26 s totales (vídeo de 29 s; fase de dibujo 56,5 → 19,9 s). Cada efecto (apertura, transiciones, cámara, grano) cuesta ≤ 2 s. El dibujo escala solo 4,4× con 8 hilos (1 → 141 s, 2 → 71 s, 4 → 41 s, 8 → 32 s): limitado por ancho de banda de memoria (muchas pasadas de 8 MB a pantalla completa por fotograma). NVENC frente a x264: 1,7 s frente a 3,2 s solo codificando 20 s de vídeo; no cambia el total porque el cuello es el dibujo. Vulkan en Docker Desktop: el contenedor ve la GPU (`/dev/dxg`, `libd3d12.so`) pero Debian 12 no incluye el driver Mesa «dzn»: solo `llvmpipe` (CPU)
- NOT_RUN: render nativo con GPU dentro de Docker (haría falta compilar Mesa con dzn o ejecutar los workers en el host); optimización del dibujo de fotos/cámara en `draw.rs` (no perfilado a nivel de función: no hay `perf` en la imagen); calidad visual comparada entre parallax y fondo plano
- status: PASS (con lo anterior sin ejecutar)

## V-223 · Cambios en lenguaje natural y dirección del LLM para el render nativo
- execution: `POST /v1/auto/revise` (guionista → comprobaciones duras → revisor LLM → reintentos ≤3 → director/camarógrafo con `checkBrief`), `brief` (DirectorBrief) viaja n8n → API → `literalContent` (`DIRECCION_JSON`) → `analyzeFast`; nodo n8n «Primera revisión»; batería con el LLM real (IQ2) sobre 6 temas con vídeos renderizados (nativo, ~30 s)
- observed: el render usó las escenas, la paleta/tono y las consultas de imagen del director (`sceneLayouts`, `scenesInferred:false`); las comprobaciones duras (≤150 palabras, cifras que nadie dio, deriva de tema, steps/orbit/duo/headline/place válidos) corrigieron erratas e invenciones del modelo en 1–3 rondas. 127 pruebas pasan (ai, revise, n8n)
- NOT_RUN: el flujo completo por Telegram con el workflow reimportado; el modelo IQ2 aún deja alguna errata/cifra («noventa minutos») que el revisor no siempre detecta; juicio visual del vídeo por una persona
- status: PASS (con lo anterior sin ejecutar)

## V-224 · Búsqueda web (SearXNG) y motor de render elegible por vídeo (nativo o HyperFrames)
- execution: servicio `searxng` interno (sin puertos) + `apps/api/src/search.ts`; `Dockerfile` con `HYPERFRAMES=true` (librerías de Chrome + `hyperframes browser ensure`, ruta en `/opt/hf-home/chrome-path`), `chromeFromImage()` en `packages/renderer/src/hyperframes.ts`, `engine:<id>` en `system_settings` (`POST /v1/auto/videos`, `decision`, `GET /v1/auto/engines`), override en `renderHandler`, botones «⚡ Nativo / 🎨 HyperFrames» en el workflow tras aprobar el guion
- observed: SearXNG devolvió 20 resultados reales y el guion incorporó un dato actual (2,90 €/kg, oleista.com). HyperFrames renderiza en el contenedor de workers endurecido (solo lectura, sin privilegios, `cap_drop: ALL`): 20 s de vídeo en 33,2 s; 27 s en 36,1 s con 4 procesos (6 → 37,2 s; captura rápida 35,8 s; sin GPU del navegador 40,0 s; fotos de 1080 o 2160 px no cambian: 37,6 / 38,7 s). Hizo falta `/dev/shm` ≥ 256 MB (`shm_size: 1g`), `/tmp` ≥ ~2 GB libres (tmpfs 4g en workers) y un HOME escribible. Mismo guion por el pipeline real: nativo 27,9 s de render (31 s en total), HyperFrames 63,4 s (67 s). Imagen: 1,65 GB. Pruebas: 36 del workflow, 10 de API con PostgreSQL real, 211 del renderer
- NOT_RUN: el flujo completo por Telegram con el workflow reimportado (botones reales); HTML libre del LLM para HyperFrames (la plantilla es la actual); por qué HyperFrames tarda 63 s en el pipeline y 36 s en el banco con la misma duración (no hay desglose por fase); el efecto de `WEB_SEARCH` con otros proveedores
- status: PASS (con lo anterior sin ejecutar)

## V-225 · HyperFrames con escenas recreadas por el LLM (arte SVG saneado)
- execution: `packages/renderer/src/art.ts` (`sanitizeArt`: lista cerrada de etiquetas/atributos con valores de formato fijo, ids renombrados, texto literal del guion, movimientos predefinidos `data-anim` ejecutados por nuestro GSAP), layout `art` en `scenes.ts`, `apps/workers/src/illustrate.ts` (una llamada al modelo por escena, validación y un reintento con los motivos), conectado en `renderHandler` solo con el motor HyperFrames (`HYPERFRAMES_ART`, `HYPERFRAMES_ART_MAX`); vídeos reales con el LLM local (IQ2) y fotogramas inspeccionados a ojo
- observed: el mar Muerto (4 de 6 escenas recreadas: atardecer con montañas, costa con hundimiento), dormir mejor (5 de 6: sol, termómetro con luna, persona caminando), el clásico (3 de 5: campo y balón, televisión). Tiempos: el ilustrador 25-53 s (3-5 escenas; el modelo genera ~100 tokens/s y con 4 peticiones a la vez apenas mejora: 23 s frente a 4×7 s), en paralelo con la voz; render total de 85 a 110 s según la duración (52-57 s de vídeo) frente a ~30 s del nativo. Pruebas: 6 del saneador y la escena, 4 del ilustrador
- NOT_RUN: pasada de seguridad con un SVG hostil dentro de Chrome real (solo pruebas unitarias del saneador); medir la calidad del arte con un modelo mayor que el IQ2; el arte para las escenas `steps`, `headline` y de datos (siguen con su plantilla a propósito); la categoría del vídeo («POLÍTICA» en uno de fútbol) y escenas de `steps` demasiado largas son de la dirección, no del arte
- status: PASS (con lo anterior sin ejecutar)

## V-226 · Investigación previa con cifras contrastadas y avisos inmediatos en Telegram
- execution: `research()` en `apps/api/src/search.ts` (3 consultas a SearXNG con `time_range=year`, extracción de cifras con unidad incluida «€/MWh», agrupadas por valor+unidad y sitios distintos; clasificadas en contrastadas (≥2 sitios), de una fuente y antiguas (>1 año); bloque con la fecha de hoy; caché 15 min). `GET /v1/auto/prompt?kind=idea&topic=…` añade la investigación al prompt del guionista (`researched:true`); `/v1/auto/revise` busca por defecto (`web:false` lo apaga). Workflow: «Aviso: recibido» al instante y «Aviso: generando» tras la investigación (nodos nuevos, 60 en total), reimportado con `Configuración` y credenciales conservadas.
- observed: tema «precio de la luz en España»: 1,1 s de investigación, cifras con fecha y fuente (83,45 €/MWh en 2025 por REE, 0,2465 €/kWh hoy), las de 2021 marcadas como antiguas. 7 pruebas de búsqueda/investigación y las del workflow pasan.
- NOT_RUN: mensajes reales en Telegram (hay que pulsar Publish); guion completo generado con el LLM IQ2 usando ese bloque (si respeta «solo con según [sitio]»); coincidencia «contrastada» es por valor exacto, no por redondeo (8 % vs 8,1 % no se unen); 4 pruebas ajenas fallan solo por no montar CLAUDE.md/scripts en el contenedor de pruebas.
- status: PASS parcial

## V-227 · Longitud del guion: objetivo 150, tolerancia 170, condensado automático
- execution: `apps/api/src/revise.ts` (`SOFT_MAX_WORDS=170`; hasta 170 sin aviso; por encima, motivo con el recuento exacto y cuántas palabras quitar; si tras 3 rondas sigue pasado, `fitLength`: pasada de condensado con el recuento exacto y, si no entra, `trimToFit` sin modelo que conserva gancho y pregunta final). Prompts de idea, reescritura y cambio piden sintetizar (explicación, contraste y porqué en 150). El revisor recibe ahora los datos de la web y la fecha de hoy.
- observed: 3 guiones reales con el LLM IQ2 salieron de 135, 141 y 143 palabras; pruebas de la API 175 pasan (incluye 181 → 140 por condensado y recorte).
- NOT_RUN: ya no sale el aviso de longitud, pero el revisor sigue rechazando por otros motivos (fecha del dato mal atribuida, «recomienda comprar o vender») en 2 de 3 temas.
- status: PASS parcial

## V-228 · Colas y mensajes en Telegram: estado por mensaje, botones y respuestas en hilo
- execution: causa de los mensajes «entrecortados»: el sondeo de 3 s solapa ejecuciones (el LLM tarda minutos) y el flujo guardaba «el último guion/tema/dirección» en datos estáticos de n8n, que se escriben al terminar cada ejecución (gana la última), así que «ok» o un cambio suelto podían aplicarse al guion equivocado. Ahora: (1) `PUT/GET /v1/auto/drafts/:chat:mensaje` guarda script/título/tema/dirección en la API por cada guion enviado; (2) el guion sale con ⚡ Nativo · 🎨 HyperFrames · ✏️ Cambiar · 🗑 Descartar (`sc:*`); los botones y las respuestas a ESE mensaje pasan por «Cargar borrador» → «Aplicar borrador» → «Qué hacer»; (3) texto suelto sin responder («ok», «más corto») ya no se adivina: se pide responder al guion concreto; una idea sigue siendo idea; (4) Responder, «He recibido» y «Estoy generando» van por la API de Telegram con `reply_parameters` (respuesta al mensaje concreto, `allow_sending_without_reply`) y ya no necesitan credencial de Telegram.
- observed: 42 pruebas del workflow (nube y local) con el código real de los nodos; pruebas de la API (borradores) pasan; el endpoint responde en la API desplegada; workflow reimportado (64 nodos, configuración y credenciales conservadas).
- NOT_RUN: mensajes reales en Telegram con varios guiones a la vez (hay que Publish); que Telegram acepte `reply_parameters` con el token real (la API lo admite; no se envió); botones de guiones enviados antes del cambio (sin borrador: se usa el texto del propio mensaje, sin título); `Elegir motor`/`eng:` quedan sin uso.
- status: PASS parcial

## V-229 · Repaso final del guion y animación del arte (oficio de HyperFrames)
- execution: (1) tras «Leer cambio», si el guion completado aún incumple puntos (`ok:false`), el workflow avisa («Guion completado, pero aún no cumple del todo… lo vuelvo a validar solo en esos puntos») y llama otra vez a `/v1/auto/revise` con `fix:true` (los puntos listados no cuentan como cifras «dadas»), máx. 2 repasos, antes de enseñar el guion (nodos «¿Quedan puntos?», «Aviso: repaso», «Preparar repaso»). (2) Arte SVG: entrada + movimiento continuo en `data-anim` («pop sway»), 18 presets, escalonado automático de 80 ms, ritmo de entrada con colas largas (expo/power4), cámara lenta por escena; el prompt del ilustrador lleva el «oficio de movimiento» destilado de la guía oficial de HyperFrames (`node_modules/hyperframes/dist/skills/hyperframes/references/motion.md`, Apache-2.0; no se instaló ninguna skill: el LLM local no es un agente) y exige ≥5 elementos animados y ≥3 movimientos.
- observed: central nuclear (4 de 6 escenas con arte, 98 s de arte), huracán (5 de 5, 105 s, 145 s en total); fotogramas con nubes que derivan, sol, evaporación, rayos, ondas y luna. Con 2600 tokens por escena el arte tardaba ~37 s por escena; con 1800 y <2800 caracteres ~21 s. Pruebas: 218 del renderer, 64 de workflow/revise.
- NOT_RUN: el repaso con Telegram real; juzgar el movimiento en vídeo (solo se miraron fotogramas sueltos); `data-motion-blur` de HyperFrames; categoría errónea («DEPORTES» en un huracán) y escenas `steps`/`headline` sin arte.
- status: PASS parcial

## V-230 · Arte HyperFrames con kit de formas, lienzo cuadrado en zona segura y animación a la voz (2026-12-09)

- check.record: EXECUTED. `packages/renderer/src/shapes.ts` (47 formas verificadas, acotadas para caber enteras en 400×400), `geometryQA` en `sanitizeArt` (ocupación, sujeto central, fuera de lienzo), `data-at="palabra"` → la entrada del elemento sigue a la voz (`timeline.startOf`).
- Lienzo: tarjeta CUADRADA (0,795·ancho del escenario) redondeada, dentro de la zona segura de HyperFrames (x 120–888, y 288–1248 en 1080×1920); la cámara se mueve dentro de la tarjeta.
- Render real (huracán, HyperFrames): 142 s total, arte 4 escenas en 97 s; fotogramas revisados: formas limpias y cuadradas. Defecto visto y corregido: formas recortadas en el borde (ahora acotadas).
- Chat: `autoFix` (última barrera sin modelo: quita frases con cifras inventadas/recomendación y cierra con pregunta), flag `soft` (solo objeción del revisor → no se enseña ⚠ tras 2 repasos), el director reparte escenas (≤ ≈45 palabras sin cambiar) para evitar el aviso «Montaje».
- Telemetría de HyperFrames: ya desactivada (`HYPERFRAMES_NO_TELEMETRY`, `DO_NOT_TRACK`).
- NOT_RUN: `hyperframes check` con navegador (HOME no escribible en la sesión).
- V-230b (2026-12-09): el ilustrador dibuja ahora la ESCENA COMPLETA por capas (cielo, plano medio, suelo, sujeto, detalles; trazos libres + kit como apoyo; 14-28 elementos, maxTokens 1900) y `geometryQA` exige ≥ 30 % de ocupación. Render real (huracán): 160 s, arte 4 escenas en 103 s; fotogramas con océano, tormenta sobre costa, casa y montañas reconocibles. Pendiente: escenas 1.ª y 5.ª aún dispersas; la escena `steps` larga repite plantilla ~18 s.

## V-231 · BGE-M3 (embeddings) en investigación, iconos y formas + escenas completas en `steps`/`headline` (2026-12-09)

- check.record: EXECUTED. `ollama pull bge-m3` en el equipo; desde el contenedor `api`: `POST host.docker.internal:11434/api/embed` (`options.num_gpu 0`, `keep_alive 30m`) → 1024 dim.; frase equivalente 0,73 de coseno frente a 0,42 la distinta. Latencia en CPU: 1.ª llamada 4,7 s (carga), 12 textos 0,76 s, 60 textos 4,0 s.
- Cliente `packages/ai/src/embed.ts` (caché, normalizado, Ollama u OpenAI, degrada a `undefined` sin servicio); config `EMBED_URL/MODEL/API/CPU` (en compose por defecto `http://host.docker.internal:11434`; vacío = sin embeddings).
- (1) `research`: `rankHits` descarta/ordena fuentes por cercanía al tema (≥ max(0,4; mejor−0,22)); `refineFigures` descarta cifras de frases ajenas al tema y fusiona la MISMA cifra de sitios distintos (misma unidad, valor ±2 %, coseno ≥ 0,8) para contrastarla.
- (3) Formas: el ilustrador recibe las 6 formas del kit más cercanas por significado a cada tramo (`SHAPE_GLOSS`). Iconos: `snapIcons` sustituye un icono inexistente del director por el más cercano del catálogo (vectores calculados por tandas de 64 en segundo plano al arrancar la API).
- Escenas completas: `steps` y `headline` también se dibujan (`ART_LAYOUTS`), `HYPERFRAMES_ART_MAX` 6. Gancho: si menos de 3 elementos entran en los 2,5 s iniciales, los primeros del dibujo entran escalonados al principio.
- Render real (luz en invierno, HyperFrames): 244 s total, arte 4 escenas ≈ 111 s; fotogramas cada 2 s: tarjeta poblada desde el segundo 2, escenas con sol/edificios, fuegos y casas, termómetro y tendencia.
- Ollama del equipo debe estar activo (`ollama serve`) con `bge-m3`; si no, todo sigue con las heurísticas anteriores. NOT_RUN: efecto medible de los embeddings en la calidad de las cifras (sin comparación A/B).

## V-232 · Resultados de la web sin duplicados (BGE-M3 junto a SearXNG)
- requirement (del propietario): BGE-M3 no sustituye al buscador; reordena y limpia sus resultados antes de dárselos al LLM
- execution: `rankHits` (apps/api/src/search.ts): además de ordenar por cercanía al tema y descartar lo ajeno (ya estaba), elimina resultados que cuentan la MISMA noticia (similitud ≥ 0,88; misma llamada de embeddings, sin coste extra), conserva el más relevante (a igualdad, el más reciente) y anota cuántos sitios la repetían (`also`); el prompt del guionista lo ve como «la misma noticia en N sitios más» (corroboración, no relleno)
- observed: pruebas con vectores a mano: tres resultados casi idénticos → uno con `also: 2`; un resultado con otro ángulo del tema (apagón) NO se descarta; sin embeddings devuelve los mismos; 1071 pruebas verdes
- NOT_RUN: umbral 0,88 con BGE-M3 real sobre resultados reales (se fijó a ojo; ajustar con ejemplos de SearXNG)
- status: PASS (con lo anterior sin ejecutar)

## V-233 · Vídeos de hasta 1 min 30 s: topes de palabras alineados con 90 s
- execution: 90 s × 2,4 palabras/s (`WORDS_PER_SECOND`) = 216 palabras (rango del contexto de canal 184-238). Los topes de la revisión/n8n eran 150 (tolera 170) ≈ 62-71 s y avisaban o recortaban un guion de 90 s. Ahora `MAX_WORDS=216`, `SOFT_MAX_WORDS=238` (`revise.ts`), reglas de `/v1/auto/prompt`, avisos de los dos workflows de n8n, reintento de `fast.ts` (>260), aviso de montaje `lintVideo` (>100 s con portada y cierre). El objetivo por defecto sigue en ≈130 palabras (≈ 55 s).
- observed: tsc limpio; pruebas de revise/auto/n8n/renderer/ai en verde con los nuevos topes.
- NOT_RUN: render real de un vídeo de 90 s (tiempo de render, memoria, subtítulos a ese ritmo) y su aceptación por cada plataforma.

## V-234 · Voz predeterminada Álvaro y ritmo de 2,8 palabras/s
- execution: `es` → `es-ES-AlvaroNeural` por defecto (`packages/tts`), panel con Álvaro primero y preseleccionado (Elvira, secundaria); `WORDS_PER_SECOND=2.8` y `TTS_RATE` por defecto `+17%` (2,4 × 1,17 ≈ 2,8). Topes de guion para 90 s: 252 (tolera 277) palabras en revisión, n8n y reglas del LLM; contadores del panel a 2,8.
- observed: pruebas unitarias con los nuevos valores.
- NOT_RUN: medición real de palabras/s de Álvaro a +17 % con Edge TTS (la cifra 2,8 es un cálculo, no una medida); ajustar `TTS_RATE` si la voz real dura más o menos de lo previsto, y comprobar que +17 % sigue siendo natural al oído.

## V-235 · BGE-M3 real en el sandbox: umbral de duplicados
- execution: Ollama 0.40.21 (binario descargado de ollama.com, CPU) + `ollama pull bge-m3` (registry.ollama.ai alcanzable desde el sandbox, 15 GB RAM, 4 CPU); `embedTexts` del proyecto con 8 titulares de ejemplo en español, 5,6 s la primera llamada (carga del modelo incluida).
- observed: dimensión 1024. La misma noticia redactada de 3 formas: coseno 0,69-0,80. Misma temática pero otra noticia: 0,53. Tema cercano distinto (apagón vs. luz): 0,40-0,43. Irrelevante: 0,32-0,39. Por eso el umbral de duplicados 0,88 (V-232) no habría descartado NINGUNA copia: `DUP` pasa a 0,66. IA/programación frente a IA/programación redactada distinto: 0,68 (también se fusionaría: es la misma idea).
- NOT_RUN: muestra de solo 8 titulares inventados; faltan resultados reales de SearXNG (red del sandbox sin buscadores) para afinar 0,66 y el filtro de relevancia max(0,4; mejor−0,22).

## V-236 · Laya 0.6.0 (checkpoint multilingüe) en CPU: prueba preliminar
- execution: venv aparte (torch 2.15 CPU, `pip install --only-binary :all: laya`), ejecutado con entorno mínimo (`env -i`, sin tokens) y `laya.Agent("convaiinnovations/laya-multilingual")`; 25 casos en español escritos a mano (no reales del proyecto): recomendación de compra/venta (sí/no), elección de tipo de escena (choice) y relevancia de una fuente frente a un tema.
- observed: carga 17,7 s; ≈ 100-115 ms por decisión en 4 CPU. Recomendación 10/12 (falla con «compran fondos indexados cada mes» 0,87 y «tu dinero compra menos» 0,62, ambas descriptivas); escena 7/8 (la fallida, «vecinos de Sevilla protestaron», es ambigua lugar/persona); relevancia 3/5 (da 0,02 a «el megavatio hora se encarece…» frente al tema «precio de la luz»: peor que BGE-M3, que la separa por coseno).
- NOT_RUN: muestra pequeña y propia, sin intervalos de confianza; memoria máxima; licencia de los pesos y qué hace el paquete `vegaml` (dependencia opaca); integración en el director o en `scriptIssues`; la suite completa del render nativo con Laya; comparación con las reglas actuales sobre casos reales.

## V-237 · Subtítulos con voz rápida, escenas quietas, cifras grandes y curvas GSAP
- execution: (1) Edge TTS a +0 %, +17 % y +30 % sobre el mismo guion de 178 palabras (Álvaro): los tiempos por palabra (`WordBoundary`) coinciden con las pausas reales del audio con un desfase medio de 0,04-0,05 s en los tres ritmos y sin deriva entre la 1.ª y la 2.ª mitad; fin del último boundary / duración del audio = 0,855 en ambos (escalan igual). Con `synthesizeParallel` (3 partes) los cues fusionados mantienen el mismo desfase constante (+0,19 s en el audio y en el último cue). `alignCaptions` con esos cues: 178/178 palabras, desfase máx. 0,00 s respecto a los cues. (2) `densifyScenes` (native.ts): una escena de cita de más de 9 s se parte en una cita por frase; el resto de escenas largas (iconos, cifra) reciben «cambios de la voz» (frase corta literal que entra con `elastic.out` cuando la voz llega a ella). Solo tiempos y texto: sin coste de render. (3) Resumen: el valor se achica para caber en su columna (`W·0,42` a ≈ 0,62·cuerpo por carácter) y ya no pisa el rótulo. (4) `ease.rs`: `elastic.{in,out,inOut}(amp,per)`, `circ.*`, `back.inOut`, `expo.inOut` y `steps(n)` (argumentos separados por coma); 32 pruebas de Rust en verde.
- observed: los vídeos de la tanda de 10 enviados por Telegram se montaron SIN cues de palabra (la herramienta llamaba a la CLI de edge-tts sin `WordBoundary`): sin ellos los subtítulos se reparten por longitud y se desajustan. `tools/flow-test.mts` usa ya `synthesizeParallel` con cues reales. En un render de prueba de 61 s los subtítulos y los cambios de la voz aparecen en su sitio.
- NOT_RUN: no he podido reproducir con cues reales un desajuste de subtítulos propio del ritmo +17 %; si persiste en el equipo del usuario hay que mirar su `source` (palabras/frases/ninguno) y su versión de edge-tts. Sin medir: coste de render de los cambios (se espera ≈ 0) y el resultado visual de cifras de 10+ dígitos en el resumen. Conceptos de bolsa para euríbor/IPC/tipos: el registro (38) es de análisis técnico (velas, soportes, medias…); los macro necesitan ilustraciones nuevas.

## V-238 · Sistema de animación `motion.ts` (estilo GSAP, sin coste extra por píxel)
- execution: nuevo `packages/renderer/src/motion.ts` (presets de entrada/salida, `staggerDelays`/`enterStagger`, bucles `pulse`/`float`/`shake`, clase `Timeline` con posiciones `<`, `>`, `+=x` y etiquetas) y curvas Rust `cubic(x1,y1,x2,y2)` y `wiggle(n)`; `native.ts` lo usa en el resumen (filas escalonadas con rebote) y en los chips de beats (`rubber`). `tsc` limpio, `vitest` completo 1083 pasados / 3 omitidos (112 ficheros), `cargo test --release` 32 pasados, prettier limpio; test nuevo `packages/renderer/test/motion.test.ts` (8).
- observed: todo se compila a los tweens del plan que el motor evalúa analíticamente por fotograma; no se añaden capas ni remuestreo, así que el coste de dibujo no cambia por diseño.
- NOT_RUN: no he medido el tiempo de render antes/después ni mirado fotogramas del resumen con el escalonado; faltan conceptos macro (euríbor, IPC, tipos) reutilizando los tutoriales de bolsa.

## V-239 · Conceptos macro (euríbor, IPC, Ibex…) con la ilustración de tendencia de los tutoriales de bolsa
- execution: `detectMacroMoves` (concepts.ts) reconoce «sujeto financiero + verbo de subida/bajada» («el euríbor sube», «el Ibex 35 cae»); en `native.ts` solo se usa si la categoría es economía, no es tutorial y no hay conceptos técnicos; reutiliza `uptrend`/`downtrend` (velas + recta de tendencia, rotuladas «ILUSTRACIÓN»), con la dirección tomada del verbo y el literal de la propia frase. NO entra en `detectConcepts` (los tests del dossier exigen que «el IBEX sube» no sea concepto). Test `macro-concepts.test.ts` (4). Render real de un guion de 4 frases (economía, voz muda de 32 s): capas rise,concept,concept,rise,fall,fall,cta; plan 60 ms, render 24,8 s (CPU del sandbox); fotogramas vistos: «EURÍBOR SUBE · ILUSTRACIÓN» con velas y recta alcista.
- observed: la ilustración es genérica (no son datos reales del euríbor); el literal se muestra en mayúsculas como título.
- NOT_RUN: comparar el tiempo de render con el de antes del motor `motion`; falsos positivos con muchos textos reales; cifras reales del euríbor/IPC en el gráfico (requeriría una fuente de datos verificada).

## V-240 · Caída de una empresa cotizada: serie real buscada en Yahoo, máximo/mínimo fechados y caída desde el máximo
- execution: `companyMentions` (market/lookup.ts) extrae las empresas que protagonizan un movimiento en bolsa («Fluidra cae…», «acciones de Indra Sistemas») y SOLO si el texto habla de bolsa; `resolveMarketChart` las busca en Yahoo con `lookupInstrument` (estricto: el nombre debe coincidir con el inicio del de la acción) cuando no están en el catálogo (`lookupCompanies:false` lo desactiva). La escena de gráfico marca el máximo y el mínimo reales (valor y fecha) y, si el último cierre está ≥ 3 % por debajo del máximo, un chip «▼ x % vs máx» calculado de los puntos. Tests nuevos en `packages/market/test/lookup.test.ts` con `fetch` simulado (18 pasan en el paquete). Render de prueba con una serie SINTÉTICA rotulada como tal (13-15 s, 14 s de vídeo): fotogramas vistos, sin solapes tras ajustar posiciones.
- observed: sin serie real (Yahoo falla o el nombre no coincide) no hay gráfico y el vídeo sale igual; nunca se inventan puntos.
- NOT_RUN: Yahoo real (bloqueado en el sandbox; endpoint no oficial); falsos positivos del extractor con noticias reales; que el texto del guion coincida con el movimiento real (el contraste noticia↔serie ya existe, V-22x, pero no se probó con este flujo nuevo).

## V-241 · Etiquetas del gráfico de bolsa sin solaparse
- execution: el usuario vio en una captura etiquetas pisadas (máx/mín sobre la cifra, el chip y el pie). Corregido: las etiquetas de máximo y mínimo se colocan dentro del área con candidatos (debajo/encima, centrada/derecha/izquierda), descartando los que pisen puntos, otras etiquetas o el borde, y prefiriendo los que no cruzan la línea; el chip «▼ x % vs máx» va en la fila de la cifra. Render de prueba con serie sintética y fotogramas vistos: sin texto sobre texto.
- observed: con una curva que ocupa todo el área, alguna etiqueta puede rozar la línea (se prefiere eso a no mostrarla).
- NOT_RUN: series reales con picos pegados a los bordes o máximo y mínimo muy juntos (solo se probó una serie).

## V-242 · Fuentes más veraces: euríbor oficial del BCE y comprobación de qué está disponible
- execution: desde el sandbox, con `curl`: portal de datos del BCE (`data-api.ecb.europa.eu`) → 200 con el euríbor mensual a 1, 3, 6 y 12 meses (nov 2026: 12 m = 3,3139 %; 3 m = 2,7875 %); Eurostat (HICP España) → 200 pero el conjunto consultado declaraba `updated` 2026-02-06 con datos hasta dic 2025; Alpha Vantage y Twelve Data responden (demo); INE (`servicios.ine.es`) → 503 en ese momento; Stooq → sin respuesta (bloqueado en el sandbox); Yahoo (`query1.finance.yahoo.com`) → **429 Too Many Requests** en la primera petición. Implementado `packages/market/src/euribor.ts` (`resolveEuribor`: detecta «euríbor» en el título o ≥ 2 veces, plazo por texto con 12 meses por defecto, 24 medias mensuales del BCE, rechaza datos de más de 4 meses, filas raras o < 6 observaciones, caché por día) y enlazado en `apps/workers/src/data-scenes.ts` ANTES de la bolsa. La escena muestra el chip en puntos porcentuales («▲ +0,88 pp», `changeLabel`) y el pie «Datos: Banco Central Europeo (tipos del EMMI) · media mensual». Con euríbor o cualquier serie real ya no se pinta la ilustración genérica de tendencia. Tests `euribor.test.ts` (4, con CSV simulado); prueba en vivo contra el BCE real y render de la escena (fotograma visto: 3,314 %, +0,88 pp, mín/máx fechados).
- observed: el euríbor sale ya de la fuente primaria, sin clave. Para PRECIOS DE ACCIONES no existe una fuente oficial gratuita (los datos de BME son de pago); lo más fiable es una API con licencia y clave (Twelve Data, ya soportado con `TWELVEDATA_API_KEY`) y Yahoo queda como respaldo no oficial con límite de peticiones observado.
- NOT_RUN: cobertura de la bolsa de Madrid en el plan gratuito de Twelve Data (necesita clave); cruce de dos fuentes para acciones; IPC del INE (503) — el IPC sigue saliendo de Eurostat (`@cms/indicators`), cuyo conjunto consultado estaba desfasado en esta prueba.

## V-243 · Twelve Data: el plan gratuito NO cubre la Bolsa de Madrid
- execution: sin clave, con las rutas públicas de referencia de Twelve Data y `show_plan=true` (devuelven el plan mínimo que da acceso): `/exchanges?code=XMAD` (Bolsa de Madrid, BME) y `/stocks?symbol=TEF|ITX|SAN&exchange=BME`; como contraste, `/exchanges?code=XNAS` y `/stocks?symbol=AAPL&exchange=NASDAQ`.
- observed: BME (XMAD) y Telefónica, Inditex y Santander → `access.plan = "Pro"` (de pago). Nasdaq y AAPL → `"Basic"` (gratis). `time_series` con la clave `demo` → 401 (solo sirve para familiarizarse). Para ETF con varias cotizaciones el plan varía según el mercado (QQQ listado Basic; GLD y SPY con listados Pro y Basic): no se ha comprobado cuál usa el catálogo.
- decision: para acciones de la Bolsa de Madrid, Twelve Data gratis no sirve; opciones reales = plan Pro de pago, o Yahoo (no oficial, 429 observado) con comprobación. El euríbor ya sale del BCE (V-242).
- NOT_RUN: que `time_series` devuelva velas de BME con una clave Pro (necesita clave de pago); qué plan exige cada ETF/divisa del catálogo.

## V-244 · ¿Hay una entidad española que dé precios de acciones abiertos como Twelve Data? (BME / CNMV)
- execution: `curl` desde el sandbox a las páginas públicas de BME Exchange (`bolsasymercados.es`, `bolsamadrid.es`: ficha de Telefónica e IBEX 35 → 200), a `cnmv.es` (403 desde el sandbox) y a `api.bolsasymercados.es` (404 sin ruta); lectura de la ficha: los precios los sirve el front-end con una API de SIX (`webapp.api.es.six-group.com`, GraphQL), sin documentación pública ni autorización de uso. Búsqueda web de las condiciones de BME Market Data.
- observed: la entidad que lo "transparenta" es BME Exchange / BME Market Data (grupo SIX), pero NO es abierta: tiene servicios de pago (tiempo real, fin de día, histórico, contrato de difusión con tarifas de licencia); según las condiciones de sus webs, la información es de uso interno y cualquier uso comercial o redistribución a terceros exige autorización expresa de BME Market Data (marketdata@grupobme.es). Datos abiertos del Estado (datos.gob.es): no consta una serie de cotizaciones de un organismo público. La CNMV es el regulador y publica información de emisores, no series de precios.
- decision: NO se raspa la API interna de SIX/BME (sin permiso y fuera de sus condiciones). Para acciones de Madrid quedan: licencia de BME Market Data o de un distribuidor autorizado, plan Pro de Twelve Data, o Yahoo (no oficial) con comprobación cruzada.
- NOT_RUN: precios y condiciones vigentes de 2026 (las que vi eran de 2025 o sin fecha); que un distribuidor español concreto ofrezca API minorista.

## V-245 · Contraste de las series de Yahoo con una segunda fuente (Twelve Data) + envío a Telegram
- execution: `packages/market/src/crosscheck.ts` (`crossCheckLast`, `relDiff`, `twelveSymbol`) enlazado en `resolveMarketChart` para series de Yahoo: con `TWELVEDATA_API_KEY` compara el último cierre en la MISMA fecha; difieren > 1,5 % → sin gráfico (se registra el motivo); la segunda fuente no responde, no cubre el valor, no tiene esa fecha o no hay clave → el gráfico se mantiene marcado `crossCheck: "unavailable"` y el worker añade la nota «sin contrastar con una segunda»; coinciden → `"ok"`. Tests `crosscheck.test.ts` (4) con `fetch` simulado; paquete market 26 pasan. Además se enviaron al Telegram del usuario los 3 vídeos de la ronda 2 (temas 2, 3 y 7) y la prueba del euríbor real del BCE (los 4 envíos devolvieron `ok`).
- observed: sin clave de Twelve Data (o con plan Basic para valores de Madrid, V-243) TODA serie de Yahoo sale «sin contrastar»: es lo honesto, no un fallo.
- NOT_RUN: contraste real con una clave de Twelve Data (ni gratuita ni Pro); que el chip/nota «sin contrastar» se vea en el panel de revisión.

## V-246 · Revisión de diseño y motion de la ronda 2 (temas 2, 3 y 7)
- execution: hojas de contacto (1 fotograma cada ~1,7 s) de los 3 vídeos enviados, perfil de movimiento (diferencia media entre fotogramas a 6 fps, por segundo) y repetición del montaje desde `script.txt` + `voice.mp3` (`replay`: mismas frases, sin tiempos por palabra y con el tema neutro, así que NO es idéntico al enviado) antes y después de los cambios.
- observed (defectos reales): (1) el texto de los cambios de la voz se truncaba con «…» («…préstamos ban…»); (2) en la comparación una palabra larga («respectivamente») se cortaba por los dos lados de la tarjeta; (3) etiquetas «Dato 1/Dato 2» y adverbios («Respectivamente») como rótulo de cifras; (4) entre 10 y 12 de cada 29-34 s del vídeo casi no se mueve nada (diferencia < 0,35): escenas de cifra o de iconos que se quedan 6-18 s.
- changes: el cambio de la voz se recorta por palabras enteras según el ancho (sin «…»); la etiqueta de la comparación se reduce hasta que su palabra más larga cabe; `cleanLabel` descarta adverbios en -mente y relleno, y `figureLabel` usa como rótulo las palabras literales previas a la cifra antes de caer en «Dato n»; `ambient()` hace flotar placas e iconos y latir 2,5 % las cifras en escenas > 3,5 s si nadie los movía. Tests nuevos (densify.test.ts: 7 en el fichero).
- measured: render del montaje repetido #3 (27,9 s de audio) 18,8 s → 17,3 s y #7 (33 s) 18,9 s → 18,0 s (una sola medición cada uno, dentro del ruido); +1 tween en el plan del #3. Se vio la entrada escalonada del resumen (tarjeta 1, tarjeta 2) fotograma a fotograma.
- NOT_RUN / límites: el movimiento ambiente es suave y el perfil de movimiento apenas cambia (las cifras laten, pero el resto del segundo sigue casi quieto): la causa de fondo es que el director con el modelo de 3 B devolvió 0 escenas (`6_llm_director` = 0 ms) y quedan 1-3 tipos de escena; no se ha resuelto. La fase LLM de arreglos domina el tiempo total (400-577 s de ~450-730 s; el render son ~22 s). Sin medir con varias repeticiones.

## V-247 · Plan de escenas determinista para escenas largas (`relayout` + `clauses`)
- execution: cuando una escena de composición simple (hero, stat, alert, crowd, rise, fall, duo, steps, change, place) dura más de 5 s, `densifyScenes` la corta en los inicios de frase o de CLÁUSULA (tras coma, punto y coma o dos puntos, ≥ 3 palabras; ≥ 2,2 s entre cortes) y cada tramo recibe la escena que sugiere SU frase (`inferScenes` sobre esa frase: cifra, icono…) o, si no sugiere nada, los iconos de la madre con otra composición; nunca dos tramos seguidos iguales. No toca escenas con datos reales (gráfico, resumen, comparación, cita, mapa…). Solo usa texto literal del guion y tiempos. Tests nuevos (densify.test.ts: 9 en el fichero).
- measured (montaje repetido desde `script.txt` + `voice.mp3`, perfil de movimiento a 6 fps): segundos casi quietos (diferencia < 0,35) en #3: 10 → 4; #7: 12 → 8; #2: 11 → 9. Escenas: #3 7 → 9, #7 8 → 10, #2 7 → 8; tweens del plan +17-26 % (36-47 KB → 44-59 KB). Render 19,3-24,2 s frente a 17,3-18,9 s sin el plan (una medición cada uno y con ruido de la máquina entre pasadas de ±2-3 s; no se ha separado el coste real).
- observed: fotogramas del #2 (35 s): cambio de escena cada 3-5 s con iconos variados; los iconos que sugiere `inferScenes` son flojos («Según …» → periódico) y a veces se repite la pareja cabeza/maletín.
- NOT_RUN: comparación con el director de un modelo mayor; con tiempos por palabra reales (el montaje repetido no los lleva); varias repeticiones del tiempo de render.

## V-248 · Perfil del modelo local según los tokens/s medidos (`packages/ai/src/profile.ts`)
- execution: `observeTokensPerSec` mide en cada respuesta (Ollama `eval_count/eval_duration`; OpenAI-compatible `predicted_per_second`; ignora respuestas < 40 tokens) y `probeTokensPerSec` hace una sonda de 48 tokens al arrancar la API. `currentProfile()` elige nivel: ≥ 25 t/s `fast` (comportamiento anterior), 10-25 `balanced`, < 10 `lean` (`LLM_PROFILE` lo fuerza). `reviseScript` y `directBrief` aplican rondas, topes de tokens de salida y segunda mirada del perfil; `lean` no usa el director del LLM (queda el plan determinista de V-247) ni la segunda mirada. Tests: `packages/ai/test/profile.test.ts` (5) y 2 nuevos en `apps/api/test/revise.test.ts`; vitest completo 1109 pasan / 3 omitidos, `tsc` y prettier limpios.
- observed (medición previa con qwen2.5:3b en 4 CPU, ~8 t/s): una ronda = 355 s, de ellos el director dentro de `withBrief` ≈ 230 s (3 llamadas) y la segunda mirada ≈ 12 s; los tokens de salida dominan el coste.
- NOT_RUN: nueva medición de extremo a extremo con `LLM_PROFILE=lean` (el ahorro esperado, ≈ 170-230 s por ronda, es una estimación a partir de esas llamadas, no una medición); calidad de los guiones/escenas sin director del LLM frente a con él; el nivel `balanced` en un modelo real.

## V-249 · Escena «code»: ventana de editor que se escribe sola (motor propio, fuente monoespaciada)
- execution: motor Rust con modo `mono` en el texto (JetBrains Mono Regular/Bold incrustadas, licencia SIL OFL 1.1 comprobada en los metadatos de la propia fuente; aviso añadido a `fonts/OFL.txt`); `packages/renderer/src/code.ts` (catálogo CERRADO de 6 ejemplos escritos a mano: TypeScript/Fastify, Angular, Rust, Python, SQL, Dockerfile; resaltado por reglas; `detectCode` por palabras fuertes del guion) y caso `code` en `native.ts`: ventana con barra y 3 puntos, números de línea, cada línea se revela con `clipR` 100→0 (máquina de escribir) a 14-48 caracteres/s según lo que dure la escena, cursor que sigue la escritura y parpadea al acabar, etiqueta «EJEMPLO ILUSTRATIVO · lenguaje». Solo noticias de tecnología con una palabra fuerte (angular, typescript, docker, sql…); las genéricas («datos», «modelo», «script»…) no bastan. La cámara le da un plano medio que se acerca.
- tests: `code.test.ts` (7): el resaltado no cambia el texto, líneas ≤ 34 columnas, elección por palabra fuerte, genéricas no activan, plan nativo con la escena y fuera de tecnología no; `cargo test` 32 pasan; vitest completo 1116 pasan / 3 omitidos; `tsc` limpio.
- observed (defectos reales corregidos al ver los fotogramas): (1) las animaciones `x`/`y` son DESPLAZAMIENTOS, no posiciones absolutas (la ventana y el cursor salían descolocados); (2) una línea larga del catálogo (55 columnas) reducía la letra hasta ser ilegible → tope de 34 columnas con test; (3) el cursor se quedaba en la línea 1 si `y` solo estaba en el `from`; (4) el rótulo se salía por la derecha (`label` no centra con `ox`; usa `fixedw` + `align`); (5) la ligadura `=>` de la fuente se ve como «⇒» (es la fuente, aceptado).
- measured: render del mismo guion (25,6 s de audio) con la escena de código 16,6 s / 16,1 s frente a 17,6 s / 17,3 s sin ella (2 pasadas cada uno, ruido de ±1-2 s): sin coste apreciable; +13 tweens en el plan.
- regla (excepción acotada): el código mostrado NO es texto de la fuente ni lo escribe la IA; sale del catálogo cerrado, nunca se ejecuta y se rotula siempre como ejemplo ilustrativo. La IA solo influye en QUÉ ejemplo (por palabras literales del guion).
- NOT_RUN: ejemplos con código que figure literalmente en la noticia (``` en la fuente); ejemplos en inglés/otros idiomas; revisión del contenido por un especialista de cada lenguaje (los ejemplos son mínimos y no se han ejecutado: Rust/Python/SQL/Docker no se compilaron); varias escenas de código en un mismo vídeo; ver la escena en el panel de revisión.

## V-250 · Código real de la noticia y de la documentación oficial (llms.txt) + diff, línea activa y salida
- execution: `packages/docs` (`@cms/docs`): para guiones de TECNOLOGÍA que nombran Vue, React, Vite, Node.js o Bun (Bun solo con mayúscula: «bun» es un bollo) lee su `llms.txt`, elige la página por palabras del guion (glosario español→inglés) y de ella un bloque de código con valla que CABE entero (3-12 líneas, ≤ 40 columnas); si nada encaja, una página de arranque. `code.ts`: `parseFences`, `fitBlock` (no reescribe: solo quita vacías de los bordes y expande tabuladores; rechaza control/invisibles), `sceneFromFence`, `codeFromArticle` (vallas de la propia noticia). Orden en el vídeo: documentación → código de la noticia → (solo tecnología) catálogo ilustrativo. Escena: franja verde/roja en líneas de un `diff`, franja suave de línea activa, salida de terminal (solo Python y Rust, deducible del código: `media: 12.0`, `suma = 6`), rótulo «Código de {fuente}» + dirección, o «Código de la noticia», o «EJEMPLO ILUSTRATIVO». La escena absorbe las siguientes (nunca el cierre) hasta tener tiempo para escribirse. Ajuste `CODE_DOCS` (por defecto true).
- execution (red real, desde el sandbox con el proxy): `llms.txt` de vuejs.org, react.dev, vite.dev, nodejs.org, bun.sh, svelte.dev, nextjs.org, docs.docker.com y docs.pydantic.dev responden 200 (texto); angular.dev/llms.txt devuelve HTML (la SPA), docs.astro.build, docs.python.org, doc.rust-lang.org, go.dev, MDN, tailwindcss.com, typescriptlang.org y fastapi.tiangolo.com devuelven 404. Solo 5 se usan hoy: son los que enlazan páginas `.md` individuales (svelte/next/docker/pydantic publican textos enormes o páginas HTML: no integrados).
- observed (5 consultas reales): React → `setForm({...})` de useState; Vite → `defineConfig` de su guía de configuración; Node.js → `test('top level test'…)`; Bun → `Bun.serve({…})`; Vue (con arranque) → `createApp({…})`. Defectos reales corregidos al ver el resultado: fragmentos de 2 líneas sin sentido (mínimo 3), un bloque `jsonc` con marcas internas de la web `[!code ++]` (lista de lenguajes + descarte de marcas), un `json` de VS Code irrelevante (el código debe compartir alguna palabra con el guion), Vue sin resultado por guion en español (glosario + respaldo de arranque). Visual: diff con franjas, línea activa, salida «› media: 12.0» y atribución `vite.dev/config.md` (fotogramas vistos); el bloque de Vite se cortaba por no contar las pausas entre líneas (corregido: la velocidad se calcula con la duración real y queda ~1 s de lectura).
- tests: `packages/docs/test` (8, con `fetch` simulado: herramienta nombrada, filtro de dominio/https/.md, redirección a otro dominio, caracteres invisibles, caché), `code.test.ts` (13), worker (1 nuevo: docs, otra categoría y `CODE_DOCS=false` no piden nada); vitest completo 1130 pasan / 3 omitidos.
- seguridad: la documentación es contenido NO fiable: solo texto de vallas, dominio exacto de la lista, https, ≤ 1,5 MB, tiempo límite, caché 7 días; nunca se ejecuta ni lo reescribe un modelo; los bloques se dibujan como texto.
- NOT_RUN / límites: LICENCIAS de esas documentaciones SIN VERIFICAR (no se pudo consultar GitHub desde el entorno; por eso van atribuidas y en bloques cortos de ≤ 12 líneas; `CODE_DOCS=false` lo apaga); relevancia pedagógica del bloque elegido (es el que más palabras comparte, no «el mejor ejemplo»; un especialista debería revisar la nota del panel); Angular, Rust, Go, Python, TypeScript y Svelte/Next/Docker no integrados como fuente de documentación; tiempo de render con bloques largos; ver la escena en el panel de revisión.

## V-251 · Animaciones de concepto de tecnología: esquema animado (`flow`) y terminal
- execution: `packages/renderer/src/techflow.ts` (catálogo CERRADO de 2 esquemas: «Cómo viaja una petición» cliente → servidor → base de datos, y «De tu código a producción» código → pruebas → despliegue) y escena `flow` en `native.ts`: título, placas con icono del catálogo y rótulo, tramos que se dibujan, y paquetes (ida en color principal, vuelta en verde, con rótulo «petición/consulta/datos/respuesta») que viajan en ciclos hasta el final de la escena; rótulo «ILUSTRACIÓN». Terminal: variante de la ventana de código (`term`: comandos con «$» en verde, sin números de línea; catálogo `npm`/`vite` y `git`) con la misma escritura progresiva. Elección: código literal (documentación o noticia) > ilustración; entre ejemplo de código y esquema, el de la mención más temprana en el guion; solo en tecnología. La escena absorbe tiempo (≥ 6,5 s el esquema) sin tocar el cierre.
- observed (fotogramas vistos): terminal con `$ npm create vite@latest / install / run dev` escribiéndose; esquema con 3 nodos y paquete «datos» en la vuelta. Defectos reales corregidos: el título y el tercer nodo se pisaban con el rótulo (el tamaño de las placas dependía del ancho y no del alto de la zona: ahora `min`), la salida del terminal se salía de la ventana (el ancho no contaba las líneas de salida), el paquete era diminuto, `@latest` salía coloreado como decorador.
- tests: `techflow.test.ts` (4) y suite completa 1134 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: la salida del terminal de `npm run dev` (`➜  Local:   http://localhost:5173/`) es la habitual de Vite, no se ejecutó aquí; el contenido pedagógico de los 2 esquemas es genérico (no refleja tu arquitectura); solo en español (rótulos); no se midió el tiempo de render con estas escenas; sin ver el resultado en el panel; el esquema vertical usa ~la mitad de la zona de escena (margen para ampliarlo).

## V-252 · Catálogo de esquemas ampliado (6), dos escenas de concepto por vídeo y métrica `iconShare`
- execution: `techflow.ts` pasa a 6 esquemas con 3 formas: cadena (petición cliente→servidor→base de datos, cola de mensajes, código→pruebas→despliegue), concentrador (microfrontends: los módulos suben por un «bus» hasta el shell; árbol de componentes: las props bajan del padre a los hijos) y barras «antes/después» (sin cifras: la segunda barra es más corta y verde). Los paquetes recorren trayectos de varios tramos (el «bus» incluido) con la duración repartida por longitud. Un vídeo de ≥ 22 s puede llevar DOS escenas de concepto (esquema + ejemplo de código) si hablan en frases distintas; en un empate de mención gana el esquema (microfrontends); el ejemplo de servidor TypeScript no se repite si ya hay esquema de petición. Métrica nueva `result.iconShare` (fracción del tiempo de escenas que es solo icono: hero, duo, crowd, orbit, travel, place, alert, rise, fall, quote, headline).
- measured (plan, guiones de ~26 s, solo plan sin render): fracción de solo-icono 0,91 sin escenas de concepto → 0,58 (petición), 0,57 (microfrontends), 0,53 (árbol), 0,55 (cola), 0,57 (optimizar), 0,38 (Angular: esquema + código), 0,57 (terminal). Es decir, la mitad del vídeo sigue siendo icono: el resto es cierre y relleno.
- observed (fotogramas vistos): árbol con paquete «props» bajando por el bus, cola con «mensaje» llegando al consumidor, barras Antes (roja, llena) y Después (verde, corta). Defecto real: «microfrontends» salía como ejemplo de código de Angular por empate (corregido); un guion de API sacaba el ejemplo de servidor Y el esquema de petición (redundante; corregido).
- tests: `techflow.test.ts` (8) y suite completa 1137 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: no se midió el tiempo de render de estos esquemas; la métrica cuenta tipos de escena, no calidad pedagógica; las escenas de icono restantes siguen siendo relleno (siguiente palanca: más tipos de esquema, p. ej. flujo de autenticación, caché, balanceo); rótulos solo en español; sin ver el resultado en el panel de revisión.

## V-253 · Esquemas por frase: sustituir escenas de solo icono + autenticación, caché y balanceador
- execution: 3 esquemas nuevos (`auth`: usuario → autenticación → recurso protegido con «credenciales/token»; `cache`: cliente → caché → base de datos con ida y vuelta; `balancer`: un balanceador reparte «peticiones» entre 3 servidores) → 9 esquemas en total. «cache» dejó de ser palabra de «antes/después» (lo activaba por error). Dos vías para usarlos: (1) `densifyScenes` acepta esquema o ejemplo de código como tramo de una escena larga (≥ 4,5 s); (2) una pasada posterior sustituye escenas de solo icono de ≥ 4 s cuando SU frase nombra algo del catálogo; sin repetir esquema, como mucho 4 escenas de este tipo por vídeo, sin tocar portada ni cierre, y sin añadir ilustraciones si el vídeo ya lleva código literal (documentación o noticia). Las etiquetas de los paquetes pasan a la izquierda en vertical (se pisaban con los rótulos de los nodos).
- measured (plan de un guion técnico de 52 s con API, login, caché y balanceador): `iconShare` 0,95 → 0,28; escenas `hero,flow,flow,duo,flow,hero,flow,hero,hero,cta` (4 esquemas distintos: petición, login, caché, balanceador; antes, sin la pasada: 2). Se vieron fotogramas del vídeo renderizado (audio de 51 s construido concatenando una voz de 25 s, que no coincide con el guion): petición, login con «credenciales»/«token», caché con «dato» y balanceador con «petición».
- tests: `techflow.test.ts` (12) y suite completa 1139 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: los tiempos reales por palabra de una voz sintetizada (aquí el montaje usa tiempos aproximados), así que el momento exacto en que entra cada esquema no se ha comprobado contra una voz real; el esquema de un solo tramo de ≥ 4 s puede quedar justo para ver un ciclo de paquetes (el de cadena necesita ~6,5 s; si no puede absorber escenas vecinas, queda más corto); tiempo de render sin medir; calidad pedagógica no evaluada; rótulos en español.

## V-254 · Catálogo de conceptos cotidianos (economía, política, ciencia, sociedad, deportes)
- execution: nuevo `dailyflow.ts` con 16 esquemas cerrados y escritos a mano (inflación [barras], interés compuesto, euríbor→cuota, oferta y demanda, impuestos, cadena de suministro, pensiones, cómo se aprueba una ley, voto→escaño, ciclo del agua [ciclo], fotosíntesis, efecto invernadero, vacuna, reciclaje [ciclo], renovables, traspaso deportivo). Cada definición lleva `cats` (categorías donde puede salir; los 9 de tecnología quedan solo en `technology`) y `detectFlow(texto, categoría)` filtra por ellas, de modo que un esquema de tecnología no sale en una noticia de economía ni uno de deportes en una de ciencia. Forma nueva `cycle` (nodos en elipse con puntos tenues y paquete que da vueltas) y `bars` configurable (longitud y tono por barra). Cadenas de ≥ 4 nodos reducen la placa para no solaparse. El esquema ya no exige categoría tecnología en la escena principal, en el tramo largo ni en la sustitución de iconos; el ejemplo de código sigue siendo solo de tecnología. Son explicaciones generales y cualitativas, sin cifras, rotuladas «ILUSTRACIÓN».
- observed (fotogramas de vídeos renderizados con voz de prueba que no es la del guion): inflación (barras «Hace un año» / «Hoy»), ciclo del agua (4 nodos; la primera versión cortaba «Evaporación», corregido con rótulo más ancho y menor), ley (4 nodos en cadena).
- tests: `techflow.test.ts` (+2: filtro por categoría con comprobación de que todos los iconos existen, y render del ciclo y de las barras con su rótulo); suite completa 1141 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: palabras clave escogidas a mano (p. ej. «vacuna», «impuestos», «pensiones» activan el esquema en cualquier guion de esas categorías aunque la frase hable de otra cosa); no se midió precisión/falsos positivos sobre noticias reales; no se vieron fotogramas de todos los 16 esquemas (solo 3); los paquetes del ciclo no llevan texto; rótulos solo en español; el contenido pedagógico (p. ej. cómo se financian las pensiones) es simplificado y no se ha revisado por un experto.

## V-255 · Auditoría de deportes: escudos, resultados, tablas y avance de liga (TheSportsDB)
- execution: `curl` y scripts contra la API real (clave gratuita `123`) y la propia aplicación: catálogo de 47 clubes (búsqueda de equipo + escudo uno a uno), descarga de escudos con el código de la app, `resolveDataScenes` de punta a punta con noticias de prueba («El Barcelona ganó 4-1 al Celta», «El Barcelona lidera la clasificación…»), render con `cms-render` y fotogramas, endpoints `eventslast`, `eventsround`, `eventsnextleague`, `eventspastleague`, `lookuptable`.
- observed: (1) los escudos se descargan con la propia app (`fetchBadge` → PNG 512×512 real; cierra el NOT_RUN de V-112/V-117) y salen en el marcador (Barcelona, Celta) y en la tabla. (2) 44 de 47 clubes con coincidencia y escudo; fallaban Brighton, PSG y Porto por el nombre de búsqueda (corregido: «Brighton and Hove Albion», «Paris Saint Germain», «Porto», y la comparación de nombres ignora guiones y «&»). (3) DEFECTO REAL: con la clave gratuita `eventslast` devuelve UN solo partido por club; el Barça–Celta de liga (5-dic) no salía porque el último del Barça era de Champions (8-dic) y el vídeo quedaba sin marcador sin avisar. Ahora, si no se encuentra, se busca el duelo en la jornada en curso y las dos anteriores de su liga (`eventsround`, 10 partidos por jornada con la clave gratuita) y sale 4-1 real. (4) Ráfagas: la clave gratuita responde 429 si se piden varias cosas seguidas (me pasó dos veces: la tabla desapareció); ahora hay hasta 2 reintentos con espera. (5) La competición salía en inglés («SPANISH LA LIGA»); ahora «La Liga», «Champions League»… (6) Un Real Madrid–Barça de baloncesto recibiría el marcador de fútbol: ahora, si el texto habla de baloncesto, NBA, Euroliga, tenis, F1, etc., no se pone marcador ni tabla de fútbol. (7) Tabla real: 5 filas con la clave gratuita (Barcelona 45, Real Madrid 37, Atlético 34, Betis 30, Sevilla 25 a 9-dic-2026), con escudos.
- tests: `packages/sports` 21 (nuevos: duelo en la jornada, ligas distintas sin jornada, reintento 429, nombre de competición, otros deportes); suite completa 1146 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: (a) NO existe escena de «jornada» (los 10 resultados de la fecha) ni de próximos partidos: la API los da con la clave gratuita, pero falta la escena. (b) Solo fútbol y 47 clubes de 5 ligas + Portugal/Países Bajos; los clubes fuera del catálogo (p. ej. Segunda, Liga MX, selecciones) no tienen escudo ni marcador; baloncesto, tenis o F1 no tienen datos. (c) La tabla con la clave gratuita muestra solo 5 filas (la zona de descenso no se ve). (d) Los partidos de Champions/Copa solo se encuentran si son el último del club. (e) Escudos: derechos de los clubes sin analizar (TheSportsDB los ofrece para uso informativo; no se ha verificado la licencia). (f) El contraste solo cubre marcador y «líder»; no puntos ni goleadores. (g) El marcador del vídeo cuenta de 0 a su valor (animación); no se vio el fotograma final del marcador renderizado en esta pasada.

## V-256 · Índice local de clubes y escudos precalentados (`npm run sports:warm`) + elección correcta del equipo
- execution: idea del usuario (catálogo local de escudos por región). `clubindex.ts`: índice `clubs.json` (id, liga, región es/en/it/de/fr/pt/nl/europa, URL del escudo y color) guardado junto a los escudos en `<DATA_ROOT>/badges`; `tools/sports-warm.mts` (`npm run sports:warm [-- es en …]`) lo genera y descarga los escudos una vez. `fetchMatch` y `completeTeamInfo` usan el índice y solo preguntan a la API si falta el club; el worker pasa `indexDir`. Los escudos NO se guardan en el repositorio (marcas de los clubes, repositorio público): se descargan en el equipo de quien lo usa. No se hizo un «sprite» único: el motor lee cada PNG del disco (1-2 ms) y un atlas exigiría tocar el renderizador sin ganar nada medible.
- measured (API real, Barça–Celta, 2 repeticiones): sin índice 7 llamadas HTTP y ≈ 1,2 s; con índice 5 llamadas y ≈ 0,88 s. `sports:warm` de los 47 clubes: 146 s (una sola vez, ≈ 2,2 s de pausa por club para no recibir 429), 47/47 escudos. Es decir, la ganancia de velocidad por vídeo es pequeña (≈ 0,3 s); la ventaja real es depender menos de la API gratuita (menos 429) y que funcione el escudo aunque la red falle.
- observed (DEFECTO REAL destapado al construir el índice): la búsqueda daba «Athletic Club» → «Athletic Club-MG» (club brasileño) y «Alavés» → «Alavés Gloriosas» (equipo femenino), con sus escudos, porque el nombre se comparaba por «contiene»; el fallo existía desde V-112 y habría puesto un escudo equivocado. Ahora se elige primero el nombre idéntico y solo después el que lo contiene, nunca equipos femeninos/B/sub-XX ni de otro deporte; el catálogo usa los nombres de la API («Athletic Bilbao», «Deportivo Alavés»). Regiones: Girona, Mallorca y Las Palmas figuran en la liga 4400 (Segunda) de la API y West Ham en la 4329 (Championship) según la API a 10-dic-2026, así que caen en «europa» y no forman jornada con clubes de La Liga/Premier.
- tests: `packages/sports` 24 (nuevos: índice sin búsqueda de equipos, índice dañado entrada a entrada, elección del equipo); suite completa 1149 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: el índice no se refresca solo (los fichajes de liga/ascensos cambian `idLeague`: repetir `sports:warm` con el índice borrado cada temporada); no se ha comprobado un vídeo completo del worker con el índice; los clubes fuera de las 47 entradas siguen sin escudo; la licencia de los escudos sigue sin verificar.

## V-257 · Escena de jornada de liga (resultados y próximos partidos con escudos)
- execution: `packages/sports/src/round.ts` (`resolveRound`, `toRound`, `hasRoundIntent`): con `eventsnextleague` se obtiene la jornada en curso y con `eventsround` la última jornada jugada (≥ 4 partidos terminados; si el texto habla de «próxima jornada», sus emparejamientos con fecha). Solo se activa si el texto dice «jornada/resultados/así queda…» Y nombra una liga (los clubes solos no bastan: pueden jugar copa); cede ante la clasificación («tras la jornada 15 el Barça lidera con 45 puntos» es una tabla) y ante otros deportes. Nueva escena `round` en el motor nativo (hasta 10 filas: nombre, escudo, marcador o fecha, escudo, nombre; los partidos de los clubes de la noticia, resaltados; «Datos: TheSportsDB»). El worker la elige tras el marcador de un partido y antes de la tabla, descarga los escudos con el caché y deja nota de revisión si falta alguno.
- observed (API real, 10-dic-2026): jornada 15 de La Liga con 10 resultados reales (Barcelona 4-1 Celta, Villarreal 3-1 Real Sociedad, Atlético 5-6 Betis, Sevilla 6-1 Málaga…) y 20 escudos descargados; fotograma del vídeo renderizado legible (10 filas con escudos, resaltados Barcelona y Villarreal). Defecto propio corregido en las pruebas: el «club mencionado» comparaba por «contiene» y la letra «a» marcaba como principal un partido cualquiera.
- tests: `sports.test.ts` (+2: intención y exclusiones, jornada con ≥ 4 partidos y club principal) y `chart.test.ts` (+1: escena round); suite completa 1152 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: solo las 5 grandes ligas; los nombres largos («Deportivo de A Coruña») se ven en dos líneas o encogidos; no se mira el calendario de copas ni de Champions; la fecha de los partidos por jugar es la de la API (zona horaria sin verificar); la escena no se vio en horizontal; no se ha renderizado la jornada «próxima» (solo la de resultados); no se ha probado en el worker completo.

## V-258 · Escena de ascensos y descensos de una liga («quién sube y quién baja»)
- execution: `packages/sports/src/moves.ts` (`resolveMoves`, `teamsOf`, `diffTeams`): los emparejamientos de las jornadas 1 y 2 de la temporada en curso y de la anterior (`eventsround`) nombran a los 20 equipos también con la clave gratuita; la diferencia da quién entra y quién sale (solo vale con ligas de 16-24 equipos y menos de 8 cambios). Se activa con palabras de ascenso/descenso («suben», «descenso», «quedó fuera», «equipos de la liga»…) y una liga nombrada; cede ante otros deportes. Escena nueva `moves` en el motor nativo (dos bandas, verde «suben» y roja «bajan», con escudo y nombre, y «Siguen N equipos»). Prioridad en el worker: ascensos/descensos → marcador → jornada → tabla.
- observed (API real, 10-dic-2026, La Liga 2026-27 frente a 2025-26): suben Racing de Santander, Deportivo de A Coruña y Málaga; bajan Girona, Real Oviedo y Mallorca; siguen 17; 6 escudos descargados y vídeo renderizado con ambas bandas legibles (coincide con lo visto antes: Girona y Mallorca estaban en la liga 4400 de Segunda). Enviado a Telegram con voz de prueba.
- tests: `sports.test.ts` (+1) y `chart.test.ts` (+1); suite completa 1154 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: «subieron» sin más (sin «Primera/liga») no basta y la liga debe nombrarse; no se distingue ascenso directo de play-off; con una liga que cambie más de 7 equipos o con jornadas 1-2 aplazadas no se muestra; solo las 5 grandes ligas; no se vio en horizontal; la leyenda «Primera» está fija (en otras ligas diría «primera» igualmente); no se comprobó que la voz diga lo mismo que la pantalla (voz de prueba).

## V-259 · Tabla de clasificación animada (entrada con rebote, escudos que saltan, puntos que cuentan, barras y pulso del club) y recuadros de ascensos/descensos
- execution: la escena `table` pasa de «filas que se deslizan» a una animación escalonada: cada fila entra desde la izquierda con rebote (`back.out`), el escudo salta de escala 0 a 1, los puntos suben contando de 0 a su valor real (nodo `counter`, antes texto fijo), una barra fina crece proporcional a los puntos frente al líder (datos de la API; nada inventado) y los clubes de la noticia «laten» dos veces tras entrar para dirigir la mirada. En la escena `moves` se separó la etiqueta («▲ SUBEN A PRIMERA») de los escudos (centro y tamaño del escudo ajustados).
- observed (vídeo renderizado con datos y escudos reales, fotogramas a 5,6 / 6,2 / 7 s): las filas aparecen una a una, los escudos se ven (Barcelona, Real Madrid, Atlético, Betis, Sevilla) y los puntos llegan a 45 / 37 / 34 / 30 / 24; las bandas de ascensos y descensos ya no pisan la etiqueta. Un primer render salió sin escudos porque el JSON de la prueba apuntaba a una carpeta de caché que yo había borrado (fallo de mi prueba, no del motor).
- tests: `chart.test.ts` actualizado (los puntos ya son contadores: 3 contadores y valor final 42); suite completa 1154 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: la tabla sigue limitada a 5-6 filas con la clave gratuita; la barra de puntos es fina y se lee poco en pantallas pequeñas; el pulso del club no se vio como vídeo en movimiento, solo en fotogramas; no se probó en horizontal; no se midió el tiempo de render frente a la versión anterior.

## V-260 · Grupo de equipos (escudos de todos los clubes citados) y baloncesto (ACB y NBA)
- execution: (1) `group.ts` (`resolveGroup`, `groupClubs`): si la noticia nombra TRES o más clubes del catálogo (máx. 8, por orden de aparición) y no hay marcador, jornada ni tabla, escena nueva `crests` con la rejilla de escudos y nombres (los nombres salen del catálogo, no de un modelo; la última fila incompleta va centrada). (2) Baloncesto: `BASKET_CLUBS` (18 de la ACB y 30 de la NBA con los nombres de TheSportsDB; «Real Madrid» de fútbol y de baloncesto son clubes distintos con escudos distintos), `isBasketball` (baloncesto/ACB/NBA/Euroliga…) elige el catálogo de baloncesto; `fetchMatch`, el índice local, la búsqueda del equipo (`pickTeam` por deporte), el marcador de «prórroga» (AOT) y la jornada de la ACB (`eventsround`) funcionan igual que en fútbol; la jornada exige ≥ 70 % de la jornada ya jugada. Competiciones en español («Liga ACB», «NBA», «Euroliga»). Los marcadores de tres cifras (116-78) usan cifras más pequeñas y separadas. La tabla de clasificación, los ascensos/descensos y los guardias de «otro deporte» (tenis, F1…) siguen siendo solo de fútbol.
- observed (API real, 10-dic-2026): ACB «Real Madrid Baloncesto 116-78 BC Andorra» (6-dic) con ambos escudos descargados y renderizado «116 – 78» legible; NBA «New Orleans Pelicans 119-120 Golden State Warriors» (8-dic) con escudos; jornada de la ACB con resultados reales (Lleida 78-92 Canarias, Girona 91-84 Barcelona…); grupo de 5 equipos de fútbol (Barcelona, Real Madrid, Atlético, Villarreal, Betis) con sus escudos en rejilla de 3+2 centrada. La clasificación de baloncesto NO existe en la clave gratuita (`lookuptable` devuelve HTML vacío para ACB y NBA) y la NBA no tiene jornadas: solo el último partido de cada club.
- tests: `sports.test.ts` (+4: detección de clubes por deporte con alias únicos, marcador de ACB con respaldo de jornada, jornada ACB, grupo de equipos) y `chart.test.ts` (+2: escena crests y cifras de tres dígitos); suite completa 1160 pasan / 3 omitidos; `tsc` limpio.
- NOT_RUN / límites: sin tabla de baloncesto; de la NBA solo se encuentra el último partido de cada club (y solo si es de los últimos 10 días); clubes de ACB fuera de la lista (Unicaja figura como «Baloncesto Málaga», Tenerife no aparece esta temporada) y Euroliga sin catálogo; los alias de ciudad de la NBA («boston», «chicago») solo valen si el texto ya habla de baloncesto; en el grupo, tres clubes mencionados de pasada bastan para activarlo (puede mostrar escudos de equipos secundarios); el escudo del grupo se pide a la API si falta en el índice (hasta 8 llamadas con reintentos); `sports:warm` ahora descarga también los 48 clubes de baloncesto pero no se volvió a ejecutar completo; no se vio el vídeo en movimiento.

## V-261 — Tablas completas: ESPN (fútbol/NBA) y Euroliga oficial

- **Ejecutado y observado (10-dic-2026, red real):** ESPN `site.api.espn.com/apis/v2/sports/soccer/<slug>/standings`: La Liga 20 filas (Barcelona 45, Madrid 37, Atlético 34, idéntico a TheSportsDB), Segunda 22 filas, Premier 20, Champions 36; NBA `basketball/nba/standings` Este/Oeste 15 filas; Euroliga `api-live.euroleague.net/v1/standings?seasonCode=E2026` 20 filas con escudos (dos hosts CDN permitidos).
- **Riesgo:** los endpoints de ESPN son **no oficiales/no documentados**; ToS y uso comercial sin verificar. Pueden cambiar sin aviso → hay respaldo a TheSportsDB. La licencia de escudos sigue SIN verificar (no se versionan; solo caché local).
- **Límites:** ACB no tiene fuente de clasificación (TheSportsDB devuelve vacío) → sin tabla. NBA sin jornadas.
- **Cambios:** `wantsTable` da prioridad a la tabla sobre el marcador; selección de filas (top 4 + mencionados + últimos 3 si hablan de descenso); cabeceras variables (PJ/D/V); título largo con fuente menor; «NBA · Este/Oeste».
- Render revisado visualmente (Segunda, NBA Oeste, Euroliga). Suite: 119 ficheros, 1164 pasados | 3 omitidos; tsc limpio.
- **NOT_RUN:** vídeo con voz TTS real; tenis/F1 (fuentes localizadas, sin integrar).

## V-262 — Clasificaciones de Fórmula 1 y rankings de tenis (ATP/WTA)

- **Ejecutado y observado (10-dic-2026, red real):** Jolpica-F1 `api.jolpi.ca/ergast/f1/current/driverStandings.json` (25 pilotos; A. Antonelli 442, Verstappen 341; tras 23 carreras) y `constructorStandings.json` (11 equipos; Mercedes 736, Ferrari 545); ESPN `site/v2/sports/tennis/atp|wta/rankings` (150 jugadores; ATP: Zverev 10350, Sinner 7950, Alcaraz 7600; WTA: Rybakina 8099, Andreeva 7806). Banderas desde `a.espncdn.com` (no son marcas de club).
- **Riesgo:** los rankings de tenis dependen de ESPN (no oficial, ToS sin verificar); Jolpica es un servicio comunitario con límite de uso (caché de 3 h). Sin datos válidos no se muestra nada.
- **Comportamiento:** `detectMotor` exige deporte (F1/tenis) **y** intención de clasificación; se muestran los 4 primeros + los nombrados en el texto (máx. 8). F1: columnas VIC/EQUIPO/PTS (constructores: PAÍS); tenis: ANT/MOV/PTS (▲/▼). Con dos nombres de pila se abrevia («A. Antonelli»). La escena `table` ensancha la columna central si hay texto o ≥1000 puntos.
- Renderizadas y revisadas visualmente tablas de F1 pilotos y ATP (sin voz real, solo fotogramas). Mundial de constructores y WTA: datos reales resueltos, **no se revisó el render de esas dos**.
- **NOT_RUN:** resultados de carreras/partidos de tenis, calendario, vídeo con TTS real.

## V-263 — Escena de recinto: trazado real de circuitos de F1 y esquemas de pista/campo

- **Ejecutado y observado (10-dic-2026):** `raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson` accesible desde el sandbox (116 KB, 40 circuitos `LineString`, p. ej. Mónaco 160 puntos); se proyecta a un cuadro 0..1000 (longitud corregida por cos(lat)) y se dibuja como asfalto tenue + línea de carrera que aparece en 14 tramos + marca de salida. Renderizados y revisados: Mónaco, pista de baloncesto (FIBA 28×15), pista de tenis (dobles 23,77×10,97) y campo de fútbol (105×68), todos con las medidas reglamentarias en código (`packages/renderer/src/court.ts`).
- **Licencia NO verificada:** el GeoJSON deriva de OpenStreetMap (ODbL) y el repositorio no está bajo nuestro control; por eso **no se versiona**: se descarga a `<DATA_ROOT>/venues` (caché de 30 días). Mismo criterio que los escudos.
- **Reglas:** el circuito solo se muestra si la noticia es de F1 y nombra el circuito/GP; el título es el fragmento literal del texto; las pistas solo si la noticia habla del recinto o la táctica y el deporte es inequívoco. Ningún modelo escribe el SVG.
- **Límites:** solo 40 circuitos (los históricos y los actuales del GeoJSON; Madring incluido); sin pistas de otros deportes; la animación del trazado es por tramos, no una vuelta con coche.
- **NOT_RUN:** vídeo con voz TTS real; trazado sobre mapa real; clips de vídeo (ver decisión: no se incluyen clips de retransmisiones).

## V-264 — Resumen de la jornada con cronología real (fútbol ESPN, NBA, Euroliga)

- **Ejecutado y observado (10-dic-2026, red real):** ESPN `site/v2/sports/soccer/<liga>/scoreboard?dates=AAAAMMDD` trae por partido terminado el marcador y `details` con goles (minuto y autor), penaltis, goles en propia, rojas y amarillas; **no trae eventos del VAR, ni cuotas (`odds` vacío), ni número de jornada**. NBA `basketball/nba/scoreboard?dates=`: marcador y máximos anotadores (`leaders`). Euroliga `api-live.euroleague.net/v1/results?seasonCode=E2026`: un XML con los 150 partidos de la temporada (resultado, jornada); sin cronología.
- **Jornada = bloque de días seguidos con ≥ 4 partidos** (un entre semana suelto no se mezcla; verificado con La Liga: 10 partidos del 4 al 7 dic y un Rayo–Athletic del 9 aparte). Mejor un dato menos que mezclar jornadas; sin número de jornada el título es «RESULTADOS · LIGA» con el rango de fechas.
- **Fallo encontrado por un test:** el minuto de descuento viene como `45'+1'` (apóstrofo final); mi primera expresión lo descartaba en silencio y se perdían goles.
- **Escenas:** vista general `round` (hasta 10 partidos, escudos) + `recap` (3 partidos destacados: los que nombra la noticia, luego los de más goles; goles con minuto/autor a cada lado, rojas en rojo, «+N más»; NBA: máximo anotador). Euroliga solo vista general. Todo se calcula en nuestro código; un modelo no escribe nada.
- **Honestidad:** los comentarios de VAR, polémicas y probabilidades **no vienen de la fuente**: solo salen si los dice el texto del guion. No hay cuotas gratuitas; la estimación propia de probabilidades NO se ha implementado. ACB sin fuente. La fuente de fútbol/NBA es ESPN no oficial (riesgo de ToS y de cambios).
- **NOT_RUN:** resaltar el partido de cada frase durante la voz; vídeo con TTS real.

## V-265 — Estimación propia de probabilidades de los próximos partidos

- **Qué es y qué NO es:** una estimación calculada por nuestro código, rotulada en pantalla como «Estimación propia · no son cuotas». No es un dato de ninguna fuente ni una predicción fiable: no usa lesiones, alineaciones, forma reciente ni cuotas (ESPN no trae `odds`; comprobado). Solo fútbol (ligas ESPN) y NBA; ACB y Euroliga sin estimación (sin puntos a favor/en contra en su clasificación).
- **Método (público y simple):** fútbol = Poisson independiente con fuerza de ataque/defensa (goles a favor/en contra por partido relativos a la media de la liga, encogidos hacia 1 con peso PJ/(PJ+10)) y ventaja de campo ×1,15 local / ×0,87 visitante (constantes habituales, **no ajustadas por liga ni validadas aquí**); NBA = (diferencia media de puntos local − visitante + 2,5) / 12 → Φ, acotada a 4–96 %. Los porcentajes son enteros que suman 100 (mayor resto).
- **Datos reales usados (10-dic-2026):** `.../standings` de ESPN (`pointsFor`, `pointsAgainst`, `gamesPlayed`; NBA `avgPointsFor/Against`) y `.../scoreboard?dates=` de los próximos 7 días (`STATUS_SCHEDULED`). Ejemplos observados: Real Madrid–Osasuna 74/16/10 (2,5–0,8 goles esperados), Málaga–Barcelona 8/12/80 (local/empate/visitante).
- **NOT_RUN:** backtest contra resultados pasados (no se sabe cuán calibrado está); ventaja de campo por liga; vídeo con TTS real.

## V-266 — Noticia deportiva comentada desde los datos (previa y resumen)

- **Qué hace:** `POST /v1/admin/sports/brief` `{kind: "previa"|"resumen", league, create?}` genera título + guion con PLANTILLAS (`packages/sports/src/narrate.ts`), sin modelo: cada cifra sale de la estimación propia (previa) o de la fuente (resumen: totales de goles, mayor diferencia, partido con más goles, rojas, máximo goleador, máximo anotador en NBA). Sin `create` solo devuelve la propuesta para revisarla; con `create` entra como guion literal (mismo camino que un guion escrito a mano) y el pipeline monta las escenas de datos del mismo tema.
- **Ejecutado y observado (10-dic-2026, datos reales):** previa de La Liga (167 palabras), previa NBA (133), resumen La Liga (92: «10 partidos y 44 goles… Raphinha, con 2 goles»), NBA (67), Euroliga (60). El guion de cada vídeo vuelve a disparar sus escenas (`preview`; `round` + `recap`) y se renderizaron: la tarjeta se mantiene mientras la voz comenta cada partido hasta el cierre (antes duraba una sola frase).
- **Fallos hallados:** (1) con muchos porcentajes en el guion, el director de escenas los convertía en escenas de cifras (`compare`) que tapaban la previa → se desactivan las cifras sueltas cuando hay escena `preview`; (2) test propio con aritmética mal (12 vs 13 goles) y el aviso «sin lesiones» chocaba con un test que prohibía la palabra: corregidos.
- **Límites honestos:** el guion es esquemático (plantillas), no tiene voz de autor ni opinión; no habla de VAR, polémicas, lesiones ni cuotas porque las fuentes no los traen; en la previa avisa expresamente de lo que el modelo NO sabe. Sin botón en el panel (solo API). Tomas de TTS real: NOT_RUN.

## V-267 — Clips de vídeo ilustrativos en lugar del icono («hero»)

- **Qué hace:** `packages/media-search/src/clips.ts` busca un clip de stock con consultas de un **catálogo cerrado por categoría** (nunca del texto de la noticia), lo descarga (https, host fijo del proveedor, sin redirecciones, ≤25 MB, comprobación `ftyp`) y lo convierte con ffmpeg a un GIF cuadrado de ≤5 s, 12 fps, 360 px, en bucle. El renderizador (sin cambios en Rust) lo dibuja con el nodo `gif` dentro de un marco redondeado en la escena `hero` más larga (≥3,5 s; ni la primera ni la última). Pie: «Vídeo ilustrativo: Pixabay|NASA»; el registro de licencia se guarda en `article_visuals`. Activación: `CLIPS_ENABLED=true` (+ `PIXABAY_ENABLED` y `PIXABAY_API_KEY` para Pixabay; NASA no necesita clave y solo se usa en ciencia/espacio/tecnología). Si algo falla, el vídeo sale con el icono de siempre. No se usa en tutoriales ni con el motor HyperFrames.
- **Ejecutado y observado (10-dic-2026):** búsqueda real en `images-api.nasa.gov` (categoría espacio → «Our Planet, Our Home», NASA) → descarga MP4 → GIF; render de un vídeo con el clip girando en la escena (fotogramas inspeccionados, pie correcto) y enviado a Telegram con voz de prueba. Tests con `fetch` simulado y un MP4 sintético de ffmpeg (`clips.test.ts`: consultas cerradas, descarga+conversión, rechazo de host ajeno / no-MP4 / tamaño / http, recorte cuadrado).
- **Fallo hallado:** `vis` del nodo `gif` es tiempo absoluto del vídeo, no de la escena; con tiempo relativo el clip no aparecía (se vio el icono) → ventana `[t0, t0+d+0,5]`.
- **Límites honestos:** es material **genérico de stock, no la jugada ni la noticia real**; no se muestran jugadas reales (derechos). Calidad de GIF (paleta de 256 colores, 360 px) inferior a un vídeo real. **Pixabay Vídeos NO probado en vivo** (no hay clave en este entorno; solo con respuesta simulada con la forma documentada). La licencia de NASA Media es en general de uso libre pero con excepciones (personas, logos): no verificado clip a clip. Un clip puede mostrar personas identificables en stock de Pixabay: no se filtra. Sin aviso en el panel (solo variables de entorno). Tomas con TTS real: NOT_RUN.

## V-268 — Entrada de vídeo real, biblioteca de clips autorizados y subida desde Telegram

- **Qué hace:** (1) el nodo `gif` del render acepta `.mp4/.webm/.mov`: ffmpeg lo decodifica a RGBA (≤ 8 s, 15 fps, ≤ 720 px, sin audio, tope 120 fotogramas / 192 MiB) y se reproduce en bucle; el clip de stock pasa de GIF a MP4 cuadrado de 540 px (`clipToMp4`). (2) `packages/media-search/src/cliplib.ts` + `POST/GET/DELETE /v1/admin/clips`: biblioteca en `<DATA_ROOT>/clip-library` con **origen y licencia obligatorios** (`propio, autorizado, cc0, cc-by, dominio-publico`), tipo comprobado por los bytes (MP4/MOV o WebM), ≤ 40 MB, ≤ 300 clips, normalizado con ffmpeg (que además rechaza archivos ilegibles). El worker prefiere la biblioteca sobre el stock; el pie dice «Vídeo: <origen>». (3) n8n (nube y local): un vídeo enviado al bot con leyenda `origen | licencia | categoría` → `getFile` → descarga → `POST /v1/admin/clips?via=telegram` (con credencial) → confirmación en el hilo; solo atiende al chat del propietario; límite de descarga de bots de Telegram: 20 MB (si pasa, avisa y remite al panel).
- **Ejecutado y observado (10-dic-2026):** `cargo build/test --release` (32 pruebas OK); clip real de NASA (`images-api.nasa.gov`) descargado → MP4 → render con el clip **en movimiento** (dos fotogramas distintos del mismo clip inspeccionados) y enviado a Telegram; tests de la biblioteca (rechazos por origen/licencia/tipo, preferencia por categoría, ficha), de la API (401 sin clave, 400/415/201, listado y borrado, id con `../`) y del workflow (ruta 15, leyenda, tamaño, propietario, cableado, credencial; nube y local).
- **NOT_RUN:** subida real desde Telegram con n8n en marcha (solo código de los nodos y estructura probados, sin n8n ni red de Telegram con un vídeo real); Pixabay Vídeos en vivo (sin clave en la sesión); audio de los clips (se descarta); botón/panel para subir clips (solo API y bot); cobertura de contenedores/códecs raros (solo MP4 H.264 sintético y de NASA).
- **Límites honestos:** el sistema NO descarga clips de redes sociales ni de cuentas ajenas: solo usa lo que se sube con licencia declarada. La declaración de licencia es **responsabilidad de quien sube**; no se verifica. Un clip cc-by exige atribución y aquí va como «Vídeo: origen».

## V-269 — Prueba con Pixabay real, voces Álvaro/Elvira intercaladas y límite de 20 MB

- **Qué hace:** (1) `synthesizeParallel` acepta `voices`: cada parte (2-6, ≈ 30 palabras, frases completas) se sintetiza con una voz distinta, alternando; en el flujo es la voz `duo` («Álvaro y Elvira») del panel de revisión, del contrato `ReviewDecision` y del worker. (2) Sin tope de tamaño en el pipeline: el vídeo sale como lo deja el motor nativo (CRF 20).
- **Ejecutado y observado (10-dic-2026):** API real de Pixabay con la clave del entorno: fotos (20 resultados) y clips (20; el elegido se convirtió a MP4 540×540, 6 s, 258 KB). Render nativo real 1080×1920, 24 fps, de un guion de 99 palabras: 10 escenas, `lintVideo` sin avisos, 3 fotos reales con velo y crédito, 41,2 s, **16,78 MB** (3,18 Mb/s). Extrapolado: se llega a 20 MB hacia los ≈ 49 s. `tsc` y suite completa en verde (1033 pruebas), con una nueva para la alternancia.
- **Hallazgo:** `pixabay.com/get/…` devolvió 429 de Cloudflare a `fetch` de Node en una URL (con `curl` la misma daba 200) y luego 200 en las demás; intermitente, no reproducible a voluntad. Con 3 fotos la prueba pasó al reintentar.
- **NOT_RUN:** **voz real**: `speech.platform.bing.com` responde 403 del proxy de salida al WebSocket (política del entorno), así que la voz del vídeo es SIMULADA (cues a 2,75 palabras/s, audio mudo) y no se ha oído la alternancia ni medido el peso del audio real (≈ 0,1 MB/min sobre el vídeo); clip de Pixabay dentro del render de esta prueba (solo descargado y convertido); Windows; subida real a Telegram.

- **V-269 (adenda, 10-dic-2026):** los clips de Pixabay usan SIEMPRE `videos.tiny` (sin respaldo a `small`; los resultados sin `tiny` se descartan). Real: `tiny` de un clip de 17 s pesa 4,7 MB frente a 9,9 MB (`small`) y 34,9 MB (`large`). Test nuevo en `clips.test.ts`.

## V-270 — Varios clips por vídeo: más tiempo cubierto con menos iconos

- **Qué hace:** `assignClips` (`native.ts`) reparte hasta 3 clips entre las escenas de solo icono (`hero`, `duo`, `crowd`, `orbit`) de ≥ 3 s, sin tocar la primera ni la última ni las de datos: elige primero las más largas hasta cubrir el **60 % de la duración** (máx. 6 escenas) y alterna los clips en orden temporal (dos escenas seguidas nunca repiten clip si hay más de uno). El worker pide hasta 3 clips (biblioteca primero, luego stock; sin repetidos) y guarda la licencia de cada uno; el pie lista los créditos distintos. `BuildProjectInput.clips` (el antiguo `clip` sigue valiendo).
- **Ejecutado y observado (10-dic-2026):** render real con 2 clips reales de Pixabay (clave del entorno) en un guion de 26,6 s: 4 de 6 escenas con vídeo (≈ 60 %), alternando, con 2 escenas de icono solo en apertura/transición/cierre; fotogramas inspeccionados. Tests de `assignClips` (cobertura, exclusiones, alternancia, tope).
- **Límites honestos:** en la demo los clips no tenían relación con el texto (stock genérico por categoría, no por tema); la relevancia depende de las consultas cerradas por categoría. Cada clip dura ≤ 6 s y se repite en bucle si la escena es más larga. Un 60 % de vídeo de stock puede resultar repetitivo: la cifra es una decisión de partida, **sin medir retención**. NOT_RUN: subida desde Telegram con n8n en marcha, voz real.

## V-271 — Zona de vídeo marcada por la persona usuaria (capa superior, 852×779)

- **Qué hace:** sobre una captura del móvil con la zona marcada en morado se midió el rectángulo sobre el vídeo de 1080×1920: **x 105–957, y 363–1142 (852×779)**. Esa zona sobresale por arriba del escenario de las escenas (que empieza en y = 470 y recorta), así que los clips se dibujan en una **capa superior** (`clipLayer` en `native.ts`, tras el escenario) con `CLIP_RECT` proporcional al tamaño del vídeo; el clip aparece con fundido y escala y sale con fundido al acabar la escena. Los clips se normalizan a **720×658** (misma proporción, `clipToMp4`). Solo vídeo vertical (en horizontal no se usan clips).
- **Ejecutado y observado (10-dic-2026):** render real con 2 clips reales de Pixabay; fotograma medido: el clip ocupa x 106–956, y 364–1142 sobre 1080×1920. Tests de `assignClips` y de biblioteca/API (siguen en verde).
- **Límites honestos:** la medida sale de una captura a ojo (±5 px); la capa superior no recibe el movimiento de cámara ni las transiciones especiales de la escena (solo el fundido propio), así que el clip no hace zoom con la cámara. Los clips de la demo no tenían relación con el texto. NOT_RUN: formato horizontal con clips, subida desde Telegram con n8n, voz real.

## V-272 — Revisor: cohesión del guion y coherencia con lo que se ve

- **Qué hace:** (1) el revisor del modelo (`CHECK_SYSTEM`, `apps/api/src/revise.ts`) pregunta ahora por la **cohesión global** (una sola historia: gancho → desarrollo → cierre, sin saltos ni frases sueltas, el cierre retoma el hilo) y por la **coherencia con lo que se verá** (cifras ↔ gráfico, lugares ↔ mapa, equipos ↔ marcador; sin remitir a imágenes que no habrá) y rechaza lo que rompa el hilo; el director de escenas recibe la misma instrucción (leer el guion entero y que cada escena ilustre SU frase). (2) `lintCoherence` (`video-lint.ts`, parte de `lintVideo`, avisos no bloqueantes, sin modelo) cruza el guion con la línea de tiempo real: frases sin relación léxica con el resto, un cierre que no retoma nada, «como ves en el gráfico» sin imagen/dato en el vídeo, un **clip genérico sobre una frase con cifra o nombre propio** y una escena de cifras sin número en lo que se dice. Para ello el resultado del render guarda el texto de cada subtítulo y si la escena lleva clip.
- **Ejecutado y observado (10-dic-2026):** tests de `lintCoherence` (guion con hilo sin avisos; guion deshilvanado, cierre, remisión a gráfico inexistente, clip sobre cifra, escena de cifras sin número); `tsc` y suite del renderer/revisor en verde. La primera versión de la heurística daba **falsos avisos** en dos guiones coherentes con sinónimos («fábrica» / «sector» / «industria»): se endureció (solo avisa con ≥ 3 frases aisladas y ≥ 60 % de las intermedias).
- **Límites honestos:** la comprobación de hilo es léxica (raíces de 5 letras): no entiende sinónimos ni pronombres, así que **no detecta incoherencias sutiles ni garantiza cohesión**; solo señala los casos obvios. La parte de significado depende del modelo local (Ollama), que **no se ha ejecutado aquí** con el prompt nuevo (NOT_RUN): solo se probó el código y los textos. No hay medición de si los avisos mejoran los vídeos.

## V-273 — Producto final: previa/resumen deportivo y clips dentro del panel

- **Qué cambia:** las piezas que solo existían como API ahora se manejan desde el flujo del panel. En «Nueva publicación» hay una fuente **Deportes** (previa con probabilidades o resumen de la jornada, liga a elegir): «Proponer guion» llama a `/v1/admin/sports/brief`, el guion sale editable con su título, y «Crear vídeo con este guion» lo manda por el camino de guion literal (las escenas de datos salen del propio guion; mismos fondos y contexto que el resto). Nueva sección **Clips de vídeo** (Contenido): subir MP4/MOV/WebM con origen y licencia obligatorios, categoría, listado y borrado. El mismo almacén lo usa el bot de Telegram.
- **Ejecutado y observado (10-dic-2026):** servidor real (base de pruebas) + Chromium: la sección aparece en el menú; subir sin datos avisa; subida de un MP4 → fila en la tabla (origen, licencia `propio`, categoría `sports`, vía `panel`) → borrado; «Deportes → La Liga → Proponer guion» devolvió la previa real de ESPN (167 palabras) editable; captura revisada. Sin errores de JavaScript en la página.
- **NOT_RUN:** crear el vídeo completo desde el botón (render + voz real), vista previa del clip subido en el panel, formato horizontal; el flujo completo con n8n/Telegram en marcha.

## V-274 — Tabla de 200 conceptos (borrador de la persona propietaria): BGE-M3, detector y clips anclados a la frase

- **Qué cambia:** `packages/media-search/data/concepts-es.csv` guarda la tabla **tal cual** (200 conceptos, 20 categorías; es de la persona propietaria y está sin finalizar). `concepts-es.refined.csv` es el borrador derivado: añade `en` (consulta para stock, **escrita a mano, sin revisar**), `visual` (0 en Filosofía, Lenguaje, matemática abstracta y conceptos de tiempo; 169 de 200 son visuales), `ambiguo` (lista corta, a mano) y el vecino más cercano según **BGE-M3 real** (ONNX, `sentence_embedding` de «Concepto: definición»). `concepts.ts` detecta conceptos por frase (nombre/sinónimo, sin acentos ni plurales; el término largo absorbe al corto). El worker pide por concepto (inglés) hasta 3 clips de categorías distintas repartidos por el guion; el render ancla cada clip al instante en que la voz dice el concepto y lo superpone **solo ese tramo** (≤ 4,5 s) sobre escenas sin cifras; si ninguna escena habla de él, no se fuerza.
- **Ejecutado y observado (10-dic-2026):** BGE-M3 ONNX descargado de Hugging Face (2,2 GB, fuera del repo) y ejecutado con onnxruntime: pares más cercanos coherentes (Velocidad–Aceleración 0,90; Minuto–Hora 0,86; Sólido–Líquido 0,85; Manzana–Naranja 0,83; Energía solar–eólica 0,82) y cruces entre categorías reveladores (Internet–Red eléctrica 0,74; Aprendizaje(Educación)–Conocimiento(Filosofía) 0,79). Vídeo real: voz **dúo Álvaro/Elvira (Edge TTS real, 128 tiempos de palabra)**, 50,6 s, guion que toca 13 de las 20 categorías, 3 clips reales de Pixabay (energía solar, corazón, mensaje) enviado a Telegram (200). Fotogramas: el clip del corazón aparece justo cuando la voz dice «corazón» y es pertinente (animación del corazón). Tests nuevos del catálogo y del reparto (11 pasan; el de plurales encontró un fallo real —«ríos»— y se corrigió).
- **Lo que el revisor ve y es cierto:** `lintVideo` avisa de (1) una escena «flow» (esquema de energía renovable) que dura **14 s sobre tres frases** distintas (energía → tren → universidad) y (2) «8 frases sueltas»: el guion de demo es un recorrido por categorías y no tiene hilo narrativo. Ambos avisos son **correctos**; la escena de 14 s es un defecto del planificador (los esquemas no se parten por frases) que **no se ha arreglado**: intentar permitir el corte de «flow» no cambió nada y se revirtió. El clip de «energía solar» devuelto por Pixabay es oscuro y poco útil: la consulta en inglés no garantiza buen material.
- **NOT_RUN / límites:** la **retención real no se puede medir** sin audiencia; solo hay proxies (cadencia de escenas, gancho, tramos estáticos). BGE-M3 no se usa todavía en producción para detectar conceptos (solo en el análisis de la tabla; el detector es léxico). No se ha ejecutado el LLM revisor local. Las traducciones `en` y las marcas `visual`/`ambiguo` son un borrador a revisar por la persona propietaria. **Licencia:** la tabla es suya; no se mezcla con datos de terceros (BabelNet/RAE/CORPES no están en el repo).

## V-275 — Defectos de V-274 resueltos: esquema estirado, guion sin hilo (y dúo que no era dúo)

- **Esquema de 14 s:** la causa no estaba en el reparto por frases sino en que un esquema más corto que su tiempo de lectura (6,5 s) **absorbía
  entera** la escena siguiente (10 s). Ahora solo toma lo que le falta y recorta la siguiente si le quedan ≥ 2,5 s. Medido: 14,1 s → 6,5 s.
- **Coherencia escena ↔ frase** (encontrado al revisar fotograma a fotograma): «la tormenta hace crecer el río» sacaba una flecha de bolsa
  (cualquier «crecer/cae» era gráfica de subida/bajada) → ahora solo con cifra o vocabulario de dinero (`inferScenes`); los tramos de vehículos
  o animales («travel») se rechazaban al partir escenas y salía la casa de la escena madre → aceptados; «miedo → calma» sin icono → caritas
  triste/sonriente (Phosphor, ya en el catálogo). Los clips por concepto ya no tapan esquemas y prueban cada mención del concepto.
- **Guion con hilo:** «Si la tormenta apaga tu ciudad» (planteado como hipótesis, «Imagina…», no como noticia), 11 frases, exactamente
  **12 categorías** de la tabla según el detector, `lintVideo` sin avisos (antes: «8 frases sueltas» y «escena de 14 s»).
- **El dúo no era dúo:** la medición del tono por frase del vídeo **descargado de Telegram** dio 109-130 Hz en todas (solo Álvaro): mi script de
  demo no pasaba `ffmpeg/ffprobe` y `synthesizeParallel` se degrada a una sola petición **sin avisar**. El worker real sí los pasa; aun así
  ahora registra `duoFallback` si el dúo acaba en una parte (test e2e). Con el arreglo: 4 partes, Álvaro ≈ 126 Hz / Elvira ≈ 200 Hz alternando.
- **Ejecutado y observado (10-dic-2026):** render real 48 s con Edge TTS (Álvaro + Elvira) y 4 clips de Pixabay (rayo para «red eléctrica»,
  teléfono, ayuntamiento, perro) anclados a su frase; enviado a Telegram, **recuperado con getFile e idéntico byte a byte**; revisión de un
  fotograma por segundo: subtítulos sincronizados en cada cambio de frase y de voz; `blackdetect` sin negros; solo silencio al final (tarjeta).
- **NOT_RUN / límites:** retención real (sin audiencia); el reparto del dúo es por bloques de ~30 palabras, no frase a frase; la frase de apertura
  muestra ciudad + casa y no la tormenta (la portada ya dice «tormenta»); el detector de conceptos es léxico (sentido figurado: «la única
  ventana a la ciudad» habría pedido un clip de ventana; lo evité reescribiendo la frase, no está resuelto en el detector).

## V-276 — Retención real: métricas de audiencia de las redes cruzadas con las escenas del vídeo

- **Qué NO se hizo y por qué:** crear cuentas en redes sociales. Exige verificación humana (teléfono, captcha) y aceptar condiciones; además
  una cuenta nueva sin seguidores no da audiencia real, y fabricar vistas/espectadores sería falsear el dato que se quiere medir. Las cuentas
  las crea y conecta la persona propietaria; el sistema automatiza la medición y el análisis.
- **Qué hace:** `getMetrics` en los publicadores de YouTube, Facebook, Instagram y TikTok; migración 0009 (`media_assets.timeline`,
  `publication_metrics`); el worker guarda la línea de tiempo al renderizar y mide cada `METRICS_INTERVAL_MIN` (candado de Postgres, 6 h entre
  mediciones, 30 días); `analyzeRetention`/`aggregateRetention`; `GET /v1/admin/retention`; sección «Retención real» del panel; permisos de
  estadísticas añadidos al OAuth de YouTube (`yt-analytics.readonly`) y Meta (`read_insights`, `pages_manage_engagement`,
  `instagram_manage_insights`). Detalle en `docs/METRICS.md`.
- **Verificado en documentación oficial (10-dic-2026, agente de lectura web):** endpoint, parámetros y métricas de YouTube Analytics v2 (curva solo
  con `filters=video==ID`, un vídeo por consulta; aviso de la página de que la consulta exige también `youtube.readonly`); `video_insights` de
  Facebook (`total_video_retention_graph` = 40 tramos en %, `total_video_avg_time_watched` en ms); métricas de reels de Instagram (sin curva;
  unidad de `ig_reels_avg_watch_time` NO documentada); TikTok `video/query` (solo contadores, `video.list`).
- **Ejecutado y observado:** tests con respuestas simuladas con la forma documentada (6), análisis con curva sintética (4), e2e con Postgres real
  del recolector (mide, no repite antes de 6 h, guarda el error), API con Postgres real (2) y la vista del panel en Chromium contra un servidor
  real con una base de prueba propia y **datos sintéticos rotulados «DEMO (curva sintética)»**: el bache inventado a los 9-11 s aparece como
  peor momento a los 9,5 s con su frase («Sin conexión, tu teléfono…»).
- **NOT_RUN:** ninguna llamada real a las APIs de métricas (no hay cuentas conectadas ni credenciales en este entorno); por tanto **no hay
  ningún dato real de retención todavía**. Pendiente de la persona propietaria: conectar (o reconectar) las cuentas con los permisos nuevos,
  publicar y esperar 24-48 h.

## V-277 — Vídeo de bolsa de ASML con datos contrastados y dos fallos del director del formato de bolsa

- **Datos (10-dic-2026):** desde este entorno Yahoo responde ahora (antes estaba bloqueado) y la API de Nasdaq también. Serie mensual de
  ASML en Euronext Ámsterdam (EUR, cierres ajustados por splits; Yahoo) y en Nasdaq (USD). Las velas mensuales de Yahoo llevan la marca del
  día 1 a medianoche **de la bolsa**: en UTC caen el último día del mes anterior; hay que convertir con `Europe/Amsterdam` o se atribuye cada
  cierre al mes equivocado (lo cometí y lo corregí antes de usar las cifras). Contraste: cierre de Nasdaq ÷ cambio oficial del BCE frente a
  Yahoo Ámsterdam → −0,0 % (dic-2020), −1,2 % (dic-2025), +1,4 % (jun-2026), +1,5 % (9/10-dic-2026), dentro de lo esperable por horas de cierre.
- **Cifras usadas** (todas comprobadas por el script contra la serie, tolerancia 0,5 %): mar-2003 8,69 €; nov-2008 15,52 €; dic-2015 84,09 €;
  dic-2020 397,55 €; dic-2025 921,40 €; jun-2026 1.721,40 € (máximo de cierre mensual); 10-dic-2026 1.185 € → ×136 y −31 % desde el máximo.
  El guion no afirma nada que no salga de la serie salvo que ASML fabrica máquinas para hacer chips; la premisa «no daban un duro» se
  plantea como pregunta, no como hecho.
- **Fallos del director del formato de bolsa encontrados al revisar fotograma a fotograma (corregidos, con tests):** (1) las tarjetas «EN
  CORTO» solo tomaban frases que EMPEZABAN dentro de su tramo → enseñaban «desde ahí ha caído un 31 %» mientras la voz decía el máximo de
  junio; ahora toman lo que se está diciendo (≥ 1 s dentro del tramo). (2) La vista ampliada («últimos 115 meses», desde 2017) salía mientras
  la voz hablaba de noviembre de 2008; ahora, si la narración del tramo nombra un año anterior al primer punto ampliado, se queda el gráfico
  completo. (3) La vista ampliada rotulaba «sesiones» aunque los puntos fueran meses → `spanLabel`.
- **Ejecutado y observado:** render real 59 s con voz dúo Edge TTS (tono medido por ventanas: Álvaro 0-15 s, Elvira 15-36 s, Álvaro 36-48 s,
  Elvira 48-57 s); `lintVideo` sin avisos; enviado a Telegram y recuperado con getFile **idéntico byte a byte**; sin negros; silencio solo en el
  último segundo. Fotogramas: gráfico 2003-2026 con las marcas de mar-2003, nov-2008 y jun-2026 mientras se habla de ellas.
- **Límites:** casi 24 s del vídeo son tarjetas de texto (el formato de bolsa parte así las escenas largas); retención real NOT_RUN.
  En el gráfico el precio actual aparece como «1185 €» (sin separador de miles) mientras la narración dice «1.185»: detalle visual pendiente.

## V-278 — Apuntes de la revisión del vídeo de ASML: una sola introducción y el gráfico que sigue a la voz

- **«La introducción parece que tiene 2 y se solapan»:** cierto. En el formato de bolsa salían la portada (kicker + «1.185 € / 8,69 €» + título,
  0-3,3 s) y después el gancho («ASML: DE 8,69 € A 1.185 € ×136»), con el mismo mensaje y fundidos uno sobre otro hacia 3,2 s. Ahora, si el
  dossier tiene gancho, no hay portada: el gancho abre el vídeo desde 0 s y los subtítulos empiezan con la voz.
- **Rótulo cortado («REPASO · 2003 – 202ı») — fallo del motor Rust, afecta a TODO texto con `ls` y varias palabras:** `layout()` medía cada
  palabra sin su espaciado final, pero la línea se dibuja seguida y ese espaciado sí va antes de cada espacio → caja más estrecha que la
  línea (descentrada y cortada). Reproducido con un plan mínimo, corregido (el hueco entre palabras incluye ese espaciado) y con test
  (`ls_tests`). Un primer intento (dibujar carácter a carácter) no lo arreglaba y se revirtió.
- **«Indicar más puntos durante la explicación del gráfico de los años»:** `spokenDates` detecta las fechas que dice la voz («noviembre de
  2008», «a final de 2015», «principios de», año suelto) que existen en la serie; en el gráfico aparece en ese instante su punto, una guía y la
  etiqueta con el valor DE LA SERIE (si ya era un hecho marcado, un anillo de énfasis). El director alarga la escena del gráfico hasta la
  última frase con fechas suyas (lo que viene después se reparte el resto, mínimo 3 s) y no la sustituye por tarjetas mientras se hable de
  sus años. En el vídeo: gráfico de 11 a 43 s con nov-2008, dic-2015, dic-2020, dic-2025 y jun-2026 apareciendo al decirse.
- **También encontrado al revisar:** la marca decía «398 €» (397,55 redondeado) y la voz «397» → guion y balance a 398; el balance quedaba bajo
  los subtítulos (la 4.ª tarjeta acababa en ≈ 1.408 px) → las tarjetas acaban por encima del 66 % de la altura; «1185 €» → «1.185 €» como el
  titular y la voz.
- **Ejecutado y observado (10-dic-2026):** render real 59 s, voz dúo Edge TTS regenerada (alternancia medida por tono), `lintVideo` sin
  avisos, enviado a Telegram y recuperado idéntico, sin negros; tests nuevos (TS 4, Rust 1).
- **Límites:** entre 12 y 29 s el gráfico solo cambia con el anillo de nov-2008 (la voz no nombra fechas: «¿Quién habría apostado…?»,
  «ASML fabrica…»); a los 52 s hay ≈ 1 s de fundido sin escena entre el balance y el veredicto. Retención real NOT_RUN.

## V-279 — Portada (gancho) del formato de bolsa rediseñada tras la revisión del fotograma inicial

- **Errores de diseño encontrados en el fotograma que mandó la persona propietaria:** (1) «desde marzo de 2003. ¿Cómo?» pegado a la base de
  «×136»: la escena calculaba las posiciones como si la `y` de un texto fuera su centro, pero el motor la toma como borde SUPERIOR; (2) corte
  de línea «ASML: DE 8,69 € A / 1.185 €» (la «A» colgando); (3) el mismo dato tres veces a la vez (titular, gancho y subtítulo); (4) ritmo
  vertical irregular; (5) dos focos de igual peso (titular gigante y cifra gigante); (6) animación plana.
- **Rediseño:** bloque medido de arriba abajo con huecos fijos (26/64/30 px) y centrado en la zona segura; titular más pequeño (92 px,
  baja hasta 60 si no cabe en 3 líneas) cortado por `hookLines` sin separar «número + unidad» ni las palabras de 1-2 letras de la siguiente,
  una línea por nodo con entrada escalonada; la cifra manda (330 px) y CUENTA (×1 → ×136, power3.out, 1,05 s) desde el centro y remata con
  un golpe de escala; halo radial difuso detrás; la frase final con «¿Cómo?» en el color de acento; todo visible en < 0,4 s (el primer
  fotograma ya cuenta la historia); sin subtítulo durante el gancho.
- **Motor Rust:** el contador admite `pre`/`suf` (prefijo y sufijo dentro del propio contador) y `grow: "center" | "right"` para que los
  valores intermedios, más cortos, no se dibujen pegados al borde izquierdo de la caja del valor final.
- **Ejecutado y observado (10-dic-2026):** fotogramas a 0,04/0,2/0,35/0,6/0,9/1,3/1,6/3,0 s (×1, ×5, ×58, ×114, ×135, ×136 centrados);
  render completo enviado a Telegram y recuperado idéntico; tests nuevos (bloque sin solapes, contador, sin subtítulos en el gancho,
  `hookLines`, `splitHookValue`); 33 tests de Rust en verde.
- **Límites:** con cifras tabulares el «1» deja algo de aire tras el «×»; retención real NOT_RUN.

## V-280 — Formato de bolsa con colores del año de Pantone y una introducción de impacto

- **Colores (búsqueda web, 11-dic-2026):** Pantone eligió **Cloud Dancer 11-4201** para 2026 (anuncio 4-dic-2025) y **Aqua Splash 14-4812**
  para 2027 (anuncio 1-dic-2026). Valores de pantalla aproximados citados por varias fuentes (Pantone avisa de que en pantalla son
  simulaciones): Aqua Splash #85CED1, Classic Blue 19-4052 (2020) #0F4C81, Illuminating 13-0647 (2021) #F5DF4D, Viva Magenta 18-1750 (2023)
  #BB2649, Emerald 17-5641 (2013) #009B77 (una fuente asociaba ese hex a otro código: aproximación). Convenciones de mercado: verde = sube,
  rojo = baja; el ámbar sobre negro es la firma del terminal de Bloomberg (blog técnico de Bloomberg).
- **Paleta «pantone» (por defecto en el formato de bolsa):** fondo Classic Blue en profundidad (#040E1F → #0B2A4D), sube Emerald, baja Viva
  Magenta, acento Illuminating, secundario Aqua Splash. Contraste calculado sobre el fondo: Emerald ≈ 5:1; Viva Magenta ≈ 3:1 (válido
  solo para texto grande/negrita, que es como se usa: cifras y etiquetas ≥ 28 px en 800). La paleta dorada sigue disponible.
- **Introducción:** de lo que repiten las guías de vídeo corto (gancho en 0-3 s, nada de cartela lenta; fuentes de marketing, sin estudio
  primario) más técnica de motion: cinta de cotizaciones tipo terminal con SOLO cifras de la serie (precio, cambio desde el inicio, máximo y
  caída desde el máximo), la cifra cuenta ×1 → ×136 y remata con golpe, destello breve (≤ 0,16 de opacidad, ≈ 0,2 s: el primer intento
  dejaba la pantalla lavada 0,3 s y se corrigió), sacudida de cámara, barrido de luz y la serie real dibujándose como gráfico de área bajo la
  frase, con punto vivo en el precio de hoy. Fallos encontrados al revisar y corregidos: la silueta de la serie cruzaba los dígitos (se movió
  al hueco inferior), la cinta quedaba bajo las pestañas de TikTok/Reels (bajada al 9 % de la altura) y el `viewBox` sin la proporción de la
  caja hacía que la serie no llegase al borde (el punto vivo quedaba suelto). La línea del gráfico principal pasa a Aqua Splash.
- **Ejecutado y observado:** fotogramas a 0,04-3,5 s y el vídeo completo; enviado a Telegram y recuperado idéntico, sin negros; tests (30 del
  formato de bolsa). **Límites:** «impacto» medido solo con criterio visual; la retención real sigue NOT_RUN.

## V-281 — Logotipo de la empresa en el formato de bolsa (desde su web oficial, saneado)

- **Petición:** el logo de la empresa entre los textos, de 7 a 10 s. **Hecho:** `fetchSiteLogo(web)` lee la portada de la web oficial (solo
  https y hosts públicos, `assertPublicUrl`) y toma un `<svg>` en línea marcado como logo o un fichero `*logo*.svg` DEL MISMO sitio (nunca de
  otro dominio). `sanitizeLogoSvg` se queda SOLO con los `<path d>` (validados carácter a carácter) y reconstruye un SVG monocromo: sin
  scripts, estilos, imágenes, enlaces ni `foreignObject`. El contrato `DossierData.logo` solo admite exactamente esa forma (`LOGO_SVG_RE`),
  así que aunque se manipule la base de datos no llega otra cosa al render. Panel: campo opcional «Web oficial de la empresa» al crear el
  vídeo de bolsa; si no hay logo vectorial, se crea igual y se avisa.
- **Marca de terceros:** el logo NO está en el repositorio (público); se descarga al crear el vídeo, uso informativo, con crédito
  «Logotipo: asml.com» bajo él.
- **Ejecutado y observado (11-dic-2026):** asml.com responde desde el entorno; su portada enlaza `/images/icons/asml-logo.svg#logo` (sprite
  con un `<symbol>` y 4 trazos) → SVG saneado de 824 caracteres, proporción 3,6. En el vídeo: entra a 7,0 s con un «pop», pleno de 7,3 a 10 s,
  sale a 10,4 s, centrado entre el texto de la tarjeta y el subtítulo. Enviado a Telegram y recuperado idéntico. Tests: saneado (incluido un
  SVG malicioso), búsqueda con `fetch` simulado (rechaza http, IP privada y otro dominio), contrato, escena y endpoint con Postgres real.
- **Límites:** solo logos vectoriales con trazos (`<path>`); un logo hecho con `<rect>`, `<text>` o PNG no se usa (se avisa). La web oficial
  la indica la persona; el sistema no la deduce.

## V-282 — Texto blanco del gancho en estilo viral

- **Cambio:** el titular del gancho se compone por PALABRAS (fila `hrow`), cada una entra escalonada 0,06 s con un pequeño rebote; texto
  blanco 900 con sombra DURA (sin desenfoque) para despegarlo del fondo; la cifra de llegada («1.185 €», la última cifra con unidad del
  titular) va en un marcador del color de acento con el texto oscuro, inclinado −2,5° y con un salto de escala al entrar; la frase final
  pasa a 800 con sombra dura y «¿Cómo?» en 900 y algo mayor.
- **Motor Rust:** el nodo `label` informa de su línea base, para que una `hrow` lo alinee con las palabras de al lado (antes quedaba
  desplazado).
- **Ejecutado y observado (11-dic-2026):** fotogramas a 0,04-3,5 s (entrada palabra a palabra, salto del marcador, reposo), vídeo completo
  enviado a Telegram y recuperado idéntico; tests del gancho y del e2e actualizados a las filas de palabras.

## V-283 — Telegram: descripción + hashtags para publicar, copiables y ≤ 200 caracteres

- **Qué hace:** `seoText` (publisher-core) monta «descripción\nhashtags» en ≤ 200 caracteres reales (un emoji cuenta uno): hashtags
  normalizados y sin repetir (sin distinguir mayúsculas), tantos como quepan dejando ≥ 90 a la descripción; la descripción se corta en una
  frase completa o en una palabra con «…», nunca a mitad. `/v1/auto/pending` devuelve `social` con la descripción y los hashtags del último
  análisis editorial (sin análisis, el título). El nodo «Enviar vídeo» de n8n (nube y local) usa `parse_mode: HTML`, escapa TODO el texto y
  pone el bloque dentro de `<code>` (en el móvil se copia con un toque); el guion se acorta para que el pie no pase de 1.024 y la línea
  «ID: …» se conserva (el bot la usa para saber a qué vídeo respondes).
- **Ejecutado y observado (11-dic-2026):** envío real a Telegram del vídeo de ASML con el pie en HTML: la API lo aceptó y devolvió una
  entidad `code`; el texto de ASML mide 181 caracteres. Tests: `seoText` (4), `/v1/auto/pending` con y sin análisis (Postgres real) y la
  expresión de n8n evaluada con un vídeo simulado (escapado, ≤ 200 en el bloque, ≤ 1024 visibles, ID presente).
- **NOT_RUN:** el flujo de n8n completo enviando el vídeo (no hay n8n en este entorno); la descripción es la primera frase del guion
  (≤ 120), sin reescritura específica para buscadores.

## V-284 — Vídeo «Musk 2025–2026» (Tesla, xAI, SpaceX) y mejoras del gancho y del director

- **Datos (11-dic-2026):** cierres diarios de TSLA (487 sesiones, 2-ene-2025 → 10-dic-2026) y SPCX (126 sesiones desde 12-jun-2026) de
  Yahoo, contrastados con la API de Nasdaq: TSLA coincide en todas (≤ 0,0013 %); SPCX discrepa un día (16-jun-2026: Yahoo 211,39 $ vs
  Nasdaq 201,80 $) → se usa el de Nasdaq (su bolsa) y ese máximo no se cita. Cifras del guion comprobadas por el script contra la serie:
  −14,26 % el 5-jun-2025; 379,28 $ → 347,87 $ (−8,3 %); mínimo 221,86 $ (8-abr-2025) y máximo 489,88 $ (16-dic-2025); SPCX 160,95 $ el primer
  día (+19 % sobre 135 $) y 139,22 $ hoy.
- **Hechos verificados en medios generalistas:** xAI adquiere X (28-mar-2025, CNBC); Musk deja la Casa Blanca a finales de mayo de 2025 y
  pelea con Trump el 5-jun-2025, Tesla −14 % (CNBC); accionistas de Tesla aprueban el paquete de hasta 1 billón $ (6-nov-2025; NBC, CBS,
  Axios); SpaceX compra xAI (2-feb-2026, CNBC; «all-stock» no confirmado y no se dice); SpaceX sale a bolsa en Nasdaq a 135 $ y sube un 19 %
  el primer día (12-jun-2026; NPR, CBS; la cifra recaudada difiere entre fuentes y no se cita). A Musk no se le retrata (regla del
  proyecto). Logo: tesla.com responde 403 a peticiones automáticas → sin logo (no se toma de otras webs).
- **Mejoras genéricas encontradas al hacerlo:** fechas narradas con día («el 5 de junio de 2025» → esa sesión, no el final de mes); el
  director ya no redibuja el gráfico en tramos `:sigue` consecutivos (los une); el titular del gancho prueba 2 líneas (bajando el tamaño)
  antes que 3; la frase del gancho se parte en líneas centradas si no cabe en una fila (antes se salía por los lados).
- **Ejecutado y observado:** render 63 s con voz dúo Edge TTS (alternancia medida por tono), `lintVideo` sin avisos tras reescribir el
  guion con hilo (la primera versión daba «6 frases sueltas» y 72,6 s); enviado a Telegram con el bloque copiable (entidad `code`, 189
  caracteres) y recuperado idéntico; sin negros.

## V-285 — Texto copiable para publicar: 100 caracteres (título de YouTube), no 200

- **Corrección de la persona propietaria:** en YouTube el campo limitado es el TÍTULO, de 100 caracteres (la descripción admite 5.000).
  `seoText` pasa a 100 por defecto; como mucho 3 hashtags (los que YouTube destaca) y ≥ 55 % del espacio para la descripción. La API
  (`social`) y el pie de n8n («Título para publicar, máx. 100») usan 100.
- **Ejecutado y observado (11-dic-2026):** textos de ASML (89) y Musk (90) enviados a Telegram en bloques `code` (dos entidades); tests de
  `seoText`, `/v1/auto/pending` y la expresión de n8n con el nuevo límite.

## V-286 — Vídeo «¿Gran rally en bolsa?»: el gráfico sigue a la voz, etiquetas sin solapes y leyenda sobre los subtítulos

- **Datos (11-dic-2026):** cierres diarios de Yahoo del 31-dic-2025 al 10-dic-2026. S&P 500: 7.046,57, récord 7.818,93 el
  6-oct-2026 (−9,88 %), +2,94 % en el año, −4,06 % en diciembre, −2,91 % el 10-dic. Nasdaq Composite: 23.334,34, −15,45 % desde su
  máximo del 6-oct, +0,40 % en el año (Yahoo = API de Nasdaq, sin discrepancias). IBEX 35: 19.242,70, +11,18 % en el año, coherente
  con los cierres de prensa del 2-dic y el 8-dic. Fed: nota oficial de la Reserva Federal del 9-dic-2026 (subida de ¼ de punto al
  4–4¼ %). Todas las cifras del guion se comprueban automáticamente contra las series («cifras OK»).
- **Defectos observados en el render y corregidos de forma genérica (`dossier-plan.ts`):**
  - el gráfico de un valor se queda mientras la voz lo **nombra** (más la frase que cierra esa oración) y cede en cuanto nombra otro
    valor del dossier: antes el Nasdaq y el IBEX salían mientras se hablaba de la Fed y del S&P;
  - franja libre encima de la serie para las etiquetas de los hechos (una fila por hecho, sin pisar puntos, la etiqueta del máximo ni
    la línea); antes «10 dic 2026 · −2,9 %» se dibujaba sobre la serie;
  - la leyenda de la comparativa acaba ≤ 0,66·H (antes la tercera fila quedaba bajo los subtítulos);
  - el cambio del gráfico es «desde el máximo» si cae ≥ 5 % desde él y pesa más que el cambio total (antes «+3 %» o «−5 % desde el
    primer hecho» mientras la voz decía 9,9 % por debajo del récord); el título no repite el símbolo si es igual al nombre;
  - las tarjetas «EN CORTO n/total» se numeran solo entre las que salen (antes «2/2» sin un 1/2).
- **Ejecutado y observado:** voz dúo (tono por ventanas de 3 s: ≈110–140 Hz y ≈180–210 Hz alternando), 56,2 s, `blackdetect` sin
  negros; enviado a Telegram con el texto copiable (79 caracteres) en bloque `code`, recuperado con `getFile` e idéntico (`cmp`).
- **NOT_RUN:** retención real del vídeo (sin publicar).

## V-287 — Vídeo explicativo «¿Qué es un rally en bolsa?» con un caso real

- **Datos (11-dic-2026, Yahoo, cierres diarios del S&P 500):** mínimo del año 6.343,72 el 30-mar-2026; récord 7.818,93 el 6-oct-2026;
  subida del 23,3 % en poco más de seis meses. El script comprueba automáticamente cifras y fecha del mínimo contra la serie
  («cifras OK»). Definiciones (rally = subida fuerte y sostenida tras una caída; rally de alivio; rally de Navidad = últimas cinco
  sesiones del año y primeras dos de enero) son convenciones del análisis bursátil, no datos de mercado.
- **Observado:** el término «mercado bajista» activaba una escena de concepto («TENDENCIA BAJISTA») al inicio, antes de nombrarse;
  se evitó en el guion (rally de alivio). Voz dúo, 56,7 s, sin fotogramas negros; enviado a Telegram con texto copiable (78 car.) y
  recuperado idéntico (`cmp`).
- **Limitación conocida:** la cinta del gancho muestra «−10 % desde el máximo» (dato real de hoy) junto a la cifra «+23,3 %» del rally.
- **NOT_RUN:** retención real (sin publicar).

## V-288 — Short de divisas latinoamericanas frente al dólar (2026)

- **Datos (11-dic-2026, Yahoo, cierres diarios, 31-dic-2025 → 10-dic-2026), valor del peso en dólares:** CLP −12,0 %, ARS (cambio oficial)
  −10,6 %, MXN −9,0 %, COP +6,8 % (BRL −3,5 % y PEN −2,9 % calculados, no incluidos en el vídeo). Contraste con la API de datos del BCE
  (cruce EUR/MXN y EUR/BRL ÷ EUR/USD): MXN 19,82 vs 19,77 (0,3 %) y BRL 5,71 vs 5,68 (0,6 %), diferencias de hora de cierre.
  CLP, COP y ARS **no** se pudieron contrastar con una segunda fuente (el BCE no los publica).
- **Corregido:** el gráfico mostraba «−17 % desde el máximo» mientras la voz decía −12 %; `DossierTickerIn.basis = "start"` fuerza el
  cambio de todo el periodo (test añadido).
- **Observado:** voz dúo, 32,9 s, sin negros; enviado a Telegram con texto copiable y recuperado idéntico (`cmp`). El lint avisa de que
  las frases de la lista de países «no conectan» (es una enumeración; se aceptó).
- **NOT_RUN:** retención real; efecto de la duración corta sobre ella.

## V-289 — Dos Shorts para público latinoamericano: bolsas de Brasil/México y Bitcoin 2026

- **Brasil/México (Yahoo, cierres, hasta 10-dic-2026):** Ibovespa récord 209.067 el 9-oct-2026 (cierre récord 209.066,90 confirmado por prensa
  brasileña), 165.566 el 10-dic (−20,8 %). IPC de México: récord 72.078 el 2-dic (confirmado por prensa mexicana), 69.502 (−3,6 %),
  +8,4 % desde el 2-ene (base común con el Ibovespa, que empieza el 2-ene). Cierres del 8-dic del Ibovespa (167.726) idénticos a la
  prensa; el del 9-dic difiere 0,07 % (168.112 Yahoo vs 167.989 prensa) y el del 10-dic no se encontró en prensa.
- **Bitcoin (Yahoo BTC-USD):** 87.509 al inicio, máximo de 2026 96.929 el 14-ene, 46.877 el 10-dic (−46,4 %; −51,6 % desde el máximo).
  Precio actual de Coinbase (46.645) coherente con el de Yahoo del 11-dic (46.644); la prensa (feb-2026, ≈67.000, −24 %) coherente con
  Yahoo (68.005 el 20-feb). El cierre del 10-dic no tiene fuente de prensa. El oro se descartó (no hay fuente para diciembre).
- **Código:** `names()` reconoce el valor por partes de su nombre («IPC» en «IPC (México)», «México») y el gráfico se mantiene hasta que
  la voz pasa a otro valor aunque las frases intermedias solo lleven cifras (antes cortaba 2 s antes); tests añadidos.
- **Observado:** voces dúo, 38,4 s y 30,0 s, sin negros; enviados a Telegram con texto copiable y recuperados idénticos (`cmp`).
  Lint del de Brasil: lista de frases «sueltas» (enumeración), aceptado. **NOT_RUN:** retención real.

## V-290 — Demo estática del panel /admin para GitHub Pages

- **Ejecutado y observado:** `scripts/demo/build.mts` siembra una BD local de pruebas con datos ficticios, graba 29 respuestas GET de la API real
  (`app.inject`) y genera `docs/demo/`. Servida con un servidor estático y abierta con Chromium (Playwright): las 12 secciones (Revisión,
  Nueva publicación, Vídeos, Noticias, Guion de producto, Clips, Publicaciones, Cuentas, Feeds, Panorama, Retención, Auditoría) cargan sin
  pantalla de error ni errores de consola; las acciones de escritura devuelven 403 «Modo demo». `tests/demo.test.ts` (4 tests): paridad
  con el panel real, rutas relativas, shim de solo lectura, y fixtures sin correos, rutas privadas, firmas ni hashes.
- **NOT_RUN:** la demo ya publicada en `github.io` (activar Pages no es posible desde esta sesión: la API de Pages está bloqueada por el proxy);
  la sección de vídeos/miniaturas (se omiten a propósito).

## V-291 — Vídeo de ejemplo del README, ahora con voz

- **Ejecutado y observado:** `tools/make-demo-video.ts --voice` (Edge TTS disponible en este entorno) generó «Cómo funciona SPREAD» en español:
  36,0 s, 9 escenas, pistas h264 + aac, sin fotogramas negros (`blackdetect`), revisadas 8 muestras. Sustituye al ejemplo mudo del 4-dic en
  `docs/media/` (mp4, GIF de vista previa de 20 s y póster) y el README lo indica. Sin datos de terceros: todo es del propio motor.
- **No cambia:** la versión en inglés sigue siendo la muda anterior. **NOT_RUN:** reproducción del mp4 desde la página de GitHub.

## V-292 — Vídeo del recorrido por /admin (demo) en el README

- **Ejecutado y observado:** `scripts/demo/record.cjs` graba con Chromium (Playwright, `recordVideo`) un recorrido de 48,8 s por la demo estática:
  8 secciones con cursor visible y rótulos; sin fotogramas negros; 8 muestras revisadas. Salida `docs/media/admin-demo.mp4` (2,1 MB), GIF de
  20 s y póster. Solo datos ficticios de la demo.
- **NOT_RUN:** reproducción del mp4 desde la página de GitHub; el vídeo es mudo (sin narración).

## V-293 — Demo de la terminal de `dev.ps1` en el README

- **Ejecutado y observado:** `scripts/demo/terminal.mts` compone 342 fotogramas (112×30, 10 fps) con los renderizadores reales de
  `apps/cli/src/tui.ts` y `devlog.ts`; `scripts/demo/record-terminal.cjs` los reproduce en Chromium y genera `docs/media/dev-terminal-demo.mp4`
  (35,4 s), GIF de 22 s y póster. Sin fotogramas negros (`blackdetect`); 6 muestras revisadas (arranque, catálogo, plan, revisión, aprobación,
  distribución). Solo datos ficticios.
- **Alcance:** es una sesión **simulada**, no una ejecución real. **NOT_RUN:** `dev.ps1` real, Windows PowerShell 5.1, Ollama/n8n y la
  reproducción del mp4 desde GitHub.

## V-294 — README principal reorganizado

- **Ejecutado y observado:** README reescrito (cabecera con insignias, galería de las 3 demos, «Qué hace», APIs, flujo, índice de documentación por
  categorías, instalación, seguridad, estado). Todos los enlaces locales existen (comprobado por script); `prettier --check` OK; `tests/demo.test.ts` 4 OK.
- **NOT_RUN:** el renderizado en github.com (tabla con GIF, insignias de shields.io, anclas con emoji).

## V-295 — Índice de documentación tipo libro

- **Ejecutado y observado:** nuevo `docs/README.md` generado a partir de los encabezados `##` reales de cada documento (7 partes, 21 capítulos
  y sus apartados, apéndices). Portada con índice plegable, tabla de partes y enlaces «↑ Volver arriba». Un script comprobó todos los enlaces
  locales y anclas de `README.md` y `docs/README.md`: 0 errores.
- **NOT_RUN:** el cálculo de anclas lo imita el script; no se ha comprobado en github.com (emoji y acentos en anclas, `#top`).

## V-296 — «Cómo funciona» como diagrama Mermaid

- **Ejecutado y observado:** el diagrama del README se renderizó con `@mermaid-js/mermaid-cli` 11.4.2 (Chromium local) sin errores y se revisó la
  imagen: S·P·R·E·A·D con investigación, contraste con APIs, informe verificado, autorrevisión, simulación visual, aprobaciones y retención.
  La flecha de retención es discontinua: el panel la muestra, pero el siguiente guion lo decide una persona (no hay bucle automático).
- **NOT_RUN:** el renderizado de Mermaid en github.com.

## V-297 — Diagramas condensados: S·P·R·E·A·D y oficios de producción

- **Ejecutado y observado:** dos diagramas Mermaid renderizados con `mermaid-cli` 11.4.2 sin errores y revisados: el ciclo S·P·R·E·A·D en una
  fila y «quién infiere y quién decide» en tres bloques (texto, imagen y sonido, control). Los papeles se tomaron de los comentarios del código
  (`script-review.ts`: reescritura hasta 2 rondas u omisión; `illustrate.ts`: ilustrador con modelo solo en HyperFrames; `video-lint.ts`).
- **NOT_RUN:** el renderizado de Mermaid en github.com.

## V-298 — Diagramas pixel en lugar de Mermaid

- **Observado por el usuario:** los bloques Mermaid no se renderizaban en el README y el banner no seguía el estilo pixel del logotipo.
- **Ejecutado y observado:** `scripts/demo/pixel-diagrams.py` (Pillow, fuente monoespaciada sin suavizado, escalado ×3 sin interpolación)
  genera `banner-pixel.png`, `flujo-spread.png` y `produccion-pixel.png` en `docs/assets/`; revisados a la vista (se corrigieron glifos
  sin soporte: ①②③, ≈). El README ya no usa Mermaid y se retiró `banner.svg`.
- **NOT_RUN:** vista en github.com.

## V-299 — Varias ventanas de código literal por vídeo

- **Ejecutado y observado:** `codesFromArticle` devuelve todos los bloques con valla de la fuente; el plan nativo da a cada bloque extra
  su ventana de código en una escena de icono (≥ 3 s, ni portada ni cierre), con una escena de separación o, si no hay hueco detrás, antes de
  la primera. Sigue siendo texto LITERAL de la fuente. 10 vídeos de prueba (serie de LinkedIn): 9 con 2 ventanas, 1 con una; revisados
  por muestras, sin fotogramas negros. Pruebas del renderer: 311 OK; `tsc` OK.
- **Limitación:** el rótulo de esas ventanas es «CÓDIGO DE LA NOTICIA» aunque la fuente sea un post.

## V-300 — Opción `flows: false` (sin esquemas genéricos)

- **Ejecutado y observado:** con `flows: false` el plan nativo no añade esquemas genéricos de tecnología (prueba nueva; renderer 312 OK,
  `tsc` OK). Los 10 vídeos de la serie de LinkedIn regenerados sin esquemas: 0 escenas `flow`, rótulo «Ejemplo · <lenguaje>» y cierre
  «¿Y tú qué opinas? Te leo en comentarios» (cambio aplicado al plan en el script de la serie, no en el motor).

## V-301 — Ventanas de código consecutivas: la anterior termina de escribirse

- **Ejecutado y observado:** un bloque de código extra no empieza hasta que la ventana anterior ha tenido tiempo de escribirse (≈ 34
  caracteres/s + entrada). Comprobado en la serie «TypeScript con criterio» (10 vídeos, ventanas «Antes» y «Mejor»): la ventana «Antes»
  se ve completa antes de pasar a la siguiente (fotogramas a 7,0–8,8 s del #3). Renderer 312 OK; `tsc` OK.

## V-302 — Logotipos de tecnologías en la portada viral («bold»)

- **Ejecutado y observado:** `CoverInput.logos` dibuja hasta 3 fichas con logotipos SVG (más crédito) bajo la insignia de la portada «bold»; se usa
  como apertura (`opener`) de los vídeos. Prueba nueva (renderer: portadas 9 OK; `tsc` OK).
- **Hallazgo:** `fetchSiteLogo` NO sirve para webs de documentación: en typescriptlang.org devolvió el logo de **Slack** (un patrocinador con
  «logo» en el SVG) y en angular.dev un cuadrado en blanco. Se descartó; los logos de esta serie salen de **Simple Icons** (datos CC0; las marcas
  son de sus titulares), descargados en tiempo de ejecución y **no versionados** (CLAUDE.md: no se suben logos de terceros).
- **Series regeneradas:** 7 vídeos «Angular 21 → 22» y 10 «TypeScript con criterio» con portada viral y logos; 0 fotogramas negros; revisadas muestras.
- **NOT_RUN:** mostrar el crédito legible en pantallas pequeñas (el texto «Logotipos: Simple Icons» es pequeño).

## V-303 — Logotipos de la portada con el color corporativo

- **Ejecutado y observado:** los logos de las portadas usan su color de marca: TypeScript azul `#3178C6` con las letras «TS» en blanco
  (hex de Simple Icons); Angular con degradado rojo `#F31445` → magenta `#FB43E4` (colores **muestreados** del PNG del press-kit de angular.dev,
  no un hex oficial publicado). El renderizador nativo soporta `<linearGradient>` (comprobado a ojo en la portada).
- **Series regeneradas:** 17 vídeos; 0 fotogramas negros; enviados a Telegram y devueltos idénticos (`cmp` 17/17).
- **Sin cambios de código en el repo:** el ayudante de logos vive fuera del repositorio; no se versiona ningún SVG de terceros.
- **NOT_RUN:** validación legal del uso de las marcas; fidelidad exacta del degradado de Angular.

## V-304 — Paletas de marca (`angular`, `typescript`) para fondo y acentos

- **Ejecutado y observado:** nuevas paletas en `design.ts` y en el enum de `contracts`: `angular` (fondo ciruela oscuro `#1a0614`→`#3d0a2e`,
  acentos `#fb43e4`/`#f31445`) y `typescript` (fondo azul marino `#06122a`→`#0f2d5c`, acentos `#6aa8ee`/`#3178c6`). Se aplican a la portada
  (`palette`) y a todas las escenas del vídeo (`direction.palette`), de modo que fondo, insignia y acentos concuerdan con el logotipo.
- **Series regeneradas:** 17 vídeos; 0 fotogramas negros; 17/17 idénticos tras ir y volver por Telegram (ng03 tras un reintento por respuesta vacía).
- **NOT_RUN:** contraste medido de cada acento sobre su fondo (solo revisión visual de la portada de Angular y muestras).

## V-305 — Ley de potencia de la audiencia y guía de viralidad («Zero to One»)

- **Ejecutado y observado:** `powerLaw()` (`packages/renderer/src/powerlaw.ts`) calcula sobre las métricas reales la fracción de vistas del
  mejor vídeo y del 20 % mejor, si el mejor supera a todos los demás juntos, el reparto por red (canal dominante ≥ 60 %) y el vídeo más
  compartido por cada 1000 vistas; con menos de 5 vídeos con vistas solo dice «pocos datos». Se sirve en `/v1/admin/retention` (`powerLaw`) y
  el panel lo muestra bajo «Ley de potencia». 3 pruebas nuevas OK; `tests` de retención de la API OK; `tsc` OK.
- **Guía:** `docs/VIRALIDAD.md` resume con palabras propias las ideas del libro (sin copiar texto con derechos) y las aplica a las series.
- **NOT_RUN:** el análisis con métricas reales (aún no hay 5 publicaciones medidas) y vista del panel en el navegador; que la guía aumente vistas.

## V-306 — Portada vertical en zona segura, cierre de 3 líneas y palabras clave tras «:»

- **Ejecutado y observado:** la portada «bold» vertical deja libres las zonas que tapan Reels/TikTok/Shorts (`SAFE_TALL`: 28 % inferior,
  14 % derecho y 8 % superior). El titular acaba en el 72 % del alto y, con fichas de logotipos, usa 4 líneas como mucho. Revisado a ojo con
  las zonas marcadas en 4 portadas; prueba nueva. Los subtítulos del vídeo ya acababan a 1480 px de 1920 (sin cambios).
- **Cierre (CTA):** la etiqueta «Guárdalo · Compártelo» se coloca según las líneas del texto, así que un cierre de 3 líneas ya no la pisa
  (revisado en ts01 y ng02).
- **Palabras clave:** una mayúscula tras «:», «.», «!», «?» o «·» es inicio de frase, no nombre propio (antes «Serie 4: Deja…» destacaba «Deja»).
- **Series reescritas con «Zero to One» (gancho contrario y cierre para compartir):** 17 vídeos regenerados; 0 fotogramas negros; 17/17
  idénticos tras ir y volver por Telegram, enviados con sus posts. Suite completa: 137 ficheros, 1279 OK, 3 omitidas; `tsc` y prettier OK.
- **NOT_RUN:** la zona segura exacta de cada red cambia con su interfaz y no se comprobó subiendo a las apps; el libro no trata de animación.

## V-307 — Palabra remarcada en la portada y cierre «regla → siguiente → compartir»

- **Ejecutado y observado:** `CoverInput.highlight` pinta en el color de acento las palabras pedidas (literal del título) o, si no están, la
  palabra clave automática; se dibuja con el nodo `flow`, al que el render nativo añade `accentTo` (rango de palabras) y `va` (anclaje abajo).
  `viral.ask` y `viral.next` cambian la pregunta y la etiqueta del CTA («Siguiente: …») solo si están literalmente en el guion. 5 pruebas
  nuevas; `cargo test` 33 OK; renderer 322 OK; `tsc` OK.
- **Series:** 17 vídeos con palabra remarcada y cierre con siguiente capítulo; 0 fotogramas negros; 17/17 idénticos por Telegram, con posts.
- **NOT_RUN:** efecto real en vistas o compartidos (sin métricas publicadas todavía).

## V-308 — Versiones actuales de TypeScript y contraste de la serie (11/12/2026)

- **Fuentes leídas:** anuncios de TypeScript 6.0, 7.0 y 7.1 RC (devblogs.microsoft.com/typescript), Handbook (typescriptlang.org) y registro
  de npm. Estable: **7.0.2** (8/7/2026, compilador nativo); RC: **7.1.1-rc** (4/12/2026); 6.0.2 (23/3/2026). El Handbook solo lista
  novedades hasta la 6.0. `@angular/compiler-cli` 22.3.3 declara `typescript: ">=6.0 <6.1"`: un proyecto Angular 22 no puede usar TS 7 aún.
- **Ejecutado y observado con tsc 6.0.2 y 7.0.2:** los 10 ejemplos de la serie se comportan como dicen (con `@ts-expect-error` en cada error
  esperado; ninguno sobra). Sin opciones, `strict` ya está activo (TS18047 en `s.length` con `string | null`); `--strict false` lo apaga.
  `--erasableSyntaxOnly` rechaza `enum` (TS1294). Node 22.23.5 ejecuta `.ts` en modo «strip-only» pero falla con `enum`
  (`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`); `as const` funciona. El alias de npm del anuncio de TS 7 instala `tsc` 7.0.2 junto a `tsc6` 6.0.3.
- **Consecuencia:** el consejo «activa strict» está desfasado desde la 6.0; el vídeo 1 pasa a «no lo apagues». Nuevo especial «TypeScript 7 no
  es para tu Angular (aún)». 5 vídeos regenerados; 0 fotogramas negros; 5/5 idénticos por Telegram.
- **NOT_RUN:** compilar un proyecto Angular 22 real con TS 7 (se da por la `peerDependency`, no se forzó la instalación).

## V-309 — El repo pasa a TypeScript 6.0 (y compila con la 7.0)

- **Ejecutado y observado:** `typescript` ~6.0.2 (instalada 6.0.3). `tsc --noEmit` sin errores ni avisos de opciones obsoletas: el
  `tsconfig.json` ya fijaba `strict`, `types: ["node"]`, `module/moduleResolution: NodeNext` y no usa `baseUrl`. Con TypeScript 7.0.2 también
  compila limpio (2,6 s frente a 8,0 s con la 6.0 en este contenedor). Ningún código importa la API de `typescript` (la 7.0 no la trae).
  Suite completa: 138 ficheros, 1284 OK, 3 omitidas; prettier OK.
- **CI:** nuevo paso `npm run typecheck:ts7` (compila con `typescript@7.0.2` vía `npx`) para detectar antes de migrar lo que rompería la 7.
- **NOT_RUN:** el paso nuevo en GitHub Actions hasta el próximo push.

## V-310 — Revisión de seguridad: historial, API, SSRF, OAuth, S3, CLI y SVG en Chromium real

- **Historial de git completo** (`git log --all -p`, 17,5 MB): 0 tokens de Telegram, GitHub, Google, Slack o JWT, 0 claves privadas. Las dos
  coincidencias son ficticias (`AKIAIOSF…`, la clave de ejemplo de la documentación de AWS, y un `sk-…` de un test). IPs: solo privadas, de
  ejemplo (`93.184.216.34`) o la de metadatos usada en tests de SSRF. Autores con correo `noreply`.
- **API (revisado, sin cambios):** `x-api-key` con comparación de tiempo constante en todo salvo HTML/JS/CSS, `/media/` firmado y
  `/oauth/callback/`; clave de 32+ caracteres; escucha en `127.0.0.1` por defecto; CSP estricta en el panel; `/media/` solo acepta nombres
  de patrón cerrado (sin salida de carpeta); SQL siempre parametrizado (la única interpolación usa valores de una lista cerrada); comandos
  con `execFile` (sin shell).
- **Corregido:**
  1. **Refresh tokens de un solo uso:** `withAccountLock` (pg_advisory_lock por cuenta) en publicar, reconciliar y métricas; las
     credenciales se releen bajo el candado. Prueba con Postgres real: misma cuenta en serie, distintas en paralelo, `AccountBusyError`
     al agotar la espera y liberación aunque falle.
  2. **S3/R2:** al reconciliar un UNKNOWN (a PUBLISHED o FAILED) se borra `cms/<id>.mp4`; mientras siga UNKNOWN, no (prueba e2e).
  3. **CLI:** `accounts:add` y el token de Telegram se leen sin eco (`•` por carácter; con pipe, línea normal). Pruebas con terminal simulada.
  4. **SSRF (nuevo hallazgo):** `fetchSiteLogo` usaba `redirect: "follow"` tras validar solo la primera URL; ahora usa `fetchFollowing`
     (cada salto revalidado). Prueba: redirección a `http://169.254.169.254/` y a un host con IP privada → error sin pedirlos.
- **SVG hostil en Chromium real** (`scripts/security/`): 12 payloads de evasión contra `sanitizeArt`; los aceptados (sin `style`, sin el
  texto con entidades) no ejecutan nada ni hacen peticiones. Control positivo: los SVG sin sanear sí ejecutan (`onerror`, `<script>`) y piden
  `evil.example`, así que la prueba detecta ataques.
- Suite completa: 140 ficheros, 1292 OK, 3 omitidas; `tsc` 6.0 y 7.0 OK; prettier OK.
- **NOT_RUN:** límite de intentos fallidos de `x-api-key` (riesgo bajo: escucha en local); pentest externo.

## V-311 — `native.ts` reorganizado por dominios (DDD) sin cambiar ningún plan

- **Ejecutado y observado:** `native.ts` (7420 líneas) pasa a ser una fachada de 28 líneas con la misma API pública (26 exportaciones y
  `Layout`). El código se movió con una transformación sobre el árbol sintáctico de TypeScript (no a mano) a 22 módulos en
  `native/{domain,composition,application}`; el `switch` de 37 tipos de escena pasa a 36 estrategias `SceneLayout` (rise y fall comparten
  una) registradas en `SCENE_LAYOUTS` y agrupadas en 6 familias. La transformación comprobó que ningún caso tenía `return` ni `break` con
  etiqueta (los `break` del switch pasan a `return`; los de bucles internos no se tocan).
- **Equivalencia:** antes de mover nada se grabaron las huellas de los 337 planes que generan los tests (`CMS_GOLDEN_DIR`, deterministas en
  dos ejecuciones tras normalizar rutas temporales y UUID). Después del cambio, los 337 coinciden **byte a byte**.
- **Capas:** `domain` solo depende de `domain`; `composition` de `domain`; `application` de todo; sin ciclos. Nuevo test de arquitectura que
  lo exige. Suite completa: 141 ficheros, 1296 OK, 3 omitidas; `tsc` 6.0 y 7.0 OK.
- **Pendiente:** `application/build.ts` (1140 líneas; `buildNativePlan` ≈ 950) y `layouts/sports.ts` (1419) siguen siendo grandes; trocear
  `buildNativePlan` en etapas sí cambia código y se hará aparte, con la misma comprobación de huellas.

## V-312 — Panel `/admin` en módulos ES por dominio (DDD) con el mismo DOM

- **Ejecutado y observado:** `app.js` (8422 líneas, script clásico) pasa a 22 módulos ES en `core/` (7), `features/` (12), `shell/` (2) y
  `main.js`, con una transformación automática: las 9 variables globales mutables pasan a `ui` (75 referencias reescritas con el servicio de
  lenguaje de TypeScript, que respeta las variables locales homónimas); las 12 vistas del objeto `views` pasan a funciones de su contexto; cada
  auxiliar va a la única sección que lo usa o a `features/shared`; el código de arranque va a `main.js` en su orden. `core/router` exporta un
  `render` delegado (inversión de dependencias), así que `core` y `features` no dependen de `shell`, y una sección no importa otra.
- **Equivalencia:**
  1. Foto de comportamiento (`scripts/dev/panel-snapshot.cjs`: DOM de las 12 secciones, paleta y ayuda, API simulada de la demo, reloj fijo,
     determinista en dos pasadas): **idéntica** antes y después, con 0 errores de consola. La primera versión tenía un fallo (`$ is not
     defined`, un import omitido) y la foto lo detectó antes de publicarlo.
  2. Comprobación estática con `checkJs`: 0 nombres sin definir; los mismos 7 avisos de tipos del DOM que el `app.js` original.
  3. Servidor real con CSP estricta en Chromium: se cargan los 22 módulos, funcionan las 12 secciones tras entrar con la clave y el único
     error es el mismo 404 de un vídeo de la BD de test que ya daba el panel original.
- Pruebas actualizadas a los módulos (las estáticas leen todo el JS del panel; `/admin/app.js` ya da 401) y nuevo
  `tests/admin-architecture.test.ts`. Demo de `docs/demo` regenerada con la misma estructura.
- **NOT_RUN:** clics dentro de cada sección (crear, editar, publicar) en un navegador; la foto cubre el primer pintado y la comprobación
  estática cubre que no falte ningún nombre.

## V-313 — El repo pasa a TypeScript 7.0 (compilador nativo)

- **Ejecutado y observado:** `typescript` ~7.0.2. `tsc --noEmit` sin errores en 1,6 s (8,0 s con la 6.0 en este contenedor). Control negativo:
  un error de tipos y un posible `null` puestos a propósito dan TS2322 y TS18047 (el compilador comprueba de verdad). Ningún código, test ni
  script del repo usa la API de `typescript` (la 7.0 no la trae); vitest y tsx transpilan con esbuild. `npm ci` limpio OK; el
  `package-lock.json` incluye los binarios nativos de 20 plataformas (entre ellos `@typescript/typescript-win32-x64` para Windows).
  Suite completa: 142 ficheros, 1300 OK, 3 omitidas; `cargo test` 33 OK; prettier OK. Se retira el paso extra `typecheck:ts7` de la CI.
- **NOT_RUN:** `npm ci` y `tsc` en Windows real (se da por el binario win32-x64 del lockfile).

## V-314 — Ficheros grandes troceados por responsabilidades (escenas, `buildNativePlan`, sección editorial)

- **Escenas:** `layouts/<familia>.ts` → `layouts/<familia>/<escena>.ts` (36 ficheros + índices; `sports.ts` tenía 1419 líneas, ahora 8
  ficheros de 153–240). 337 planes idénticos.
- **`buildNativePlan`:** ~950 líneas → orquestador de 54 y 14 etapas en `application/build/` (la mayor, `timeline`, 210). Entradas y
  salidas de cada etapa calculadas con el comprobador de tipos; la herramienta abortaba si una `let` se reasignaba entre etapas y la
  capturaba una closure, y no hubo ninguna (ninguna etapa reasigna valores de otra). 337 planes idénticos.
- **Hallazgo:** `.prettierignore` tenía `native`, que excluía también `packages/renderer/src/native/`; ahora `/native` (solo Rust) y se
  formatearon los 59 ficheros afectados, con los planes idénticos.
- **`features/editorial.js`** (2368 líneas) → 25 módulos en `features/editorial/` (el mayor, `review/cards.js`, 298): las piezas reciben el
  contexto de su vista (`NV`, `SB`, `TB`, `RV`), las 5 ramas del paso 1 son estrategias por modo y el modo Tema se reparte en tutorial,
  literal, verificación y dossier. La herramienta abortó una vez, con razón: `looksScript` se llamaba al construir el modo Tema, antes de
  que existiera el contexto; se dejó en su sitio.
- **Equivalencia del panel:** foto ampliada a 18 vistas (12 secciones + los 6 modos de «Nueva publicación»), determinista, **idéntica** antes
  y después y con 0 errores de consola; `checkJs`: 0 nombres sin definir, 0 errores de número de argumentos y los mismos 7 avisos de tipos que
  el original. Las comprobaciones de texto de `admin-ux` leen el código quitando los prefijos de contexto (documentado en el test).
- Suite completa: 142 ficheros, 1301 OK, 3 omitidas; `tsc` (7.0) OK; prettier OK. Nuevo test: ningún módulo de `features/editorial/` supera
  300 líneas.
- **NOT_RUN:** clics que crean o aprueban de verdad (la foto cubre el pintado de cada vista y modo); `features/videos.js` (1617) sigue entero.

## V-315 — Formato y lint con la cadena Oxc (oxfmt 0.82, oxlint 1.97); prettier retirado

- **Ejecutado y observado:** `oxfmt --migrate=prettier` generó `.oxfmtrc.json` con las mismas opciones (ancho 120, comillas dobles, sin coma
  final…) e ignorados. Comprobación del repo: **0,4 s con oxfmt frente a 9,0 s con prettier**; solo 12 ficheros diferían (cortes de línea de
  uniones de tipos). `oxlint` revisa todo en **0,3 s**. Scripts `format`, `format:check` y `lint`; la CI ejecuta los tres.
- **Reglas:** `correctness` como error y `suspicious` como aviso. Desactivadas con motivo: `no-async-endpoint-handlers` (en Fastify los
  manejadores `async` son lo correcto), `no-underscore-dangle` (`_thumbs` es un export para tests), `no-control-regex` (se limpian
  caracteres de control a propósito), `no-array-sort`/`no-array-reverse` y `no-new-array` (ordenar arrays locales y reservar memoria
  de antemano es intencionado). Se dejan como métrica `consistent-function-scoping` y `no-shadow`.
- **Resultado:** de 235 avisos y 54 errores a **0 errores** y 0 variables sin usar: 114 `import` sobrantes (restos de las extracciones),
  firmas de etapas que recibían parámetros que no usan (ahora cada función recibe solo lo que usa), código muerto (`spoken`) y un patrón
  repetido 4 veces en el panel convertido en `toggleIn(set, valor, activo)`.
- **Una corrección automática de oxlint era incorrecta** (`[...buf.slice(-38)].map` → `buf.slice(-38).map`: `buf` es un string); `tsc`
  la detectó, se revirtió y se documentó en la línea.
- **Hallazgo en los tests:** `apps/workers/test/data-scenes.test.ts` usaba cachés en disco con rutas fijas (`/tmp/cms-ds-*`) que
  sobrevivían entre ejecuciones; las pruebas podían pasar con datos de otra ejecución sin usar su `fetch` simulado. Ahora cada ejecución
  usa una carpeta nueva, y el test de cultura comprueba lo que promete su nombre (sí consulta MusicBrainz en cultura, no fuera).
- Suite completa: 142 ficheros, 1302 OK, 3 omitidas; `tsc` OK; 337 planes y foto del panel idénticos.

## V-316 — Reutilización: utilidades duplicadas consolidadas

- **Medido** con un detector de cuerpos de función idénticos (tras quitar comentarios y espacios) en el código de producción: 28 cuerpos
  duplicados y **79 copias sobrantes** (quitar tildes: 27 copias en 15 paquetes; escapar para RegExp: 11; `r3`: 6…). Ahora: 17 y **26**.
- **`@cms/domain/text` y `@cms/domain/num`** (subrutas sin dependencias: no arrastran zod): `fold`, `escapeRegExp`, `wordCount`,
  `squash`, `squashLower`, `round3`. 54 copias sustituidas en 13 paquetes, conservando el nombre local (`import { fold as strip }`) para no
  tocar las llamadas; cada paquete declara la dependencia. No se fusionaron variantes con distinto resultado (`+n.toFixed(3)` frente a
  `Math.round(x * 1000) / 1000`).
- **Render:** `tw` y `pulse` viven en `renderer/src/tween.ts` (estaban copiados en conceptos y dossier); la portada usa `grad`/`circ` de
  `paint`. **API:** una sola `safeEq` (comparación en tiempo constante) en `safe-eq.ts`, que usan servidor, panel y editor (había tres).
- 337 planes idénticos; suite completa 142 ficheros, 1302 OK; `tsc`, oxfmt y oxlint (0 errores, 0 variables sin usar) OK.
- **Queda:** 26 copias con matices (p. ej. `getJson` en 4 variantes con distinto manejo de errores, el detector de intención con distinta
  constante `INTENT`): consolidarlas cambia comportamiento y se hará con pruebas específicas.

## V-317 — Convenciones de código: guía, trinquete y auditoría

- **Guía** `docs/CONVENTIONS.md`. **Trinquete** `tests/conventions.test.ts` + `tests/conventions-baseline.json`: oxlint cuenta por regla
  (tamaño de ficheros y funciones, parámetros, anidamiento, complejidad, ternarios anidados, `any`…) y el test falla si alguna cifra sube.
  `eqeqeq` y `no-var` como error (0 infracciones); `prefer-const` (9) e `import type` (17) pasan a error tras su corrección automática.
- **Auditoría independiente** (subagente, solo lectura, script con la API de TypeScript 6; 4 resultados comprobados a mano): 357 ficheros
  y 4802 funciones de producción; 45 ficheros > 300 líneas, 153 funciones > 80 (máx. `devSession`, 792), 28 con > 5 parámetros, 14 con
  anidamiento > 4, 1 tipo fuera de PascalCase (`Layout_`), 0 ficheros fuera de convención, 69 % de exportaciones de índices sin JSDoc,
  14 `any` y 10 `as unknown as`. Concuerda con oxlint (150 funciones > 80 sin tests ni herramientas).
- `.claude/worktrees/` (copias de trabajo de subagentes) fuera de git, oxfmt y oxlint.

## V-318 — Integración de las ramas de los subagentes y reglas de convención como error

- **Cuatro ramas** hechas en copias de trabajo aisladas (`.claude/worktrees/`) y fusionadas tras comprobarlas aquí:
  - **Panel** (`features/sources/`, `accounts/`, `publishing/`, `shared/`).
  - **CLI**: `main.ts` pasa de 898 a 65 líneas y `dev.ts` de 829 a 34; las órdenes quedan en un mapa `COMMANDS` de 37 entradas.
  - **Worker de render**: `renderHandler` pasa de ~730 a 57 líneas, repartido en tareas que devuelven su resultado.
  - **Gigantes del renderer**: `patternCandles` (540 líneas) en un registro de 39 constructores; `conceptScene` (410) en capas;
    `realShape` en estrategias; `hook` (350), `tickerScene` (240) y `buildScenes` (620) en bloques y en un registro de layouts.
- **Comprobado de forma independiente tras cada fusión:**
  - **Planes y suite:** 337 planes nativos idénticos y suite completa en verde (143 ficheros, 1303 OK, 3 omitidas); `tsc`, oxfmt y
    oxlint sin errores.
  - **CLI:** la ayuda es idéntica byte a byte a la de antes.
  - **Panel:** la foto de 21 vistas es idéntica a la del código original.
  - **Gancho, ticker y conceptos:** repetí las pruebas temporales del subagente con mis cambios. El gancho y el ticker dan lo mismo
    que las copias originales; `patternCandles`, `realShape` y `conceptScene` salen byte a byte iguales (22 MB).
- **El trinquete funcionó.** Las ramas partían de una base anterior a él y detectó cada cifra que subía:
  - `max-params`: 28 → 29 (panel) y 28 → 34 (renderer).
  - `consistent-type-imports` +2 y `no-explicit-any` +1 (CLI y worker).
  - **Cómo se corrigieron:**
    - Opciones con nombre: `wizardBody({ … })`.
    - Tramo temporal como objeto (`Span = { a, b }`) y contexto del gancho (`HookCtx`).
    - `dashedLine` sin los dos argumentos que siempre valían lo mismo.
    - `import type` en lugar de valores usados solo como tipo, y tipo de retorno inferido en lugar de `any`.
- **`prefer-const` y `consistent-type-imports` pasan a error con 0 infracciones:**
  - Corrección automática: 7 casos.
  - A mano: 14 `import("…").T` convertidos en `import type`.
  - Excepciones: un `let` asignado dentro de un cierre, documentado en la línea; en tests se admite `typeof import()` en `vi.mock`.
  - Referencia del trinquete: `complexity` 95 → 87, `max-lines` 40 → 30, `max-lines-per-function` 150 → 137, `max-depth` 35 → 29,
    `no-shadow` 80 → 74, `consistent-function-scoping` 226 → 212, `no-nested-ternary` 234 → 230.
- **Diferencia menor aceptada:** `artMs` (métrica de tiempo de las ilustraciones de HyperFrames) vale exactamente 0 cuando no hay
  ilustraciones. Antes medía ~0–1 ms de una promesa ya resuelta. No afecta al vídeo.
- **NOT_RUN:**
  - Sesión interactiva `dev` del CLI y órdenes que llaman a servicios externos (solo se comparó la ayuda y lo cubierto por tests).
  - Render real de HyperFrames y TTS. `buildScenes` no pasa por los planes de referencia; lo cubre la comparación HTML del subagente
    con entradas sintéticas (2 formatos × 6 estados de ánimo × 4 transiciones × 15 layouts × 3 variantes, 8,1 MB idénticos).
- **Revisión independiente (Opus, solo lectura):** sin cambios de comportamiento, de seguridad ni de capas.
  - **Prueba diferencial:** comparó 8fb1d91 con el código actual en 3431 casos (conceptos, patrones con claves raras como
    `__proto__`, dossier, `buildNativePlan` y `buildProject` de HyperFrames) y salieron 0 diferencias.
  - **Worker, CLI y panel:** revisados a mano contra el original. El orden de efectos, las protecciones SSRF y de rutas, y el estado
    compartido se conservan.
  - **Único hallazgo:** `tests/admin-architecture.test.ts` no veía `export … from` ni `import()`. Corregido; un reexporte y un
    `import()` inyectados entre secciones ahora hacen fallar el test.

## V-319 — Portadas y subtítulos legibles en cualquier fotograma (a partir de las estadísticas del canal)

- **Origen:** en la cuadrícula de Shorts del canal, las miniaturas que elige YouTube son fotogramas del vídeo y mostraban
  subtítulos a medias («pierde un 19,3 por»), palabras repetidas («Envolvente / Envolvente») y una portada «desvaída».
  La miniatura que sube el publicador solo se aplica si se elige en el panel; la que se ve en la cuadrícula de Shorts es
  un fotograma.
- **Reproducido con el código actual antes de cambiar nada:**
  - **Portada desvaída:** el fotograma de 2,9 s de una portada «Precios de la ram» es idéntico a esa miniatura. Es el
    fundido de salida de 0,5 s, que mezcla portada y escena.
  - **Palabra repetida:** `keyWords` daba dos veces «Envolvente», y la segunda contaba como nombre propio por la
    mayúscula.
  - **Subtítulo a medias:**
    - Las pastillas oscuras de las miniaturas antiguas eran de una versión anterior. El motor actual muestra el trozo
      entero.
    - Pero sí pasaba en el código actual: el primer trozo de una frase larga suena bajo la portada y lo primero que se
      leía era «cubre por completo el de la vela roja anterior.».
    - El troceo cortaba en «cae por | debajo», «la Reserva | Federal» y «766.000 millones | de euros».
- **Cambios:**
  - **Palabras principales:** una palabra repetida ocupa un solo golpe y cuenta donde aparece primero. «explicado»,
    «fácil», «qué» y «cómo» no son principales.
  - **Titular bajo las principales:** si las principales abren el titular, debajo va solo el resto («Precios» / «de la
    ram»).
  - **Salida de la portada:** 0,2 s.
  - **Troceo:**
    - No corta tras una palabra débil o una cifra, ni antes de «de», ni dentro de un nombre propio.
    - Prefiere cortar antes de una conjunción.
    - El reparto de reserva retrocede al último corte válido.
  - **Trozo oculto bajo la portada:** si suena entero tapado y su frase sigue, se une al siguiente, en noticias y en
    dossier.
- **Evidencia:**
  - **Fotogramas renderizados:**
    - «Envolvente alcista» / «y Envolvente bajista: explicado fácil».
    - «Precios» / «de la ram».
    - A los 3,2 s, la frase completa.
  - **Comparación de planes completos antes y después** (7 titulares, con y sin apertura): las diferencias están solo
    dentro del grupo de la portada. Fuera de él solo cambia la ruta del repositorio, distinta en la copia de comparación.
  - **Tests nuevos:** palabras principales sin repetir, resto del titular, salida de 0,2 s, cortes prohibidos con el
    texto íntegro y unión del trozo oculto.
  - **Suite completa:** 143 ficheros, 1307 OK y 3 omitidas. `tsc`, oxfmt, oxlint y el trinquete pasan.
  - Vídeo de prueba enviado por Telegram (voz de Edge TTS real, 18,8 s).
- **NOT_RUN / pendiente:**
  - No se puede elegir qué fotograma usa YouTube como miniatura de un Short. Lo que se ha reducido es la probabilidad de
    que ese fotograma sea malo.
  - **Primer fotograma incompleto** (no tocado, cambia el diseño del gancho):
    - En el dossier, el primer fotograma muestra el contador a medias («×42») y el titular sin la cifra final.
    - En la portada de noticias, a 0 s solo se ve la primera palabra principal.

## V-320 — Primer fotograma completo (gancho del dossier y portada de noticias)

- **Motivo:** el primer fotograma lo usan las plataformas como miniatura y es lo primero que ve quien pasa el dedo. Estaba a medio montar: el contador del dossier arrancaba en «×1» y la portada de noticias mostraba solo la primera palabra a 0 s.
- **Cambio:** la composición final está en pantalla desde el instante 0 y la animación solo añade golpes de escala encima.
  - **Dossier:** la cifra final desde 0 s, sin cuenta; kicker, titular, frase y gráfico visibles; el golpe y el destello llegan a los 0,3 s.
  - **Noticias:** las dos palabras principales y el titular entero visibles a 0 s.
- **Evidencia:**
  - **Fotogramas renderizados:** dossier de ASML a 0, 0,3, 1 y 3 s, y portada «Precios / de la ram» a 0 s.
  - **Tests:** ninguna pieza del gancho nace invisible, y la cifra es ×136 desde el primer fotograma. Los dos tests que fijaban el comportamiento antiguo se actualizaron.
  - **Suite completa:** 143 ficheros, 1308 OK, 3 omitidas. `tsc`, oxfmt, oxlint y el trinquete pasan.
- **NOT_RUN:** la cinta de cotizaciones sigue arriba, en la zona que tapa el menú «•••» de la plataforma, sin moverla.

## V-321 — Curso de bolsa: un vídeo horizontal por nivel, con capítulos de YouTube

- **Motivo:** pedido de recopilar los tutoriales de bolsa en vídeos normales (no Shorts) con sus partes en la barra de progreso. Los Shorts originales no están en el contenedor ni se pueden bajar del canal: se **recrean** desde el catálogo (39 conceptos, 5 niveles).
- **Cambio:**
  - `scripts/course/level-video.mts`: guion por concepto a partir de `concept-specs` (sin cifras de mercado), voz Edge TTS, plantilla `news-horizontal` y capítulos con el instante real en que la voz empieza cada concepto.
  - Escena de concepto en zonas planas (`isWide`): gráfico recogido, título escalado por el alto y rótulo «ILUSTRACIÓN» a la derecha; el vertical no cambia.
- **Evidencia (ejecutado):** 5 vídeos 1920×1080: nivel 1 (3 conceptos, 2:01), 2 (6, 3:30), 3 (13, 7:20), 4 (15, 8:25), 5 (2, 1:26). Capítulos válidos para YouTube (empiezan en 0:00, ≥ 3, cada uno ≥ 10 s). Fotogramas revisados a mano; los 5 enviados a Telegram (los de 52 y 62 MB, recomprimidos para el límite de 50 MB).
- **Seguimiento (proporción y color):** en zona plana el gráfico ya no se estira (relación ancho/alto ≤ 3:1, centrado; test) y el escenario horizontal pasa a 560 px de alto. Paleta nueva `terminal` (fondo casi negro, ámbar de terminal, velas verde azulado `#26a69a` y rojo `#ef5350`, convención de Wall Street) para el curso. Los 5 vídeos se renderizaron de nuevo y se reenviaron; capítulos idénticos.
- **Lupa y proporciones (V-321b):** en zona plana, 26 de los 39 conceptos (los que tienen vela o zona clave: velas, figuras, rotura, gap, retroceso, cruce de medias, stop loss, volumen) muestran una lupa a la derecha con la región ampliada y una línea que la une al anillo del gráfico. El gráfico sigue siendo de proporción real (≤ 2,4:1), con mechas y trazos proporcionales al cuerpo de la vela. El resto de conceptos (tendencias, medias, osciladores…) no tiene lupa. Fotogramas revisados: martillo, envolvente bajista, doble suelo y RSI. Vertical sin cambios (todo va tras `isWide`).
- **Lupa en dos tiempos y mueca del narrador (V-321c):** el gráfico sale primero a casi todo el ancho de la escena (velas con ancho acotado al alto, sin ensancharse); al llegar la lupa se encoge (misma proporción) y se corre a la mitad izquierda, y ~1,2 s después del anillo aparece la lupa a la derecha con su línea de unión. En un tutorial, cada vez que la voz dice «ojo» el «?» se agranda, se ladea, entorna los ojos y frunce el ceño ~1,1 s (solo con `tutorial`, así que las noticias no cambian). Fotogramas revisados: Rotura (gráfico entero → mitad + lupa → mueca en «Ojo»).
- **Miniaturas del curso (V-321d):** `scripts/course/thumbs.mts` genera 5 portadas «bold» 1280×720 (paleta terminal, una idea por nivel, sin personajes) con un fotograma recortado del propio vídeo como fondo; JPEG ≤ 2 MB (≈ 130 KB). Revisadas a ojo y enviadas a Telegram. Textos de banner y descripción en `docs/CANAL.md`. Banner 2560×1440 (con dos «?» del narrador que sustituyen a ¿ y ? del título: el ladeado con mueca al inicio y el normal al final; revisado recortando la franja segura) con `scripts/course/banner.mts` (texto dentro de la franja segura 1546×423). Logo 800×800 (`scripts/course/avatar.mts`): el «?» del narrador con la mueca de «ojo» y una versión normal. NOT_RUN: subir miniaturas, banner y logo a YouTube (`thumbnails/set`) y medir su efecto.
- **NOT_RUN:** subida real a YouTube (el publicador no añade aún los capítulos a la descripción); ver el vídeo reproducido en YouTube; voz revisada de principio a fin.

### V-321e · Short de bolsa «Zero to One» (stop loss, gancho polémico)

- **Qué:** `scripts/course/short.mts` genera un Short vertical 1080×1920 de ≈40 s (96 palabras, voz Edge `es-ES-AlvaroNeural`): gancho contrario («Si compras sin saber dónde vas a salir, no inviertes. Apuestas.»), un solo concepto (stop loss, texto de `concept-specs`, sin cifras de mercado) y cierre con pregunta para comentar y aviso de que no es asesoramiento financiero. `HOOK`, `CLOSE` y `TITLE` cambian los textos.
- **Observado:** render correcto; cuatro fotogramas revisados a ojo. La mitad inferior queda vacía.
- **NOT_RUN:** escuchar la voz entera, subirlo a YouTube y medir comentarios o retención.

### V-321f · Dos Shorts polémicos con cifras contrastadas en web

- **Qué:** con `scripts/course/short.mts` (`CONCEPT`, `HOOK`, `CLOSE`, `TITLE`): (1) «¿Comprar y mantener es seguro?» y (2) «CFD: lo que dice el regulador», ≈42 s, vertical, con pregunta final para comentar y aviso de que no es asesoramiento financiero.
- **Fuentes consultadas (búsqueda web, fuentes secundarias en el punto 1):** S&P 500, caída de ≈56,8 % en precio entre oct. 2007 y mar. 2009 y máximo recuperado en 2013 (DQYDJ y reportajes que citan datos de precio; con dividendos, ≈49 % y 2012); ESMA: entre el 74 % y el 89 % de las cuentas minoristas pierden dinero con CFD (análisis de autoridades nacionales de la intervención de 2018, repetido en sus avisos de riesgo).
- **Límites:** las cifras dependen de cómo se mide (precio o con dividendos; datos de 2018 para los CFD); no se contrastó con las páginas primarias de S&P ni con el texto actual de ESMA. Descartado por no encontrar fuente: «el 90 % de los consejos son publicidad».
- **NOT_RUN:** escuchar las voces enteras, subir los vídeos, medir comentarios.

### V-321g · Short de finfluencers (CNMV)

- **Qué:** Short vertical de 47 s («¿Finfluencers o asesores sin permiso?») hecho con `scripts/course/short.mts`. Afirmación: la CNMV revisó cerca de 100 perfiles y un 10 % incumplía la normativa o podría estar asesorando sin autorización; decir en redes qué comprar o vender puede ser una recomendación de inversión.
- **Contrastado:** el texto de la noticia (Ara) se descargó y contiene esa cifra y la advertencia de posibles sanciones; la guía de la CNMV sobre recomendaciones en redes aparece en el resumen de Cuatrecasas. No se leyó la nota de la propia CNMV ni se fijó la fecha de la revisión.
- **Criterio:** no se nombra a ninguna persona ni cuenta; la afirmación va en condicional («podría»), igual que la fuente. Se descartó citar a la OCU («abrumadora mayoría») por ser investigación propia sin detalle.
- **NOT_RUN:** escuchar la voz entera, subirlo, medir comentarios. El gráfico de volumen es solo ilustración.

### V-321h · Short con la serie real del S&P 500

- **Qué:** `scripts/course/short-market.mts` hace un Short vertical (29 s) con la serie REAL del S&P 500 (66 cierres mensuales de Yahoo Finance, oct. 2007 – mar. 2013) como gráfico único durante todo el vídeo (cambio mínimo en `scene-specs.ts`: con `market` + `tutorial` y sin conceptos solo queda la escena de gráfico).
- **Observado:** pico mensual 1549,38 (oct. 2007), mínimo 735,09 (feb. 2009) = −52,6 % en cierres mensuales (el −57 % de los medios es en cierres diarios, por eso el vídeo dice «más de la mitad»); primer cierre mensual por encima del pico: mar. 2013 (1569,19). Fotogramas revisados a ojo.
- **Límites:** la escena rotula las fechas con día 28 (aproximación al cierre de mes: el día exacto no se descargó) y el número grande es el último cierre (1569) junto al chip −52,6 %. No se leyó la nota oficial del índice.
- **NOT_RUN:** escuchar la voz, subirlo, y los Shorts de CFD y CNMV con datos reales.

### V-321i · Shorts de CFD y finfluencers con barras de porcentajes

- **Qué:** `scripts/course/short-market.mts` con `BARS` (una `IndicatorScene`) deja las barras como única escena durante todo el vídeo (`scene-specs.ts`: con `indicator` + `tutorial` y sin conceptos solo queda la escena de barras). CFD: barras 74 % y 89 % (ESMA, intervención de 2018). Finfluencers: 10 % «señalados» y 90 % «resto» de cerca de 100 perfiles (CNMV; el 90 % es el complemento aritmético, no una cifra publicada).
- **Observado:** fotogramas revisados a ojo (rótulos en una línea, subtítulos del guion correcto). El número grande muestra solo el primer valor (74 % / 10 %).
- **Límites:** no se usan logotipos (marcas de terceros); la fuente va en rótulo de texto. Cifras de CFD de 2018 y de finfluencers sin fecha comprobada.
- **NOT_RUN:** escuchar las voces, subirlos, medir comentarios.

### V-321j · Dinamismo en los Shorts de datos (cámara por frase)

- **Qué:** `short-market.mts` añade al plan una cámara que, en cada frase del guion (inicio sacado de los tiempos de la voz), se acerca al punto de interés (mínimo, recuperación, barra) con escala, desplazamiento horizontal y una subida vertical limitada para no pisar título ni subtítulos; el último plano se abre. Los focos están definidos por tipo de escena (`BEATS` los sustituye).
- **Observado:** fotogramas revisados a ojo en S&P 500, CFD y finfluencers: la cámara cambia de encuadre entre frases y no se corta texto con los focos finales (en una primera prueba, con zoom mayor, se cortaban rótulos de las barras: se redujo).
- **Límites:** es un movimiento de cámara sobre la escena de datos; los elementos internos (barras, línea) siguen con su animación de entrada y no reaccionan a cada frase. Foco de la serie fijado a mano. No se vio el movimiento en reproducción continua.
- **NOT_RUN:** escuchar las voces, subir los vídeos.

### V-321k · Reacción de los elementos a la voz en los Shorts de datos

- **Qué:** `short-market.mts` añade, en el instante en que la voz empieza la frase que los nombra, un destello sobre la barra (barras) o una onda sobre el punto (mínimo y recuperación del S&P 500). Los objetivos se localizan en el plan por forma y tamaño y se eligen con `REACT` (lista de objetivos por frase).
- **Observado:** fotogramas justo después del inicio de la frase: onda sobre el mínimo (feb. 2009) y sobre el punto final (mar. 2013); destello sobre las barras de CFD y sobre «Señalados» en finfluencers. Un primer intento no añadía nada (comparación exacta de tamaños con decimales) y se corrigió con tolerancia.
- **Límites:** los objetivos se reconocen por geometría del plan actual (si cambia el diseño de la escena, hay que revisarlos); no se vio el movimiento en reproducción continua.
- **NOT_RUN:** escuchar las voces, subir los vídeos.

### V-321l · Short de cotización de Roblox (RBLX)

- **Qué:** Short vertical de ≈30 s con la serie REAL de RBLX (90 cierres diarios de Yahoo Finance obtenidos con `fetchChart` de `@cms/market`, 5-ago-2026 → 11-dic-2026) con `short-market.mts` (`MARKET` = JSON de la serie). Observado: 36,19 → 71,58 USD (+97,79 %), mínimo 35,54 el 12-ago, máximo 71,58 el 11-dic.
- **Criterio:** el guion solo dice cuánto sube («el gráfico dice cuánto sube, no por qué»): no se buscó ni se afirma ninguna causa de la subida. Cifras redondeadas en la voz («unos 36», «unos 72», «cerca del 98 por ciento»).
- **Límites:** fotogramas revisados a ojo; una onda del plano aparece un poco antes de lo previsto; no se escuchó la voz.
- **NOT_RUN:** escuchar la voz, subirlo, buscar el motivo de la subida.

### V-321m · Gancho «Zero to One» en el guion de «Tema» y «BOLSA: Analizar TEMA»

- **Qué:** `TOPIC_VERIFY_SYSTEM` (`packages/ai/src/topicverify.ts`), que escribe el guion de los vídeos de la fuente «Tema», pide ahora que la primera frase (≤ 14 palabras, sin saludos) sea una afirmación que contradiga lo que el público da por hecho y que sostengan los datos corroborados; si ninguno la sostiene, abre con el dato corroborado más llamativo; nunca se inventa una tesis. El resto del guion no cambia.
- **Observado:** `tsc`, tests de `packages/ai` y de `apps/api/test/topic.test.ts` pasan; test nuevo que fija esas tres condiciones del prompt.
- **NOT_RUN:** probarlo con el modelo local real (la calidad del gancho depende del modelo) y confirmar en el panel que «BOLSA: Analizar TEMA» pasa por este mismo prompt (se infiere del código, no se ejecutó); tampoco se tocó el gancho visual del dossier ni el de los tutoriales.

### V-321n · Palabra remarcada de la apertura según la tesis del gancho

- **Qué:** `thesisHighlight(title, script)` (`packages/renderer/src/cover.ts`) elige para la portada de apertura la palabra del titular que también está en la primera frase del guion: primero una negación o palabra de contraste («no», «nunca», «mito», «riesgo»…), después una cifra. Sin coincidencia, la portada usa su palabra clave automática de siempre. `prepareOpener` (`apps/workers/src/render/tasks/opener.ts`) la pasa como `highlight`. Solo afecta a la portada generada para la apertura; una portada elegida en el panel no cambia.
- **Observado:** 4 tests nuevos (negación, cifra, palabra solo en el titular o en otra frase, sin coincidencia); `tsc` y tests de renderer y workers pasan. Las animaciones del inicio (gancho cinético, zoom, sonido) no se tocaron.
- **NOT_RUN:** ver la portada resultante en un vídeo real de «Tema» o «BOLSA: Analizar TEMA» con el modelo local.

### V-321o · «BOLSA: Analizar tema» en deportes y aperturas encadenadas

- **Caso real (vídeo del usuario, «ROBLOX vs GTA6», 66,8 s, 1080×1920):** insignia «DEPORTES» en la portada; cuatro arranques seguidos (portada con titular → «REPASO · 2026 / GTA 6 / comparativa» → título con «+11 %» → tarjeta «EN CORTO»); el guion abría con otra tesis («subió un 53 %») distinta de la cifra gigante («+11 %»), añadía «¿Qué pasó?» + una segunda apertura y cerraba repitiendo las mismas cifras («Tres números…»).
- **Cambios:** (1) `handlers.ts`: si el análisis lleva dossier, la categoría es siempre `economy` (el modelo lo clasificó como deportes). (2) `contrastPrompt` (`packages/ai/src/index.ts`) añade al informe verificado las reglas de apertura y cierre: primera frase ≤ 14 palabras con tesis contraria apoyada en «El mayor movimiento en un día» (la cifra que se ve en pantalla), sin segunda apertura y un único cierre sin resumen repetido. Test nuevo.
- **Observado en el código:** `70ff474` (10-dic-2026) ya quita la portada cuando el dossier tiene cifra de gancho («con gancho NO hay portada»); el vídeo del usuario muestra portada Y gancho a la vez, así que probablemente se renderizó con un repositorio anterior a ese commit (hay que hacer `git pull`). No se reprodujo el render completo del dossier aquí.
- **NOT_RUN:** regenerar «ROBLOX vs GTA6» con el modelo local tras actualizar; la tarjeta «EN CORTO» (narración literal en pantalla durante tramos largos) se dejó como está.

### V-321p · Gancho «Zero to One» en los vídeos de noticias normales

- **Qué:** los dos prompts que escriben el guion de los vídeos de noticias (`packages/ai/src/fast.ts` y el editor de `packages/ai/src/index.ts`) añaden el criterio: si el artículo lo sostiene con un dato, la primera frase contradice lo que el público da por hecho; si no, abre con el dato más llamativo; una sola apertura. Se exportan como `FAST_SYSTEM` y `EDITOR_SYSTEM` para el test.
- **Observado:** `tsc`, tests de `packages/ai` (test nuevo) y trinquete pasan.
- **NOT_RUN:** generar un vídeo de noticia real con el modelo local. En Docker hace falta reconstruir la imagen (`up -d --build`) para que se aplique.

### V-321q · Una sola intro en el vídeo normal (sin miniatura delante del titular)

- **Caso:** «BOLSA: Analizar tema» sin datos de mercado cae al vídeo normal, que abría con DOS intros seguidas: la miniatura atravesada por la cámara (`RENDER_OPENER`, ≈ 1 s) y el titular animado (≈ 3 s) con el mismo título.
- **Cambio (decisión del usuario: queda el titular animado):** `RENDER_OPENER` pasa a `false` por defecto en `packages/config`, `docker.env.example` y `docker-compose.full.yml`; `docs/NATIVE.md` lo explica. Con `true` vuelve la miniatura. El dossier con cifra de gancho ya no usaba portada (V-321o).
- **Observado:** `tsc`, tests de config y workers pasan. Un `docker.env` existente con `RENDER_OPENER=true` mantiene la miniatura: hay que cambiarlo a mano.
- **NOT_RUN:** render real de un vídeo normal tras el cambio.

### V-321r · Firma final del canal (la «guinda» de motion graphics)

- **Qué:** `withSting` (`packages/renderer/src/brand/sting.ts`) añade a TODOS los planes nativos (noticias, Tema, dossier, tutorial) 1,2 s tras el final: fondo oscuro, el «?» del narrador entra con la mueca (golpe `back.out`), se endereza a los 0,5 s y aparece el nombre del canal (`CHANNEL_BRAND`) debajo, con un «pop». La barra de progreso sigue encima y llega al último fotograma. `sting: false` la quita; sin `viral.sfx` no suena. El «?» vive ahora en `packages/renderer/src/brand/mascot.ts` (los scripts del logo y el banner lo reexportan). Idea de referencia: el artículo de Domestika sobre motion graphics (el movimiento para destacar y hacer memorable el logo).
- **Observado:** render del Short del S&P 500: vídeo de 31,2 s (antes 30,0); fotogramas a 30,0 / 30,3 / 30,6 / 31,0 s: mueca → enderezado → el nombre del canal. Tests del renderer (2 nuevos), workers y trinquete pasan.
- **NOT_RUN:** render desde el panel con Docker reconstruido; HyperFrames no lleva firma (solo motor nativo).

### V-321s · Palabra clave cinética en los subtítulos

- **Qué:** en cada subtítulo, la primera cifra (o, sin cifra, la primera palabra de tesis: «no», «nunca», «cae», «riesgo»…) va marcada (`k: 1`, `packages/renderer/src/native/domain/caption-key.ts`) y `cms-render` (`draw.rs`, nodo `words`) la hace crecer hasta ×1,28 y volver durante 0,45 s desde que se dice, centrada en sí misma y en el color de acento. Una sola por subtítulo. Aplica a noticias, Tema, tutorial y dossier. Las palabras de tesis las comparte la portada (`THESIS_WORDS`).
- **Observado:** Short de Roblox: «36» y «72» crecen al decirse (fotogramas a 5,08 s y 7,55 s); «98» no, porque comparte subtítulo con «72». `cargo test` (33), tests del renderer (test nuevo) y trinquete pasan.
- **Límites:** a ×1,28 la palabra roza a sus vecinas en el pico; sin plan de HyperFrames. NOT_RUN: render desde el panel con la imagen de Docker reconstruida (el binario se compila dentro de la imagen).

### V-321t · Demo de motion graphics con Rust → Wasm + WebGL2 + Canvas 2D

- **Qué:** `tools/motion-webgl/` (motor `no_std` de 8,1 KB en Wasm que genera la geometría de cada fotograma; WebGL2 la dibuja; Canvas 2D pinta el texto). Recrea el Short de Roblox (serie real de RBLX, 90 cierres de Yahoo Finance pasados al construir, no guardados en el repo): línea que se dibuja, cámara al mínimo y al último cierre con ondas, subtítulos con «36», «72» y «no» que golpean, y la firma final del «?».
- **Observado:** `rustup target add wasm32-unknown-unknown` y compilación correctas; abierta en Chromium headless (WebGL2 por SwiftShader) sin errores de consola; fotogramas a 1,0 / 3,0 / 5,0 / 7,75 / 8,75 / 9,5 s revisados.
- **Límites:** demo en el navegador, no integrada: los MP4 siguen saliendo de `cms-render` (CPU, tiny-skia). Usarla para producir vídeo exigiría capturar el canvas (navegador sin cabeza o `wgpu`/OpenGL fuera de pantalla). Sin pruebas en un navegador real del usuario ni en GPU real.

### V-321u · Sección «WebGL (creativo)» del panel

- **Qué:** idea → el modelo escribe una página HTML con WebGL2/Canvas 2D (`generateWebglScene`, contrato `__render(t)`/`__duration`) → historial de 40 prompts (reutilizar, iterar, borrar) en `settings` → vista previa en `iframe` aislado (`/webgl-frame/:id`, firmado, CSP `sandbox allow-scripts; connect-src 'none'`) → «Grabar vídeo» con puppeteer-core sin red (`captureWebgl`) → MP4 por enlace firmado (`/webgl-media/:id.mp4`). Excepción a la regla «la IA no escribe código que se ejecute», decidida por el propietario y documentada en `docs/WEBGL.md` y `CLAUDE.md`.
- **Observado:** servidor real con base de pruebas: la sección se abre, lista el historial, la vista previa anima la página y el navegador BLOQUEA su `fetch` a un dominio externo (error de CSP en consola); grabación vía API: estado `running → done`, MP4 1080×1920 de 4,0 s servido con su enlace firmado (200, video/mp4). Tests: `apps/api/test/webgl.test.ts` (generar, historial, vista firmada con CSP, firma falsa → 403, iterar con la versión anterior, borrar, validaciones) y extracción del HTML en `packages/ai`.
- **NOT_RUN:** generación con un modelo local real (calidad del código que escriba); grabación dentro de la imagen Docker con `HYPERFRAMES=true`.

### V-321v · WebGL: autocorrección de errores del código del modelo

- **Caso real del usuario:** la escena generada (árbol, rata, manzana) se quedaba en el primer fotograma por `ReferenceError: ratX is not defined` dentro de `__render`.
- **Qué:** `probeWebgl` (`packages/renderer/src/webgl-capture.ts`) carga la página en el navegador aislado, comprueba el contrato y dibuja 3 instantes; al generar, si hay errores, el modelo recibe el mensaje y su HTML anterior para corregirlo (hasta 2 rondas; `repairs` y `errors` en la respuesta). Sin navegador (`HYPERFRAMES=false` y sin `CHROME_PATH`) no se prueba. Además, la vista previa avisa al panel de sus errores (`postMessage` desde el iframe; el panel solo acepta mensajes de SU iframe) y aparece «Pedir al modelo que corrija el error».
- **Observado:** `probeWebgl` real: página válida → `[]`; con `ratX` sin declarar → `["ReferenceError: ratX is not defined"]`. Panel real con esa página: el botón aparece y el estado muestra el error. Test de API con modelo simulado: 1 corrección, el segundo prompt lleva el error y el HTML anterior.
- **NOT_RUN:** autocorrección con el modelo local real (si sabe arreglar su propio código).

### V-321w · WebGL: reglas de programación en el prompt y progreso en streaming

- **Qué:** (1) `WEBGL_SYSTEM` añade 7 reglas de programación («use strict», toda variable declarada antes de usarse, animación calculada a partir de t sin acumular estado, sin temporizadores, comprobación de WebGL y shaders con alternativa en Canvas 2D…) y una PLANTILLA completa que el modelo rellena (ids, contrato, bucle y ayudas `clamp/lerp/ease/seg/mascot` ya escritas); temperatura 0,55 y contexto ≥ 16 384. (2) `chatStream` (`packages/ai/src/llm-stream.ts`): Ollama NDJSON y llama-server SSE con progreso (fase, TTFT, tokens, tok/s, duración, TTL = `keep_alive` de 30 min en Ollama). (3) `POST /v1/admin/webgl/generate?stream=1` emite eventos SSE (modelo → prueba → corrección n → done/error); el panel enseña una tarjeta de carga con barra y métricas en vivo.
- **Observado:** la plantilla del prompt, rellenada con una línea, pasa `probeWebgl` sin errores. Panel real con un Ollama simulado que responde en streaming: «Esperando el primer token…» → TTFT 1,5 s, 16 tokens, 17,6 tok/s, 2,4 s, TTL 30 min → «Lista · 109 tokens a 40 tok/s» y la escena animada. Tests: `chatStream` (NDJSON y SSE) y la ruta SSE.
- **De paso:** `apps/workers/test/e2e.test.ts` seguía esperando la miniatura de apertura; se actualizó a la intro única (V-321q). Suite completa: 1324 pasan; `phases.test.ts` (tiempos con renders en paralelo) falló una vez y pasa solo.
- **NOT_RUN:** si el modelo local real comete menos errores con las reglas y la plantilla; streaming contra Atomic Chat / llama-server real.

### V-321x · WebGL: vídeos creados en tarjetas, voz en off / voces de personajes, efectos sin música y publicación

- **Qué:** columna derecha «Vídeos creados» (tarjetas: vídeo, título, duración, sonido; abrir escena, descargar, «Publicar en redes» → «Vídeos»). El modelo declara `window.__audio` (frases con instante y quién habla; efectos whoosh/pop/hit) y `window.__meta`; al grabar se elige voz (narrador, personajes o ninguna) y efectos. `addSound` (Edge TTS por línea, voz por personaje estable) + `mixWebglAudio` (FFmpeg: voces y efectos con `adelay`, sin música). `importExternalVideo` crea un artículo RENDERED con su análisis, guion y vídeo (sin encolar el pipeline). Código repartido en `admin-webgl{,-store,-record,-audio}.ts` y `features/webgl{,-stream}.js`.
- **Observado:** servidor real con un Ollama simulado (escena con 2 frases y 2 efectos): grabación con «voces de personajes» → MP4 8 s con pista de audio; volumen medio −24 dB (narrador, 0–2,6 s), −66 dB (silencio), −27 dB (personaje, 4,2–6 s). «Publicar en redes» → artículo RENDERED que se abre en «Vídeos» con su título, texto y la tarjeta «Publicar en tus cuentas». Captura del panel con las tres columnas. Tests: API (paso a Vídeos idempotente, 404 sin vídeo, 400 con opciones inválidas), voz por personaje, guion de sonido (rechaza efectos fuera de catálogo), mezcla FFmpeg real (pista de audio sí/no).
- **NOT_RUN:** publicación real en una red desde un vídeo WebGL; que el modelo local escriba buenos guiones de sonido; escucha completa de las voces.

### V-321y · WebGL: Three.js (3D real), rendimiento de la grabación y ahorro de llamadas al modelo

- **Qué:** Three.js 0.187.0 (`three`, exacto) empaquetado con esbuild 0.28.2 e inyectado (`withThree`) en vista previa, prueba y grabación solo si la escena usa `THREE`; prompt y plantilla 3D (renderer, cámara en perspectiva, luces con sombras, `voxel`, `mascot3d`, `text2d`); grabación en modo rápido (720×1280 sin antialias vía `__cmsCapture`, 2 pestañas en paralelo, escalado lanczos a 1080×1920); caché por idea normalizada (`samePrompt`) con «Generar de nuevo» (`force`) y el límite de 6/min solo para llamadas reales.
- **Observado:** escena 3D de prueba (árbol, manzana con gravedad, rata articulada, «?» de vóxeles, órbita y sombras): `probeWebgl` sin errores; MP4 1080×1920 de 8 s; fotogramas revisados (perspectiva, sombras, textos). Medidas (sandbox, 4 núcleos, SwiftShader): 173 → 126 ms/fotograma (33,2 → 28,7 s); a 1080×1920 el dibujo cuesta 187–228 ms, a 720×1280 114 ms; 2 pestañas −23 %, 4 −29 %; textos como textura WebGL 271 ms (descartado). Un primer perfilado dio cifras falsas (≈ 10 ms) porque `String.replace` con el código de Three.js como texto de sustitución lo rompía y la escena caía al modo 2D: corregido usando una función de sustitución (como ya hacía `withThree`). Vista previa 3D en el panel real. Tests: versión del prompt = versión inyectada, inyección solo con `THREE`, caché (misma idea → 1 llamada; `force` → 2).
- **NOT_RUN:** escenas 3D escritas por el modelo local real (calidad y errores); grabación con GPU real; medición en el equipo del usuario.

### V-321z · WebGL: mascota con InstancedMesh y evaluación de WAMR3D

- **Qué:** `mascot3d` de la plantilla del prompt WebGL construye el «?» con `InstancedMesh` (cuerpo, boca y un grupo por ojo: 4 mallas, 75 instancias; `userData.eyes` = 2 grupos escalables). WAMR3D (README de GitHub, wamr3d.org y `npm view wamr3d`: 0.9.5 del 2026-11-11, MIT) evaluado sobre el papel.
- **Observado:** escena de prueba (sandbox, SwiftShader): llamadas de dibujo 119 → 26 (`renderer.info`); grabación 8 s: 132/140 ms/fotograma antes y 133/138 después (sin mejora medible: manda el rasterizado); imagen equivalente (PSNR medio 50,5 dB, mínimo 42). Test: la mascota de la plantilla son 4 `InstancedMesh` con 75 instancias y 2 ojos de 4.
- **NOT_RUN:** A/B de WAMR3D frente a Three.js; efecto con GPU real; escenas del modelo local usando la nueva mascota.

### V-321α · WebGL: respuestas cortadas por longitud y duración hasta 40 s

- **Qué:** si la respuesta empieza la página pero no la cierra (`</html>`), `generateWebglScene` pide continuar donde se cortó (máx. 2, `joinContinuation` quita vallas y solape; si el modelo empieza de cero vale la nueva); mensajes distintos para «sin HTML» (p. ej. razonamiento que agota el límite) y «demasiado larga». Prompt: código compacto y una sola escena con línea de tiempo para historias por actos; `__duration` 4–40 s (grabación hasta 40 s).
- **Observado:** test con modelo falso: 2 llamadas, la segunda lleva la parte cortada como `assistant` + la orden de continuar, y el HTML final une ambas partes sin repetir el solape; tests de la sección WebGL y de IA en verde.
- **NOT_RUN:** con el modelo local real y el guion «De la manzana al agujero negro» (35 s, 6 actos).

### V-321β · WebGL: escena de referencia «De la manzana al agujero negro» y modo por actos

- **Qué:** escena de 35 s y 6 actos escrita a mano siguiendo la plantilla y el contrato (simulando al modelo) y pasada por `probeWebgl`, `captureWebgl` y `addSound` (voces de narrador y personaje + efectos). Modo «por actos»: plan JSON validado → mundo → `actN(t, k)` por llamada, prueba y corrección por partes, montaje con `assembleActs`; casilla en el panel (automática con ≥ 1500 caracteres), progreso por acto, caché separada por modo; textarea y API admiten 12 000 caracteres.
- **Observado:** escena de referencia: 0 errores en la prueba a la primera; MP4 1080×1920 de 35,0 s con audio (media −25,8 dB, pico −6,5 dB); fotogramas revisados (manzana, rata, piedra con polvo y «¡CLONC!», haz tractor absorbiendo el escenario, viaje con estelas, agujero negro con disco, halo y lente en las estrellas, fundido a negro). Dos fallos reales encontrados y corregidos: `visible = 0` no oculta (regla 8 del prompt) y `AudioScript` limitaba los tiempos a 30 s (ahora 40). Por actos con modelo simulado y Chromium real: 5 llamadas (plan, mundo, acto 1, acto 2, corrección del acto 2 tras `colaRata is not defined`), 0 errores finales y continuidad correcta entre actos en los fotogramas. Tests de IA (montaje, plan, extracción, una llamada por parte) y de la API (modo por actos, corrección solo del acto que falla, caché por modo).
- **NOT_RUN:** modo por actos con el modelo local real (coherencia y adherencia al guion por acto); grabación en GPU real.

### V-321γ · WebGL por actos: plan arreglado con reglas en vez de rechazado

- **Qué:** con el modelo local real y el guion «De la manzana al agujero negro», el plan se rechazaba por `hashtags` con más de 5 elementos. `normalizePlan` (packages/ai/src/webgl-plan.ts) corrige sin llamar al modelo: recorta listas y textos, quita «#», ids a camelCase sin acentos y sin duplicados, efectos fuera de catálogo fuera, une los dos actos seguidos más cortos hasta 6, actos contiguos desde 0 y escala todo a ≤ 40 s. Si aun así falta lo esencial, una segunda llamada con el motivo.
- **Observado:** test con un plan de 7 hashtags, ids «Manzana»/«la rata»/«platillo-volante» repetidos, 8 actos de 6 s con tiempos en texto, frase en el segundo 47 y efecto «music» → plan válido de 6 actos (el primero «A1 / A2»), 40 s, 5 hashtags, ids `manzana`, `laRata`, `platilloVolante`, tiempos escalados (1 → 0,83; 47 → 39,17) y solo el efecto válido. Test del reintento: plan sin actos → segunda llamada con «no era válido (…)» → plan correcto.
- **NOT_RUN:** de nuevo con el modelo local real.

### V-321δ · Borrado definitivo de vídeos rechazados y fallidos

- **Qué:** `purgeArticle` (transacción, `FOR UPDATE`, solo `REJECTED`/`FAILED`, bloquea si hubo publicación real, orden de FKs, cola pendiente y ajustes `prefijo:<id>`, auditoría `article.purged`), `removeArticleFiles` (solo dentro de `DATA_ROOT`), rutas `DELETE /v1/admin/videos/:id`, `POST /v1/admin/videos/purge`, `GET /v1/admin/videos/purge/summary`, botones en el panel y limpieza automática del worker (`REJECTED_RETENTION_DAYS`, 7 por defecto).
- **Observado (PostgreSQL 16 de pruebas y disco real):** con un vídeo rechazado con todo su grafo (fuente, imagen, análisis, guion, render, recurso, envío cancelado, publicación sin `remote_id` con métricas, dos mensajes de cola y dos ajustes) se borra todo; otro vídeo rechazado, su envío y métricas, la cuenta, un ajuste con el id en medio (`<id>:otro`) y uno global siguen intactos; auditoría con `{status, assets: 1, jobs: 1}`. Bloqueos: `APPROVED` → `not_purgeable`; rechazado con `remote_id` → `published` sin borrar nada; id `%` o inexistente → `not_found`. Limpieza automática: rechazado de 8 días sí, rechazado reciente y fallido de 8 días no. Ficheros: se liberan exactamente 2 200 bytes de los suyos (vídeo, portada, audio, temporales, subidas, recurso fuera de `renders/`), los de otro id y uno fuera de `DATA_ROOT` (relativo `../` y absoluto) quedan; id con `../` → error. API: borrar rechazado → 200 con los bytes liberados y fila y ficheros fuera; vídeo `RENDERED` → 409 y su MP4 sigue; repetir → 404; id no UUID → 400; sin clave → 401; vaciado en bloque → solo el fallido restante. Suite completa en verde.
- **NOT_RUN:** en el Docker del usuario con su volumen real.

### V-321ε · WebGL: voz en Docker, sondeo ligero y vista previa comprimida

- **Qué:** la grabación WebGL llamaba a Edge TTS como `edge-tts` (PATH) y en la imagen Docker está en `TTS_COMMAND=/opt/tts/bin/edge-tts` → «spawn edge-tts ENOENT» (informado por el usuario). Ahora usa `TTS_COMMAND`/`TTS_PYTHON`/`TTS_RATE`/`TTS_PITCH` como el vídeo normal, y si la voz falla el vídeo se graba igual (efectos, sin esas frases) con un aviso. El panel sondeaba `GET /v1/admin/webgl/:id` cada 3 s (≈ 36 KB: escena + prompt): ahora `GET /v1/admin/webgl/:id/job` (estado, < 40 bytes) y la escena se pide una vez al terminar. `/webgl-frame/:id` se sirve con gzip si el navegador lo acepta.
- **Observado:** test con un ejecutable de TTS inexistente: MP4 final creado y aviso «SIN 1 de 1 frase». Vista previa de la escena de 35 s con Three.js: 764 KB → 198 KB con gzip (19 ms); test: el contenido descomprimido es idéntico. Estado del sondeo: `{"state":"none"}`.
- **NOT_RUN:** en el Docker del usuario.

### V-321ζ · WebGL: navegador reutilizado y fotogramas JPEG

- **Qué:** `withIsolatedContext` (packages/renderer/src/webgl-browser.ts): un Chrome compartido, contexto de incógnito nuevo por prueba/grabación, relanzado si muere, cerrado tras 5 min sin uso. Fotogramas JPEG 0,95 (`image2pipe` + `mjpeg`). Pestañas = mitad de núcleos (2–6).
- **Observado (sandbox, 4 núcleos, SwiftShader):** desglose de un fotograma de la escena de 35 s: dibujo + composición ≈ 156 ms, PNG 25 ms (511 KB), JPEG 21 ms (109 KB); arrancar navegador + página 2,2 s. Prueba de escena: 4 096 ms la primera y 2 191–2 265 ms con el navegador ya abierto. Grabación de 8 s: 129–132 ms/fotograma (antes 132–140), total 151–153 ms/fotograma: sin ganancia real del JPEG. Calidad frente al vídeo PNG anterior: PSNR medio 51,8 dB (mínimo 50,5).
- **NOT_RUN:** en el equipo del usuario (más núcleos → más pestañas).

### V-321η · Palancas de velocidad de la grabación WebGL e indicadores de recursos en la cabecera

- **Qué:** `WEBGL_CAPTURE_WIDTH` (360–1080, 720 por defecto) vía `__cmsCaptureW` en la plantilla; `WEBGL_GPU` con comprobación del dibujador WebGL 2 y vuelta a SwiftShader; `GET /v1/admin/system/usage` (CPU por deltas de `os.cpus()`, memoria cgroup v2 o del sistema, `nvidia-smi` si existe, VRAM del modelo por Ollama `/api/ps`) e indicadores en la cabecera del panel.
- **Observado (sandbox, 4 núcleos, sin GPU):** medidas aisladas por fotograma (escena de 35 s, una pestaña): 720 con sombras suaves 158 ms, 540 82 ms, 720 Lambert ≈ 145–163 ms (sombras y materiales apenas cambian: manda la resolución). De punta a punta con 2 pestañas: 720 → 110 s (131 ms/f), 540 → 104 s (123 ms/f), −6 %; se mantiene 720. `gpu: true` sin GPU: «no hay GPU utilizable (sin WebGL 2)», modo real `cpu`, prueba en 4,1 s. Endpoint: 401 sin clave; CPU 0–100, memoria coherente, sin modelo si Ollama no responde, en < 3 s. Panel real en Chromium: «CPU 6 % · RAM 5 % · GPU 76 % · VRAM 9,6/12,0 GB» (GPU simulada con una ruta interceptada), sin errores de consola.
- **NOT_RUN:** grabación con GPU real; `nvidia-smi` real; Ollama real con modelo cargado en VRAM.

### V-321θ · Marioneta 2D del «?» (animación por recortes en el motor nativo)

- **Qué:** `packages/renderer/src/puppet/` (dibujo por piezas SVG con degradado de gominola, rig con grupos separados para salto, aplastar/estirar, respiración, torso, cara y ojos, expresiones, giro con cara y brillo en sentidos opuestos, mirada, parpadeo, boca por palabra y gestos con anticipación y asentamiento elástico), esquema `PuppetPerformance` en contracts, demo `scripts/puppet/demo.mts` y docs/PUPPET.md.
- **Observado:** demo con voz real de Edge TTS (29 palabras con tiempos, 8 momentos): 13,0 s de vídeo 1080×1920 a 30 fps renderizados en 7,1 s; instantáneas revisadas (saludo con ojos «^», giro con la cara a la derecha y el brillo a la izquierda, boca «o» al hablar, encogimiento preocupado con brazos abiertos) y tira del salto a 10 fps (encogerse, estirarse, sombra pequeña en el aire, punto aplastado al caer, rebote). Tests: vocabulario igual en motor y contrato, ≥ 20 piezas SVG, respiración y parpadeos automáticos, giro (cara +22, brillo −16 con giro 0,5), salto (1,15 antes, 1,2 al caer), boca en los instantes exactos y resultado determinista.
- **NOT_RUN:** actuación escrita por el modelo local; integración en los vídeos normales y en el panel.

### V-321ι · Marioneta: emociones de Ekman, microexpresiones y patógrafos

- **Qué:** 10 expresiones (las 7 de Ekman + neutral, pensativo, preocupado) con párpados, cejas asimétricas, mofletes que suben, postura y mirada (`puppet/expressions.ts`); 5 bocas nuevas (tristeza, ira, miedo, asco, desprecio); microexpresiones (`micro`, 0,06 s); patógrafos automáticos por palabra (`puppet/pathographs.ts`); gestos `cheer` y `wince`; rig con grupos de postura, tics y párpados; contrato ampliado.
- **Observado:** galería con las 10 expresiones revisada (tristeza con interior de cejas arriba y cuerpo hundido, ira con cejas en «\ /» y ojos entornados, miedo con ojos muy abiertos y dientes, asco y desprecio asimétricos). Al revisar se encontró y corrigió que «preocupado» tenía las cejas en sentido de ira (convención de giro invertida) y que la mirada que huye en la ansiedad volvía a 0 en vez de a la mirada previa. Demo «emociones» con voz real: 37 palabras, 13 momentos, 23,8 s de vídeo en 12,5 s; la microexpresión de miedo aparece en 1 fotograma completo + 1 de transición en mitad de la cara neutral. Tests: rasgos de Ekman, destello y vuelta, temblor solo en ansiedad, parpadeos de más en las pausas, sacudida en la tensión.
- **NOT_RUN:** actuación escrita por el modelo; valoración con espectadores.

### V-321κ · Marioneta con la piel pixel del canal

- **Qué:** dibujo separado de huesos y actuación (`puppet/skin.ts`, `puppet/skins/{pixel,gummy}.ts`); piel `pixel` (por defecto) a partir de la cuadrícula 9×14 del narrador, con sombreado y reflejo pixel, ojos 2×2 con brillo, cejas en escalón y 9 bocas en sub-píxeles; en pixel nada gira (`tilt` → desplazamiento; cejas por variantes; brazos rectos en reposo).
- **Observado:** galería de las 10 expresiones en pixel sin píxeles girados (tristeza con cejas en escalón hacia el interior arriba, ira al revés, desprecio asimétrico); demo «emociones» en pixel: 23,8 s en 10,7 s; fotogramas revisados (sorpresa con salto, miedo con dientes, tristeza, calma, desprecio, triunfo con brazos en «V»). Test: todas las piezas con `crispEdges` y solo los brazos con giro.
- **NOT_RUN:** opinión del público; brazos en los gestos todavía giran (se ven como sprite rotado).

### V-321λ · Auditoría (seguridad y corrección) del trabajo reciente y arreglos

- **Qué:** dos revisiones independientes (seguridad; corrección) de los últimos ~25 commits. Arreglado:
  - **Red de las escenas del modelo:** WebSocket y `window.open` saltaban la intercepción por pestaña. Ahora Chrome arranca con proxy inexistente, sin resolución DNS, WebRTC solo por proxy y sin tráfico de fondo, y las ventanas emergentes se cierran.
  - **Navegador compartido:** se creaba con una carrera que podía dejar Chromes huérfanos (ahora se crea sin esperas y un cambio de modo no cierra uno en uso). Lleva `--disable-dev-shm-usage` y `protocolTimeout` de 60 s.
  - **FFmpeg de la grabación:** sin manejadores de error tumbaba la API (ENOENT/EPIPE) y podía colgar el trabajo. Ahora tiene manejadores, mata a FFmpeg si falla un fotograma y la espera de «drain» compite con el fin del proceso.
  - **Borrado:** `REJECTED_RETENTION_DAYS` pasa a 0 por defecto (era irreversible al actualizar); el borrado en bloque sigue aunque falle uno; `size()` no sigue enlaces simbólicos; las rutas de recursos solo borran ficheros fuera del primer nivel.
  - **Firmas:** los enlaces firmados de WebGL llevan el tipo (vista previa ≠ vídeo).
  - **Borrado de escena WebGL:** ya no borra el MP4 que se pasó a «Vídeos».
  - **Modo por actos y caché:** JSON escapado en `<script>`; la caché por prompt admite cualquier alfabeto; los ids de actores evitan nombres de la plantilla; la continuación solo «empieza de cero» si la respuesta arranca con el documento; los errores heredados no se piden a cada acto.
  - **Marioneta:** el motor deja ganar a la animación que empezó antes. Por eso el «no» y el «sí» con la cabeza van en un grupo propio; gesto y microexpresión empiezan tras el cambio de emoción (0,2 s / +0,6 s); el segundo bote espera al asentamiento; el encogimiento de hombros mueve las cejas de cada lado (y sus variantes pixel); el fin de una microexpresión no tapa una mueca de dolor.
  - **CPU del panel:** la primera lectura ya no es la media desde el arranque, y el valor se limita a 0–100.
  - **Motor nativo:** `total_cmp` en vez de `unwrap` (un tiempo NaN no tumba el render). La palabra clave de los subtítulos crece en alto ×1,28 pero en ancho solo lo que cabe en el hueco (antes se montaba sobre las vecinas: «los18.810y»).
- **Observado:**
  - Test real con Chromium y un servidor local: WebSocket, `window.open`, fetch e img sin intercepción → 0 peticiones con el arreglo y 5 sin él.
  - Tres usos simultáneos comparten un único proceso de Chrome.
  - FFmpeg inexistente → error «ffmpeg: …» sin caída.
  - Marioneta: «no» y microexpresión en sus instantes.
  - 33 tests de Rust y la suite completa en verde.
  - Vídeo del Ibex revisado fotograma a fotograma: la cifra golpea sin solaparse.
- **NOT_RUN:** fugas por WebRTC/STUN o DNS-prefetch con red real de Docker; Chrome sin `--no-sandbox` (mover la grabación a un contenedor sin secretos ni red queda pendiente).

### V-321μ · Vídeo «El Ibex salva los 19.000 puntos, pero pierde un 2,2% en la semana»

- **Qué:** Short del formato del canal con la serie diaria real del IBEX 35 (Yahoo Finance, 23/10–11/12/2026) y la causa citada literalmente.
- **Observado:**
  - Cierres de Yahoo: 4/12 19.466,30 y 11/12 19.042,40, que dan −2,18 % semanal (redondeado −2,2 %).
  - El viernes abrió en 18.938,70, tocó un mínimo de 18.810,10 y cayó −1,04 % frente a 19.242,70.
  - Diario Financiero (11/12/2026) confirma la caída semanal del 2,18 %. Cita textual del analista de XTB: «La Reserva Federal ha vuelto a subir los tipos justo cuando las empresas que financian la expansión de la inteligencia artificial empiezan a acusar el encarecimiento del crédito».
  - Valores: Repsol −4,21 %, Banco Sabadell −3,14 %, IAG +3,04 %.
  - Teleceuta da los mismos niveles de apertura, mínimo y cierre.
  - Vídeo 1080×1920 de 49 s con voz; enviado por Telegram.
- **NOT_RUN:** publicación en redes.

### V-321ν · Short del Ibex v2 con todo el sistema (diseño, animación, emociones y viralidad)

- **Qué:** opción `puppet` de `buildNativePlan` (la marioneta como narrador, abajo a la derecha) y `anchorBeats` (momentos atados a palabras, redondeados al ms). `short-market.mts` admite `VIRAL=1`, `ASK` y `PUPPET`. Guion:
  - abre con un gancho «Zero to One» de 12 palabras (contraste apoyado en el −2,18 %);
  - una sola apertura;
  - la causa con cita literal;
  - un cierre para compartir que figura literal en el guion;
  - el aviso legal.
  
  La marioneta pixel tiene 13 anclas: desprecio en el gancho, preocupación, miedo con mueca de dolor en «se hundió», sorpresa y salto en «por los pelos», alegría con microexpresión de miedo en «cerrando», pensativo en la pregunta que da nombre al canal, ansiedad con la Fed, tristeza con Repsol, alegría y botes con IAG, señalar en «Te leo», saludo en «Envíaselo» y asentir en el aviso.
- **Observado:**
  - Vídeo 1080×1920 de 53 s con gancho cinético inicial, gráfico real, palabras clave, marioneta bajo los subtítulos y firma final. Las 13 anclas encontraron su palabra en los tiempos de Edge TTS («Por» de la pregunta que da nombre al canal en 14,18 s, no el de «por ciento»).
  - Composición corregida tras revisar fotogramas: la etiqueta «▼ −2,18 % semana» pisaba el último dígito de 19.042 (se acorta y lo semanal pasa al pie) y la marioneta a 420 px tocaba los subtítulos al botar (360 px, pegada al borde).
  - El guion no dice «solo IAG subió»: subieron otros; la fuente dice que IAG «ha volado por encima del resto».
  - Enviado por Telegram.
- **NOT_RUN:** opinión del público y retención real.

### V-321ξ · Ajustes del usuario: marioneta arriba a la derecha en tres tamaños, boca con margen y firma con diagonales

- **Qué:** `puppet.size` (s 180 · m 250 · l 340 px) y `puppet.position` («tr» por defecto, con aire para saltar = 22 % de su alto; «br» opcional); en la piel pixel la boca sube ¼ de celda (siempre queda un píxel blanco entre la boca y el borde de la cabeza); la firma final añade dos tandas de líneas diagonales dorado/blanco que barren el fondo en sentidos opuestos.
- **Observado:** Short del Ibex v3 (53 s): marioneta arriba a la derecha sin tocar la tarjeta del Ibex; tiras de fotogramas del salto y de los botes sin cortes en el borde superior (con 0 % de aire la cabeza tocaba el borde); galería pixel con margen bajo todas las bocas (antes la alegre y la triste tocaban el borde); firma con las diagonales barriendo. Tests: firma con 2 caras + 2 tandas de diagonales; narrador marioneta a la derecha, en el tercio superior y con s < m < l. Enviado por Telegram.
- **NOT_RUN:** opinión del público.

### V-321ο · Marioneta que sigue el texto (énfasis en la palabra resaltada, temblor ocasional) y panel de empresas

- **Qué:** a petición del usuario tras ver la v3: la mascota temblaba en cada palabra con miedo/preocupación. Ahora los patógrafos van con mesura (temblor ≤ 0,4 s solo en palabras de concepto, como mucho uno cada 3 s; sacudida de tensión cada 2 s como mucho; botecito de alegría cada tres palabras) y una capa nueva de énfasis hace una mueca corta en cada palabra resaltada del subtítulo (misma regla `captionKeyIndex`). Además, `companies`: panel de empresas con logotipo/marca, minigráfico real y variación, sincronizado con la voz, que acumula filas en lugar de borrar la anterior.
- **Observado:**
  - Yahoo Finance (REP.MC, SAB.MC, IAG.MC), cierres del 10/12 y 11/12/2026: Repsol 27,53 → 26,37 (−4,21 %), Banco Sabadell 3,498 → 3,388 (−3,14 %), IAG 5,46 → 5,626 (+3,04 %). Son variaciones **del viernes**, no semanales; el panel lo rotula «viernes 11 dic».
  - Logotipos: repsol.com dio un SVG (saneado, 11 KB); bancsabadell.com y grupbancsabadell.com solo ofrecen PNG (sin logotipo vectorial → placa «SAB»); iairgroup.com respondió HTTP 403 y iagshareholders.com 503 (→ placa «IAG»). No se guardan en el repositorio.
  - Short del Ibex v4 (51 s): Repsol entra a 28,05 s al nombrarlo, Banco Sabadell a 30,6 s debajo (Repsol sigue visible atenuado), IAG a 33,55 s; el panel completo hasta 37,05 s y vuelve el gráfico del Ibex. Fotogramas revisados: la cámara ampliada asomaba el gráfico del Ibex por los lados y por arriba (el panel pasa a cubrir de borde a borde y 80 px más arriba), la nota pisaba el minigráfico y la cortina se veía como un recuadro (color de la fila). Mascota pequeña (180 px) arriba a la derecha. Enviado por Telegram.
  - Tests: temblor ≤ 1 cada 3 s y en las palabras resaltadas; énfasis positivo/negativo, separación de 0,9 s y nunca sobre un cambio de expresión; tiempos del panel (nombres de varias palabras, hueco mínimo, aguante, límite del cierre) y nodos del plan.
- **NOT_RUN:** opinión del público sobre el nuevo ritmo de la mascota; panel de empresas desde el panel de administración o el worker (de momento se pasa `companies` a `buildNativePlan`, como hace `short-market.mts`).

### V-321π · Panel de empresas automático en el worker

- **Qué:** `resolveDataScenes` suma `companies` a la escena principal cuando el guion nombra dos o más acciones del catálogo (se añade IAG, `IAG.MC`). Variación elegida por la cifra que cita el guion (día o semana, ±0,05 puntos); si no cuadra, se enseña el dato real del día y se pide revisión. Logotipos desde `COMPANY_SITES` (opcionales). Configuración: `COMPANY_PANEL` y `COMPANY_LOGOS` (ambas `true` por defecto).
- **Observado:** con el guion real del Ibex y red real: Repsol ▼ −4,21 %, Banco Sabadell ▼ −3,14 %, IAG ▲ +3,04 %, todas «viernes 11 dic» (las cifras del guion cuadran con la última sesión, no con la semana); logotipo de repsol.com; IAG 403 en iairgroup.com → placa; Sabadell sin SVG → placa. Mismo resultado que la v4 montada a mano (V-321ο). Tests con Yahoo simulado: orden de mención, cifra de cada empresa sin coger la siguiente ni años, elección día/semana, cifra que no cuadra → motivo de revisión, una sola empresa → sin panel, logotipo que falla → sin él.
- **NOT_RUN:** un render completo desde el worker con cola (BullMQ) y Postgres reales; webs oficiales de los valores estadounidenses (solo se probaron Repsol, Sabadell e IAG).

### V-321ρ · Primer fotograma reconocible de marca

- **Qué:** cabecera de marca fija en la portada de apertura («?» pixel + nombre del canal en dorado, arriba, entre el 3,5 % y el 12 % del alto) cuando hay `CHANNEL_BRAND`; el destello de acento pasa al segundo fotograma.
- **Observado:** Short del Ibex v5: antes el fotograma 0 era un destello dorado sin marca; ahora sale limpio con «?» + el nombre del canal y el titular. A 120 px de ancho (cuadrícula de perfil) la marca se distingue. Tests: cabecera sin animación y arriba, ausente sin marca; destello con opacidad 0 en t = 0.
- **Ampliado a petición del usuario:** diagonales de la marca en la apertura como en el cierre (patrón quieto al 22 % + dos barridos) y el «?» grande (81 px por celda en 1080) que emerge desde abajo hasta 60 px bajo el titular. Fotogramas 0 / 0,3 / 0,9 s revisados: en el 0 ya asoma la cara; a 0,9 s, la cabeza bajo el titular. Tests: 3 capas de diagonales (2 con barrido), «?» que se sale por abajo y asoma en el fotograma 0, sin «?» si no cabe la cara. Enviado por Telegram (v5).
- **NOT_RUN:** cómo elige cada red la miniatura del Short (YouTube permite escoger fotograma; no se ha comprobado en una subida real).

### V-321σ · Revisión de «Análisis» (Panorama 360° y Retención real) y correcciones

- **Qué:** revisión independiente de las dos pantallas, su API, el SQL y el recolector. Se corrigen los fallos confirmados:
  - una curva plana o que sube daba una «fuga relativa» de ±4000 (se dividía por 1e-6): ahora, si el vídeo pierde menos del 2 %, no hay `rel` y no entra en las conclusiones;
  - el «gancho 3 s» no se normalizaba con el inicio (YouTube puede dar 1,6 en t = 0 y salía «90 %» perdiendo el 44 %): la curva se toma relativa al inicio;
  - una medición fallida posterior (token caducado) ocultaba los datos buenos: `latestMetrics` devuelve la última medición sin error y, aparte, el error del último intento;
  - la ley de potencia contaba cada red como un vídeo distinto: se agrupa por noticia;
  - `days` se devolvía sin acotar (500, −5): ahora el valor consultado (1–90);
  - Panorama decía que las vistas de las redes no se consultan (ya lo hace «Retención real», ahora enlazada) y sus bloques históricos parecían del periodo (rotulados «· histórico»);
  - «Éxito de publicación 0 %» en verde sin publicaciones: «—»; decimales con coma.
- **Observado:** tests nuevos en verde (curva plana sin `rel`; gancho con R(0) = 1,6 ≈ 56 %; error después de datos buenos con Postgres real; `days=500` → 90 y `−5` → 1; misma noticia en dos redes = un vídeo); demo del panel regenerada.
- **Pendiente (sospechas sin verificar, no tocadas):** zona horaria de la serie diaria (UTC) y uso de `updated_at`; embudo con rechazadas en nivel 1; peores segundos dominados por el primer segundo; `publication_metrics` sin purga ni índice en `publications.published_at`; el recolector reintenta cada ronda publicaciones sin publicador (`LIMIT 25`).

### V-321τ · Análisis: zona horaria, embudo, métricas compactadas y recolector

- **Qué:** las cuatro sospechas de V-321σ, aprobadas por el usuario:
  - **Zona horaria:** la serie diaria de Panorama se agrupa en `ANALYTICS_TZ` (por defecto `Europe/Madrid`; una zona no válida hace fallar el arranque con un mensaje claro). «Publicadas» cuenta por `publications.published_at` y «fallidas» por `publication_jobs.status_at` (nuevo, lo fija el trigger al cambiar de estado; migración 0010), no por `updated_at`, que cambiaba al «marcar como visto».
  - **Embudo:** las rechazadas o fallidas cuentan hasta donde llegaron de verdad: vídeo hecho → nivel 4, guion aprobado → 3, guion o análisis → 2.
  - **Métricas:** `compactMetrics` (tras cada ronda del recolector) deja entero lo de los últimos 7 días; de lo anterior, solo la última medición buena de cada día y ningún error. Nunca borra la última buena. Índice nuevo en `publications.published_at`.
  - **Recolector:** una cuenta sin lectura de métricas se anota con su motivo y respeta el hueco de 6 h, en lugar de pedirse en cada ronda y quitar sitio (`LIMIT 25`) a las demás.
- **Observado:** tests con Postgres real: una noticia de las 00:30 en Madrid cuenta en su día (y en UTC en el anterior); rechazada con guion = «con guion»; compactación de un día viejo con 3 buenas + 1 error → queda la última buena, y lo reciente intacto; e2e del recolector: el error no borra las vistas medidas y la cuenta sin métricas no se vuelve a pedir dentro de las 6 h. Suite completa: 157 archivos, 1387 tests.
- **NOT_RUN:** migración 0010 sobre la base de datos real del usuario (se aplica sola con el servicio `migrate` de Docker al actualizar).

### V-321υ · El «?» de la portada habla y la salida es suave

- **Qué:** el «?» grande de la portada pasa a ser la marioneta del narrador (piel pixel, sin fundido de entrada) con las palabras de la voz que suenan durante la portada; la portada sale con un fundido de 0,45 s (`sine.inOut`) en lugar de 0,2 s, y el «?» baja mientras tanto. El código de marca de la portada sale a `brand-cover.ts` (opener.ts pasaba de 300 líneas).
- **Observado:** Short del Ibex v6: fotogramas 0 / 0,75 / 1,75 s con la boca en «o», abierta y en sonrisa según la voz; 2,6–3,1 s: fundido con el «?» bajando y el narrador pequeño apareciendo arriba a la derecha. Con la emoción «alegre» la boca de reposo ya es «abierta» y no se veía hablar: se usa «neutral». Tests: subida desde abajo (asoma en el fotograma 0), sin fundido de entrada, boca en las palabras de la portada y no después, bajada al salir; la salida de la portada a 0,45 s.
- **NOT_RUN:** opinión del público.

### V-321φ · Relevo: el «?» de la portada vuela hasta el narrador

- **Qué:** con narrador marioneta, el «?» grande de la portada (capa aparte, encima de la portada) se encoge desde sus pies y vuela en 0,6 s (`power2.inOut`) hasta los pies y el alto del narrador pequeño (`puppetSpot`, el mismo cálculo que usa el narrador), y se apaga al llegar; sin narrador, baja como antes.
- **Observado:** Short del Ibex v7, fotogramas 2,3–3,2 s: a 2,6 s empieza a encogerse, a 2,75 s cruza hacia la esquina, a 2,9 s coincide con el narrador pequeño y a partir de ahí sigue solo el narrador. Tests: escala final < 0,2, desplazamiento a la derecha y hacia arriba, desaparición al llegar y capa encima de la portada en el plan.
- **NOT_RUN:** opinión del público.

- **Ajuste del usuario (sin cruzar, arco por la izquierda, aparece por arriba):** el vuelo directo cruzaba el titular en diagonal. Ahora es un arco de 1,4 s por puntos de paso (Catmull-Rom en 24 tramos con arranque y frenada suaves): borde izquierdo medio fuera de pantalla → arriba a la izquierda → asoma por el borde superior → baja hasta el narrador; con el giro de la marioneta (mira a la izquierda al salir, de frente al bajar). Fotogramas 1,6–3,0 s revisados: un primer intento iba casi todo por fuera de pantalla y no se veía (se hizo más lento y más pegado al borde) y otro rozaba el titular al salir (se encoge antes). Tests: llega a los pies del narrador, se abre por la izquierda (x < 0) y nunca pasa por el centro salvo arriba o abajo. Enviado por Telegram (v8).

### V-321χ · Cabecera de la portada con los colores del banner

- **Qué:** a petición del usuario, la cabecera de la portada ya no lleva el «?» pequeño (el grande está abajo) y el nombre usa los colores del banner (`scripts/course/banner.mts`): «¿Por Qué» en blanco y «Cae?» en rojo #ef5350 (`PALETTES.terminal.bad`), en un solo bloque centrado con la última palabra resaltada. El arco del relevo pasa algo más por fuera en el tramo de arriba a la izquierda (antes tapaba el «¿» hacia los 2,2 s).
- **Observado:** Short del Ibex v9: fotograma 0 con el nombre del canal blanco/rojo arriba; relevo 1,8–2,9 s por la izquierda del nombre (al dar la vuelta solo asoman los pies por encima del «¿» un instante). Tests: colores (blanco, acento en la 3.ª palabra, #ef5350) y sin «?» en la cabecera.

### V-321ψ · Relevo sin fundidos

- **Qué:** el usuario vio que el fundido de la portada rompía el relevo: destapaba al narrador pequeño mientras el «?» grande aún volaba (dos «?» a la vez) y luego el grande se desvanecía. Ahora, con marca, la portada sale como una cortina opaca que sube (0,45 s); el narrador está oculto hasta el final de la portada y el «?» grande, que ya ha aterrizado en su sitio, se cambia por él de golpe en ese instante (mismo dibujo, sitio y tamaño). Sin marca, la portada mantiene el fundido suave.
- **Observado:** Short del Ibex v10, fotogramas 2,4–3,05 s: la cortina sube con el «?» grande volando encima; a 2,95 s el «?» está en su sitio y a 3,05 s sigue el narrador en la misma posición, sin que haya dos a la vez. Tests: la portada no baja la opacidad y sube 1920 px; el narrador empieza oculto y aparece de golpe al acabar la portada; el «?» grande desaparece en ese mismo instante, sin fundido.

### V-321ω · Datos ↔ contexto: iconos en el contexto y vuelta al gráfico

- **Qué:** idea del usuario: cuando la voz termina de hablar del gráfico y da contexto, deben entrar iconos o escenas de contexto hasta volver a los gráficos. `alternateDataContext` reparte el cuerpo de los vídeos con `market`: frases de datos → gráfico; contexto ≥ 3 s → escenas de iconos por idea (`ideas` parte por conectores y verbos); vuelta al gráfico.
- **Observado:** con el guion del Ibex, antes: Short = gráfico de 2,4 a 49,4 s; noticia = cifras sueltas en los datos y el gráfico justo en la frase de contexto (13,9–29,2 s). Ahora (los dos modos): gráfico 2,4–14,4 s → «(nombre del canal) Según el análisis de XTB» (caída) → la Reserva Federal → «las empresas… inteligencia artificial» (edificio + robot) → «el encarecimiento del crédito» (tarjeta) → gráfico con el panel de empresas 28,2–38,6 s → contexto final. La prueba de gráficos de npm destapó que con cifras dichas con letras y sin nombrar lo graficado el vídeo se quedaba sin gráfico: ahora las cifras con letras cuentan como datos y, si aun así no quedara gráfico, se deja el reparto anterior. Short v11 revisado por fotogramas y enviado por Telegram.
- **NOT_RUN:** noticias reales del worker con gráfico (solo el guion del Ibex en los dos modos); elección de iconos (la Reserva Federal sale con una hucha: la decide el catálogo de iconos).

### V-321ω2 · Gráfico al ritmo de la voz, panel con el fondo del vídeo, icono (i) y todo en el worker

- **Qué (peticiones del usuario):** (1) icono de información en «Esto es información…»; (2) el panel de empresas mantiene el fondo del vídeo; (3) filas que entran alternando izquierda/derecha; (4) ¿las cifras del gráfico son correctas?; (5) ¿los zooms son correctos? → que el gráfico se complete según la explicación; (6) que todo valga para cualquier vídeo de bolsa con las reglas virales.
- **Observado:**
  - Cifras: el último cierre (19.042,4), la variación semanal (−2,18 %) y el máximo/mínimo del periodo (20.028 el 11/11, 18.636 el 25/11) son correctos. **Los zooms no:** en «el viernes se hundió hasta los 18.810» la cámara (fija en el script) apuntaba al mínimo del 25/11 (18.636), otro día; 18.810 es el mínimo dentro de la sesión del viernes y no está en la serie de cierres. Primer intento de señalar cifras: con tolerancia del 0,05 %, «18.810» coincidía con el cierre del 3/11 (18.807,2): se cambia a coincidencia exacta al redondeo dicho, y 18.810 pasa a nivel.
  - Short v12 por fotogramas: 3,4 s solo el nivel «19.000»; la línea crece hasta 11,8 s (al decir «19.042», con anillo); «18.810» aparece a 7,9 s (hora de la palabra) con el rótulo a la izquierda (el de 19.000 a la derecha); panel de empresas sobre el fondo del vídeo; (i) en el aviso.
  - Iconos: «la Reserva Federal» → banco (antes hucha); «quien te diga» ya no da una bolsita de té («te» era palabra clave del té); «la bolsa» → gráfico de mercado.
  - Simulación del worker (modo noticia, anclas automáticas, empresas de Yahoo con logotipo de repsol.com): portada de marca, narrador con emociones automáticas, gráfico sincronizado, contexto con iconos, panel de empresas y cierre de noticia. Enviado por Telegram.
- **NOT_RUN:** un vídeo real producido por el worker en Docker con su cola; en modo noticia el cierre (resumen, barras, llamada) ocupa el aviso legal, así que ahí no sale el (i).

### V-321ω3 · Receta del canal con los datos reales de YouTube y vídeo del peso argentino

- **Qué:** el propietario aportó los datos de YouTube Studio del canal (informe por vídeo y capturas de origen del tráfico, países, edad, sexo, espectadores nuevos, tráfico orgánico y compartidos). Análisis en `docs/RECETA.md` y aplicación: `SCRIPT_SECONDS` (60 s por defecto sin contexto de canal; contexto nuevo a 60 s), `CHANNEL_RECIPE` en el guionista rápido, `shareLine` (el cierre «Envíaselo a…» del guion va a la tarjeta final), y en el gráfico: `inverse`, miles con 4 cifras, pie «dic 2025 → dic 2026», chip que no pisa la cifra y sin etiquetas sobre la línea. Varias empresas sin índice: el panel es el gráfico.
- **Observado:**
  - Datos (USER_REPORTED, calculados por mí sobre su informe): la mayoría de las vistas llega del feed de Shorts; audiencia mayoritaria de más de 45 años; España como primer país; mejores: un ranking anual, una divisa latinoamericana y un «de X a Y» con nombre propio (la mejor retención); los vídeos de cerca de un minuto retienen varias veces más segundos que los de menos de 30 s; los tutoriales, muy por debajo de la media. Las cifras concretas no se publican.
  - Peso argentino (Yahoo `ARS=X`): 1.437,75 el 11/12/2025 → 1.627,57 el 11/12/2026: el dólar +13,2 %, el peso −11,66 % (1.437,75/1.627,57 − 1); máximo de la serie anual = último cierre. The Rio Times (3/12/2026): dólar más fuerte, bono a 10 años en el 5,092 %, riesgo país cerca de 1.000 puntos básicos y la caída del peso «la más suave de la región» ese día (el guion lo fecha). Otra fuente (Rava) da 1.640 para el dólar oficial minorista el 1/12: es otra cotización; el vídeo rotula Yahoo.
  - Vídeo de 53,5 s revisado por fotogramas (portada con «12 %», gráfico que crece de 1.438 a 1.628 con la voz, contexto con iconos, tarjeta final con el cierre literal) tras corregir: chip encima de la cifra, «11 dic → 11 dic», etiqueta del mínimo sobre la línea, pie de dos líneas sobre los subtítulos y emoción de «sorpresa» en «el dólar sube y el peso pierde». Enviado por Telegram.
  - El prompt del modo completo tiene tope de tamaño (test): la receta va solo en el modo rápido (el de por defecto).
- **NOT_RUN:** efecto real de la receta en la audiencia (hace falta la siguiente tanda de datos); guion escrito por el modelo local con la receta (solo pruebas de prompt).

### V-321ω4 · Calendario con la fecha marcada

- **Qué:** a petición del usuario, escena «date»: cuando la voz dice una fecha en un tramo de contexto, hoja del mes con el día marcado con impacto (sello que cae + anillo que late).
- **Observado:** vídeo del peso: «el 3 de diciembre» (18,5 s) → «DICIEMBRE DE 2026» con el 3 marcado en dorado y el resto atenuado (fotogramas 17,5–20,5 s). Tests: lectura de fechas (sin año → año de referencia o el anterior; «31 de febrero» y «un 3 por ciento» no son fechas) y el plan con la hoja completa y el día en negrita. Enviado por Telegram.
- **NOT_RUN:** fechas en otros idiomas (solo español) y expresiones relativas («ayer», «el viernes»).

### V-321ω5 · Publicación citada modelada y dinero cayendo

- **Qué:** a petición del usuario, dos escenas de contexto nuevas: «source» (periódico o informe con el nombre literal de la fuente que cita la voz) y «money» (moneda con su símbolo y billetes cayendo cuando se nombra una divisa).
- **Observado:** vídeo del peso por fotogramas: «Según The Rio Times» → periódico con la cabecera «The Rio Times» y una línea subrayada; «el 3 de diciembre» → calendario; «un dólar más fuerte» → moneda «$» girando y billetes cayendo; «la caída del peso» → «$». Primer intento: la expresión regular no reconocía «Según» con mayúscula ni «el análisis de XTB» (corregido). Tests de detección (prensa/informe, sin nombre propio → nada; primera moneda nombrada) y del plan. Enviado por Telegram.
- **NOT_RUN:** logotipo real de la cabecera (se usa solo el nombre, en letra del canal); otras monedas más allá de dólar, euro, libra, yen, bolívar, real y peso.

### V-321ω6 · Porcentaje, riesgo y el nombre del canal en los subtítulos

- **Qué:** a petición del usuario: escena «percent» (contador + anillo de marcas proporcional), escena «risk» (medidor con aguja en la zona roja) y, cuando la voz dice la pregunta que da nombre al canal, el subtítulo con los colores del canal (blanco y «cae?» en rojo #ef5350 con golpe). El motor admite color propio por palabra (`c`) y que se mantenga (`h`).
- **Observado:** vídeo del peso por fotogramas: 15,4 s «¿Por qué **cae?**» con «cae?» en rojo; 24,6 s «5,092 %» con 3 de 50 marcas encendidas (5 % real); 31 s medidor de riesgo con la aguja temblando en el rojo. Motor recompilado (33 tests de Rust). Enviado por Telegram.
- **NOT_RUN:** el medidor de riesgo no representa un nivel medido (es ilustrativo); porcentajes de más de 100 llenan el anillo entero.

### V-321ω7 · Escena de comentarios

- **Qué:** a petición del usuario, escena «comment» cuando la voz pide comentar: tres bocadillos de chat con barras que saltan alternando lados y un cuarto en el color del canal con los puntos de «escribiendo…».
- **Observado:** vídeo del peso, «Te leo en comentarios» (42–43 s): los bocadillos entran en cascada y el dorado con los tres puntos queda botando. El motor no toma el giro de `st.rot` (solo de animaciones): el pico del bocadillo se gira con una animación instantánea. Tests de detección y registro. Enviado por Telegram.
- **NOT_RUN:** en el modo noticia, la llamada a comentar suele caer en el cierre («cta»), que ya tiene su tarjeta; esta escena se ve cuando la frase va antes del cierre.

### V-321ω8 · Mercados emergentes y dos escenas por frase

- **Qué:** a petición del usuario, escena «emerging» (globo de líneas con barras que brotan). Como «mercados emergentes» iba en la misma frase que un porcentaje, las menciones pasan a ordenarse por dónde se dicen y un tramo puede llevar dos escenas (`mentions.ts`).
- **Observado:** vídeo del peso por fotogramas: 25 s medidor del porcentaje → 27–28,5 s globo con las barras brotando al decirse «mercados emergentes» → 32 s medidor de riesgo. El resto (periódico, calendario, moneda, comentarios) igual que antes. Tests de orden, tope de dos y detección. Enviado por Telegram.
- **NOT_RUN:** el reparto del tiempo entre dos escenas es proporcional a la posición en el texto (no a la hora exacta de la palabra).

### V-321ω9 · Vídeo de salarios mínimos (1970-2027), banderas oficiales y cifra que sigue a la línea

- **Qué:** vídeo pedido por el usuario sobre salarios mínimos europeos de 1970 a 2026 y lo previsto para 2027. Código nuevo: banderas oficiales en el panel (`flags.ts`, paquete `flag-icons` 7.2.3, MIT), la cifra del gráfico sigue a la línea punto a punto, el panel deja hueco a la fuente con cuatro filas, y el narrador ya no toma «salario mínimo» por una bajada.
- **Observado (datos):**
  - España, SMI al mes en 14 pagas: 3.600 pesetas = 21,6 € en 1970 (Business Insider, serie 1963-2020 republicada por La Pirenaica Digital); 2019-2026 contrastado con Eurostat `earn_mw_cur` (12 pagas × 12/14): 900, 950, 950, 1.000, 1.080, 1.134, 1.184 y 1.221.
  - 2027: +5,3 %, hasta 1.286 € en 14 pagas (Ministerio de Trabajo, vía búsqueda; 1.221 × 1,053 = 1.285,7).
  - Eurostat, 1.er semestre de 2026, en 12 pagas: Luxemburgo 2.704, Alemania 2.343, España 1.425, Bulgaria 620. Cinco países sin salario mínimo legal (Dinamarca, Italia, Austria, Finlandia, Suecia; EURES).
  - La causa de la pérdida de poder de compra: entre enero de 2009 y diciembre de 2016 el SMI subió un 5 % (624 → 655,2) y la inflación un 11,6 % (Business Insider).
  - **Límite:** en 1970 no hay serie europea comparable (Eurostat empieza en 1999; Alemania tiene salario mínimo desde 2015): el gráfico largo es el de España y Europa entra como comparación de 2026.
- **Observado (vídeo, 65,6 s):** fotogramas revisados: gráfico 1970-2026 con la cifra a la par de la línea (230 hacia 1985, 464 hacia 2004); medidor del 5,3 %; periódico «Business Insider»; panel con las cuatro banderas (España con escudo); comentarios. Corregido por el camino: pie del gráfico en dos líneas, fuente del panel sobre la cuarta fila y cara de preocupación en «salario mínimo». Enviado por Telegram con nota para publicar.
- **NOT_RUN:** el dato de 2021 usa 950 (Eurostat a 1 de julio; el SMI subió a 965 en septiembre de ese año).

### V-321ω10 · Revisión DDD en dos iteraciones del código reciente y README con el catálogo de animaciones

- **Qué:** reparto por capas (dominio ← composición ← aplicación) del código añadido en los vídeos de bolsa, sin cambiar comportamiento, y diagrama pixel nuevo en el README.
- **Iteración 1 (propia):** panel de empresas partido en `domain/company-timing.ts` (cuándo), `composition/company-panel.ts` (dibujo) y `application/build/companies.ts` (orquesta); `figures` y `data-sentence` al dominio.
- **Iteración 2 (revisor independiente, solo lectura, 12 hallazgos):** aplicados los de bajo riesgo: el «?» pequeño del narrador pasa a `composition/narrator-mark.ts` y usa la cuadrícula de `brand/mascot.ts` (había una copia); los colores del nombre del canal quedan en un solo sitio (`brand/colors.ts`) y el dominio ya no contiene colores (`keyed` los recibe); `chart-sync`, `data-context` y `mentions` pasan al dominio (reglas puras); `fold`/`escapeRegExp` salen de `@cms/domain/text` (nuevo `foldAlnum`); el prompt de WebGL ya no lleva el nombre de un canal concreto.
- **Observado:** `tsc` sin errores, `npm run lint` salida 0, suite completa 164 ficheros, 1.414 pruebas pasan y 3 omitidas (incluye capas DDD, convenciones y demo). `scripts/demo/pixel-diagrams.py` regenera los tres diagramas anteriores idénticos byte a byte y añade `animaciones-pixel.png` (revisado a la vista).
- **NOT_RUN:** no se volvió a renderizar un vídeo tras los movimientos (lo cubren las pruebas del plan). Hallazgos del revisor sin aplicar: duplicaciones dentro de `timeline.ts` (una cambia comportamiento: el tiempo de escritura del código se calcula de dos formas), dibujo en `text-layers.ts`, formato de cifras repetido entre paquetes, `COMPANY_SITES` paralela al catálogo, `data-scenes.ts` (612 líneas), `chart.ts` (416 líneas) y lógica en `scripts/course/short-market.mts`.

### V-321ω11 · Repositorio sin el nombre del canal ni sus cifras de audiencia

- **Qué:** a petición del propietario, `docs/RECETA.md` queda anonimizada («Rendimiento actual de un canal»: proporciones redondeadas y patrones, sin nombre, títulos, fechas ni cifras absolutas) y el identificador del canal se sustituye por términos neutros en código, panel, pruebas, herramientas y documentos («formato de bolsa (dossier)», «canal de bolsa», plantilla `CONTEXT_TEMPLATE_MARKET`, botón «Usar plantilla de bolsa», marca de ejemplo «Canal de Ejemplo» en las pruebas).
- **Observado:** búsqueda del nombre (junto y separado, sin distinguir mayúsculas ni tildes) en el árbol de trabajo sin `node_modules`: 0 apariciones. `tsc` sin errores, lint salida 0, suite completa 164 ficheros, 1.415 pruebas pasan y 3 omitidas; demo del panel regenerada.
- **Historial reescrito (con el visto bueno expreso del propietario):** `git filter-repo` sobre un clon aparte: sustitución del nombre en contenido y mensajes, y las versiones antiguas de `docs/RECETA.md` fuera del historial (la anonimizada se añade en un commit nuevo). Comprobado antes de subir: árbol final idéntico al anterior, 0 apariciones del nombre o de las cifras en los 442 commits y en sus mensajes, `git fsck` limpio. Subido con `--force-with-lease` a `main` y a la rama de desarrollo.
- **Límite:** los commits antiguos siguen alcanzables en GitHub por otras vías que no se han tocado: dos ramas viejas, la referencia del PR n.º 1 y las copias o bifurcaciones que alguien hubiera hecho. Los commits intermedios reescritos no tienen por qué pasar sus pruebas (el texto sustituido puede no casar con ellas). El nombre real del canal sigue siendo configuración (`CHANNEL_BRAND`), fuera del repositorio.

### V-321ω12 · Dossier: escenas al ritmo de la voz, portada de marca con gancho y ETF que no es el precio

- **Qué:** el propietario envió un vídeo de dossier (33 s, «impacto del precio de la harina») que «no sigue el guion y no aplica la portada acordada».
- **Observado (su vídeo, fotogramas cada 2 s):** sin portada de marca (abre el gancho «+0,6 %»); el gráfico del petróleo se ve mientras la voz habla del S&P 500 y de la reunión, el del oro mientras habla del trigo, la comparativa con el maíz y el balance y el veredicto mientras se dicen el oro y el petróleo. Causa: el dossier repartía las escenas por pesos en orden fijo y suprimía la portada si había cifra-gancho.
- **Cambios:** `dossier-plan/voice.ts` (cada escena entra con la frase que la nombra); portada de marca también con gancho cuando hay `brand`; `dossierFacts` presenta un instrumento con `proxy` como fondo cotizado («su cotización NO es el precio de…»).
- **Observado (reproducción con el mismo guion, voz real y series SINTÉTICAS rotuladas como tales):** orden gancho → reacción del S&P 500 (al decirlo) → balance con la noticia del maíz y el trigo (al decirlos) → oro (al decirlo) → petróleo (al decirlo) → firma; portada de marca en el primer fotograma. Suite completa: 164 ficheros, 1.417 pruebas pasan y 3 omitidas; lint salida 0.
- **NOT_RUN:** no se ha regenerado el vídeo en la instalación del propietario (necesita `git pull` y reconstruir). No se ha probado con un modelo real que el nuevo texto del ETF cambie lo que escribe. Sin tocar: el guion atribuye el movimiento del S&P 500 a una reunión agrícola (el dossier relaciona cualquier hecho con fecha con el índice, sin prueba de causa) y la escena de reacción pisa la fecha con el rótulo cuando este ocupa dos líneas.

### V-321ω13 · Dossier: valores del tema por el plan del modelo, día normal sin «reacción», contexto (calendario, información) y veredicto

- **Qué:** el propietario preguntó por qué un vídeo sobre trigo y harina mostraba petróleo y oro, pidió una solución genérica apoyada en el modelo (no una lista fija), y que el dossier usara el calendario y el icono de información; además avisó de que la «g» de la portada se cortaba.
- **Causa observada:** el dossier grafica los valores del catálogo que las noticias nombran; trigo y maíz no estaban y bastaban dos menciones de pasada para que entraran petróleo y oro.
- **Cambios:** `lookupAsset` (Yahoo, cualquier tipo de activo, por nombre de mercado) y campo `assets` en el plan del modelo; filtro de relevancia (≥ 25 % del más nombrado); trigo y maíz (futuros de Chicago) en el catálogo; fila `quiet` cuando el movimiento es menor que el doble de la mediana diaria; `dossier-plan/context.ts` (escenas de contexto); +3 s para el veredicto si no cabe; rótulo de dos líneas sin pisar la fecha; caja de línea 1,2 en la palabra grande de la portada.
- **Observado:**
  - Búsqueda real en Yahoo: «wheat» → `ZW=F`, «copper» → `HG=F`, «natural gas» → `NG=F`, «cocoa» → `CC=F`, «DAX» → `^GDAXI`, «bitcoin» → `BTC-USD`; «trigo» o «cobre» en español no devuelven el activo (por eso el plan lleva el nombre de mercado en inglés).
  - Series reales (14/12/2026): trigo 558 ¢/bushel y maíz 443-444 ¢/bushel (se movió durante la prueba); S&P 500 el 30/11/2026: +0,65 %, con mediana diaria de 0,51 % → marcado como día normal.
  - Vídeo de prueba (34 s, voz real, guion escrito a mano con esas cifras): portada de marca con «trigo» entero → gráfico del trigo → maíz → calendario con el 30 de noviembre marcado → «Ese día en bolsa» → icono de información → veredicto → firma.
  - Pruebas: renderer y convenciones 398 pasan; dossier, market, ai, contracts, API del dossier y raíz 353 pasan; lint salida 0. La suite completa pasó (1.421) antes de añadir las escenas de contexto; después solo se relanzaron esos grupos.
- **NOT_RUN:** el plan con un modelo real (que proponga `assets` bien para un tema cualquiera) y el flujo completo en la instalación del propietario. Los futuros de Chicago no son el precio de París que citan las noticias europeas: el nombre lo dice («Chicago»), pero el guion puede mezclar ambas cifras si la noticia da euros por tonelada.

### V-321ω14 · Revisión del motor de voz Qwen3-TTS aportado por el propietario

- **Qué:** el propietario subió la implementación (commits `97c8c99`, `2ddbd9b`, `4d250d6`): servicio local `packages/tts/py/qwen_tts_server.py` (Qwen3-TTS con clonación de voz y tiempos por palabra alineados con Whisper), adaptador `packages/tts/src/qwen.ts`, `TTS_PROVIDER=qwen` por defecto con Edge TTS de respaldo y servicio «tts» en Docker (perfil «qwen», GPU NVIDIA).
- **Observado (lectura del código):** el texto no sale del equipo con Qwen; si el servicio falla, no está configurado o no habla el idioma, se usa la voz equivalente de Edge y el worker lo avisa en el registro; los audios de referencia quedan fuera del repositorio (`tts-voices/` en `.gitignore`); el servicio valida voz e idioma y limita el texto a 6.000 caracteres.
- **Observado (ejecución):** tras integrarlo fallaban 2 pruebas: una expectativa antigua de `tts.test.ts` (el resultado lleva ahora `engine`) y el trinquete de complejidad (`synthesizeParallel`, 23 > 20). Corregido extrayendo `sourceOf` y `engineOf`. Suite completa: 166 ficheros, 1.429 pruebas pasan y 3 omitidas; lint salida 0.
- **NOT_RUN (aquí no hay GPU):** el servicio real, la calidad y el acento de las voces, la precisión de los tiempos de Whisper frente a los de Edge, el consumo de memoria gráfica junto a Ollama y la imagen de Docker. Solo se han ejecutado las pruebas con el servicio simulado.
- **A decidir por el propietario:** las voces son clones a partir de una grabación; hace falta el permiso de la persona grabada (o usar una voz diseñada). El vídeo ya rotula «Voz sintética generada por IA».

### V-321ω15 · «Bolsa: analizar tema»: lo del formato de noticias que faltaba en el dossier y valores predefinidos

- **Qué:** el propietario no veía en los vídeos de «Bolsa: analizar tema» la entrada, el calendario, los porcentajes…, observó que el plan traía a veces «instruments» predefinidos y pidió mini monedas al nombrar «centavos de dólar».
- **Causa observada (código):** el dossier tiene su propio plan de render (`buildDossierNativePlan`) y no pasaba por las etapas del formato de noticias: sin narrador marioneta, sin relevo de la portada y, hasta V-321ω13, sin escenas de contexto. En el plan del modelo, el único ejemplo llevaba `"instruments":["IBEX 35"]` y la lista de ejemplos del campo nombraba «IBEX 35», «Santander», «EUR/USD»; además `pickInstrument` daba prioridad al plan sobre las noticias, así que un modelo que copiaba el índice del ejemplo medía los hechos con él (la reunión agrícola contra el S&P 500).
- **Cambios:** prompt del plan con dos ejemplos (uno sin índice) y la orden de no copiarlos; `pickInstrument` prefiere un valor del plan que las noticias nombren y, si no, el más nombrado; prompt del guion del informe: apertura con el protagonista si no hay cifra-gancho, cada cosa en un bloque nombrándola, fechas y fuentes dichas para que salgan sus escenas, sin «reacción» en un día normal y sin añadir valores; narrador marioneta y relevo en el dossier; mini monedas; título del gráfico sin el ticker repetido.
- **Observado:** vídeo de prueba (34 s, trigo y maíz reales de Yahoo): portada de marca → marioneta arriba a la derecha en todas las escenas → mini monedas «¢» saltando del precio a los 3,5 s («centavos de dólar») → calendario → «Ese día en bolsa» → icono de información → veredicto. Suite completa: 166 ficheros, 1.430 pruebas pasan y 3 omitidas; lint salida 0.
- **NOT_RUN:** el plan y el guion con un modelo real (que deje de copiar el ejemplo y que siga el orden pedido); la instalación del propietario.

### V-321ω16 · Una sola apertura y las mismas animaciones de contexto en todos los formatos

- **Qué:** el propietario vio que cada formato abría con un criterio distinto y pidió la apertura acordada en todos (portada con mascota, titular y cabecera; relevo con giro de la mascota y diagonales) y las animaciones del catálogo (calendario, etc.).
- **Causas observadas (código):** (1) `docker-compose.full.yml` no pasaba `CHANNEL_BRAND` a los contenedores ni estaba en `docker.env.example`: en Docker el nombre del canal llegaba vacío; (2) sin nombre, la portada era otra (sin mascota, diagonales ni relevo, y con fundido); (3) el dossier con cifra-gancho no tenía portada; (4) las escenas de mención solo se aplicaban al partir escenas largas o en vídeos con gráfico de bolsa, no cuando el plan de escenas venía del modelo.
- **Cambios:** `finishCover` monta siempre la portada completa (el nombre solo añade la cabecera) y sale en cortina; el narrador hace el relevo con o sin nombre; el dossier abre siempre con portada y sin subtítulos hasta acabar el gancho; `mentionPass` como regla general; `CHANNEL_BRAND` y `VIRAL_*` en el compose y `CHANNEL_BRAND` en los ejemplos de entorno; prueba que lo exige.
- **Observado:** mismo guion y voz renderizados como noticias, tutorial y dossier, con y sin nombre de canal (fotogramas cada 0,4-0,5 s de los primeros 4,4 s): los tres abren igual (titular, mascota grande, diagonales; cabecera solo con nombre), la mascota vuela en arco y la portada sube; después, narrador arriba a la derecha. En noticias, la frase «El 30 de noviembre…» muestra el calendario. Suite completa: 166 ficheros, 1.437 pruebas pasan y 3 omitidas; lint salida 0.
- **NOT_RUN:** la instalación en Docker del propietario; el motor HyperFrames (respaldo) y la sección WebGL creativa, que tienen su propio render y no usan esta portada. La paleta sigue dependiendo del formato y la categoría (verde en economía, dorado en bolsa): no se ha unificado.

### V-321ω17 · Vídeo «Rusia reclama a Google 1,2 trillones de dólares» y cifras sin unidad que no se comparan

- **Qué:** vídeo pedido por el propietario a partir de una publicación de una red social (captura). Antes de hacerlo se contrastó la noticia.
- **Observado (fuentes):** UNITED24 Media, citando a The Moscow Times (18/02/2026): el Tribunal Supremo ruso mantuvo la orden de pagar 91,5 «quintillion» de rublos (≈ 1,2 «quintillion» de dólares, escala corta: 10^18, en español trillones); el Tribunal de Arbitraje de Moscú fijó la cifra en primavera de 2025; el litigio viene de 2020 (Tsargrad y RIA FAN, cuentas de YouTube bloqueadas); multa diaria de 100.000 rublos que se duplicaba cada semana; la filial rusa quebró en octubre de 2023; PIB mundial ≈ 100 «trillion» de dólares (10^14, 100 billones) según el Banco Mundial.
- **Observado (cálculo propio):** 1,2 × 10^18 ÷ 10^14 = 12.000 veces el PIB mundial. Las fuentes y la publicación dicen «un millón de veces»: no sale de sus propias cifras. La publicación decía además «quintillones» (en español, 10^30) y presentaba como reciente un fallo de febrero.
- **Vídeo (55 s, formato de noticias, voz Edge):** portada de marca, escena de fuente para «Según el Banco Mundial», cifras, comentarios, resumen y cierre. No se retrata a ninguna persona ni se usa el logotipo de Google. Enviado por Telegram con nota para publicar.
- **Arreglo:** el cierre enfrentaba «100.000» (rublos al día) con «12.000» (veces) por no tener unidad ninguna de las dos; el director ya no compara cifras sin unidad.
- **NOT_RUN:** no se ha leído el documento judicial original (solo prensa que lo cita).

### V-321ω18 · Tres vídeos «Historias de la bolsa» y el día de una fecha que no es una cifra del gráfico

- **Qué:** tres Shorts pedidos por el propietario (una operación ruinosa, el nacimiento de una burbuja, la caída de una empresa invencible), con todas las animaciones del catálogo y la marca del canal.
- **Historias y datos (prensa y enciclopedias vía búsqueda; series de Yahoo Finance descargadas y comprobadas):**
  - Barings (1995): terremoto de Kobe el 17/01/1995; Nikkei 225 en 19.241,32 ese día, 17.785,49 el 23/01 y 16.808,70 el 27/02 (Yahoo `^N225`); pérdidas de 827 millones de libras (Banco de Inglaterra, citado por el Banco de la Reserva de Australia); administración el 26/02/1995 y venta a ING por 1 libra.
  - Burbuja puntocom: Netscape debutó el 09/08/1995 a 28 $ y cerró a 58,25 $; Nasdaq Composite 1.005,10 ese día, máximo 5.048,62 el 10/03/2000 y 1.114,11 el 09/10/2002 (Yahoo `^IXIC`, coincide con la prensa): −77,9 %; «78 % en 30 meses» según Kiplinger.
  - Nokia: ADR en Nueva York, cierres mensuales (Yahoo `NOK`): máximo 39,72 $ en octubre de 2007 y mínimo 2,07 $ en junio de 2012 (−94,8 %); Microsoft anunció el 02/09/2013 la compra del negocio de móviles por 5.440 millones de euros; «14 años de supremacía» (IEEE Spectrum).
- **Observado (vídeos de 54-57 s, fotogramas cada 2,6 s):** portada de marca con mascota y relevo; calendario en cada fecha con día; gráfico real al ritmo de la voz; periódico o informe con el nombre de la fuente; moneda y billetes (£, $, €); medidor de porcentaje; medidor de riesgo; comentarios; tarjeta final. Enviados por Telegram con nota para publicar.
- **Arreglo:** «El 29 de junio de 2007…» se tomaba por una frase de datos porque 29 cae en el rango del gráfico (2-40 $) y salía el gráfico en vez del calendario; el día de una fecha ya no cuenta como cifra del gráfico (`data-sentence.ts`).
- **NOT_RUN / sin fuente contrastada aquí:** el año de fundación de Barings (1762) y la fecha de venta del iPhone (29/06/2007) son de conocimiento general, no salieron en las búsquedas; la cuota de mercado de Nokia no se dice porque las fuentes discrepan (40-51 %).

### V-321ω19 · Destello de impacto en WebGL superpuesto por el motor nativo

- **Qué:** el propietario pidió «algo sutil en WebGL que dé el punch» y los tres vídeos de historias con la voz clonada.
- **Hecho:** shader WebGL 2 propio (`tools/webgl-fx/impact.html`: anillo con franja cromática, chispas y fogonazo, 1,2 s) grabado con Playwright (Chromium con SwiftShader) y ffmpeg a `packages/renderer/assets/fx/impact.mp4` (18 fotogramas, 82 KB); el motor nativo lo superpone con mezcla «screen» (`native/composition/fx.ts`; `draw.rs` aplica ahora `blend` también a los clips) cuando el «?» grande aterriza y releva al narrador. `viral.punch: false` lo quita.
- **Observado:** fotogramas del relevo (2,6-3,5 s) del vídeo de Barings: el anillo se abre alrededor del narrador y se apaga en ≈ 1 s sin recuadro visible ni texto tapado. `cargo test --release`: 33 pasan. Suite completa: 1.437 pasan y 1 fallaba (una prueba que exigía que no hubiera ningún clip sin sticker); ajustada para admitir solo el destello propio y relanzada: 37 de 37 en su fichero. Lint salida 0.
- **NOT_RUN:** la voz clonada (Qwen3-TTS): aquí no hay GPU ni los audios de referencia, y no hay ningún equipo del propietario conectado a la sesión. `scripts/course/short-market.mts` acepta ahora `VOICE=qwen:rayan` y `QWEN_TTS_URL`; se le enviaron los datos y guiones para regenerarlos en su equipo, sin probar allí. Tras el ajuste de la prueba no se relanzó la suite completa.

### V-321ω20 · Series históricas, guionista con la serie, autocorrección analítica y revisor de fotogramas

- **Qué:** lo que le faltaba al panel para sacar vídeos como las tres «Historias de la bolsa» hechas a mano: gráfico de un periodo del pasado, un guionista que conoce la serie y las animaciones, correcciones que salen de una cuenta y una revisión de la imagen renderizada.
- **Hecho:** `packages/market/src/historic.ts` (ventana de fechas del texto, índices mundiales reales, descarga por fechas, aligerado conservando los días citados); `apps/workers/src/historic-facts.ts` (bloque de cierres reales para el modelo) y su uso en el guion y en el render; `ANIMATION_GUIDE` en todos los guiones; `packages/dossier/src/analytic.ts` (cierre con fecha, porcentaje entre cierres, «N veces»), aplicado tras la revisión del guion; `packages/renderer/src/frame-review.ts` y su hoja en el editor del panel; el titular de la portada cuenta sus líneas partiendo por palabras (la mascota ya no tapa la tercera).
- **Observado:**
  - Con los guiones de las tres historias y Yahoo real: ventanas 28/12/1994-09/03/1995 (Nikkei, 49 puntos), 20/07/1995-18/10/2002 (Nasdaq Composite, 187 puntos) y 11/06/2007-12/09/2013 (Nokia, 201 puntos); los días citados se conservan (el 2/9/2013, festivo en EE. UU., pasa a la sesión del 3) y los cierres del bloque coinciden con los dichos (19.241, 17.785, 16.809; 1.005, 5.049, 1.114). La autocorrección no toca esos guiones.
  - Revisor de fotogramas sobre cinco vídeos reales del motor (tres historias, el de Google y un dossier): ningún aviso (sin falsos positivos); medidas de referencia: detalle de la zona de escena 11-89 (5,6 en un único fotograma de transición del dossier), diferencia entre fotogramas mediana 2,2-3,6.
  - Portada con un titular de tres líneas: la mascota queda debajo del titular.
  - Suite completa: 169 ficheros, 1.455 pruebas pasan y 3 omitidas; tras el último retoque de lint se relanzaron `tests` y `packages/market` (190 pasan). Lint salida 0.
- **NOT_RUN:** el flujo entero con un modelo real (que escriba el guion con el bloque de la serie y la guía de animaciones); el panel en un navegador (la hoja de fotogramas en el editor está probada solo por las pruebas del panel y la demo regenerada); la instalación del propietario. Límites: solo Yahoo para las series históricas (una fuente no oficial, sin segundo contraste); el revisor mide la imagen, no lee texto (no detecta un rótulo tapado: eso se corrige en origen cuando se conoce la causa).

### V-321ω21 · Modo «Historias de bolsa», paleta fija del canal y primer fotograma

- **Qué:** el propietario pidió el modo que propone casos reales para una idea genérica y una revisión del primer fotograma y de los colores.
- **Primer fotograma y colores (observado en cuatro vídeos reales, fotograma 0):** cada formato salía de un color (ámbar en los Shorts de bolsa, verde en noticias de economía, amarillo oliva en el dossier) y en el dossier el pie «Datos: … / Voz sintética…» se pintaba sobre la cara de la mascota. Cambios: `CHANNEL_PALETTE` (config, compose y ejemplos de entorno) fija la paleta de todos los formatos; el pie del dossier no se ve durante la portada. Observado tras el cambio con `terminal`: noticias, tutorial y dossier abren con el mismo fotograma (salvo el antetítulo del dossier) y el pie ya no pisa a la mascota.
- **Historias:** `proposeStories` (modelo: caso, artículo, activo y años; sin cifras), `/v1/admin/sources/stories` (comprueba artículo de Wikipedia y serie; descarta el caso sin artículo), `/stories/create` (artículo con Wikipedia como fuente y la historia guardada en `story:<id>`), uso de esa historia en el guion (`historicBlock`) y en el render (`storyChart`), y botón y tarjeta en el panel.
- **Observado:** con una historia guardada del Nikkei 225 (1994-1995) y un texto de fuente con «17 de enero de 1995» y «26 de febrero de 1995», el bloque para el guionista da los cierres reales 19.241 y 16.809 (el 26 fue domingo: sesión del 27) con datos reales de Yahoo. Suite completa: 171 ficheros, 1.461 pruebas pasan y 3 omitidas; lint salida 0; demo del panel regenerada.
- **NOT_RUN:** el modo con un modelo real (qué casos propone y si son reales) y con Wikipedia real: aquí no hay Ollama y Wikimedia está bloqueada en el sandbox, así que modelo y Wikipedia van simulados en las pruebas. El panel en un navegador. La instalación del propietario.

### V-321ω22 · Tarjetas «pixel» del panel con `border-shape`

- **Qué:** el propietario propuso usar `border-shape` para el diseño. Se aplica en el panel `/admin` (los vídeos los pinta el motor Rust, no CSS): clase `.px-card` con esquinas escalonadas en los casos de «Historias de bolsa» (con ficha numerada, alternando cian y magenta) y en la hoja de fotogramas del editor.
- **Por qué `border-shape` y no `clip-path`:** el borde, el fondo y la sombra dura siguen los escalones; con `clip-path` la sombra se recorta y el borde no dobla la esquina.
- **Observado:** Chromium 158 local, `CSS.supports("border-shape: inset(0)")` = `true`; capturas de las tres tarjetas con el `app.css` real en tema oscuro y claro: escalones, borde y sombra correctos, texto sin recortar. Pruebas del panel (a11y, UX, arquitectura), convenciones e historias: 67 pasan; lint salida 0; demo regenerada.
- **Mejora progresiva:** todo va dentro de `@supports (border-shape: inset(0))`; fuera queda la tarjeta de esquinas redondeadas. Según la documentación consultada, solo Chrome/Edge ≥ 147 lo entienden (Firefox y Safari, no).
- **NOT_RUN:** el aspecto de reserva en Firefox o Safari reales (aquí no hay); el panel completo en un navegador con datos reales; la hoja de fotogramas con `.px-card` solo se comprobó por CSS, no con una captura.

### V-321ω23 · `border-shape` en todas las tarjetas del panel

- **Qué:** el propietario pidió extender las esquinas escalonadas al resto de tarjetas. Dentro del mismo `@supports`, `.card`, `.kpi`, `.plat`, `.cn-card`, `.vm-card` y `.rv-card` comparten el polígono de `.px-card` con un escalón más fino (`--px: 4px`) y su borde neutro; solo `.px-card` y `.vm-card` recortan el contenido (las demás pueden contener desplegables).
- **Observado:** demo estática regenerada y servida en local, Chromium 158, tema oscuro: recorridas las 13 secciones y miradas las capturas de Panorama, Vídeos y Cuentas: escalones, sombra dura y bordes de aviso (`.attn`) correctos, sin texto recortado. Las `.kpi` pasan a llevar su color en los cuatro lados (antes solo arriba): con `border-shape` el borde se pinta de un solo color. Pruebas del panel, convenciones y demo: 69 pasan; lint salida 0.
- **Visto de paso (no es de este cambio):** la demo lanza `Cannot read properties of undefined (reading 'used')` en `features/shared/system.js` (`u.mem.used`): a la respuesta simulada del sistema le falta `mem`.
- **NOT_RUN:** tema claro en las pantallas completas (solo se vio en las tarjetas de «Historias», V-321ω22); las diez secciones restantes solo se recorrieron sin mirar su captura; Firefox y Safari reales; el panel con datos reales.

### V-321ω24 · Revisión de las tres vías: terminal (`cmspread`), panel (menú y marcas) y n8n (VPS y publicación en masa)

- **Qué:** el propietario pidió revisar las tres vías de uso y dio libertad para cambiar lo necesario delegando en subagentes. Cinco implementadores (uno por pieza) y una revisión independiente del conjunto antes de publicar.
- **Terminal:** `scripts/dev.ps1` pasa a `scripts/cmspread.ps1` como entrada única (dev, install, update, uninstall, demo, doctor, sync-env, start, stop, status, logs, panel y cualquier comando de la CLI), con `cmspread.cmd` y `scripts/cmspread.sh`. **Observado con PowerShell 7.4.6 descargado en el contenedor:** los ocho `.ps1` se analizan con 0 errores; `help`, acción desconocida (salida 1), `uninstall -RemoveVolumes -DryRun`, `install -Model … -DryRun`, `sync-env -Only docker -WhatIf` y `help:cli` hacen lo esperado; con un `install.ps1` de pega que imprime lo que recibe, `-Model:qwen3`, `-DryRun:$false`, una ruta con espacios y los interruptores llegan bien al script hermano. `bash scripts/cmspread.sh help|panel` funcionan.
- **Panel, menú:** de 13 entradas en 6 grupos a 9 en 4 (Trabajo, Contenido, Canal, Análisis); Guion de producto y WebGL son pestañas de «Crear», Feeds de «Noticias», Retención y Auditoría de «Análisis». **Observado en Chromium:** las 14 rutas cargan con su título y la entrada padre activa, los enlaces antiguos (`#/feeds`, `#/retencion`…) siguen valiendo, flechas/Inicio/Fin mueven entre pestañas, atrás y adelante funcionan, y a 390 px no hay desbordamiento. Corregido de paso: un `#/noticias/<uuid>` dejaba un id que abría después un editor de vídeo.
- **Panel, marcas:** perfiles de marca en `system_settings` (`brand:<uuid>`): nombre del canal, paleta, narrador, ritmo, barra, cámara e instrucción y duración del guion. La «Base calibrada» es la configuración actual, de solo lectura y duplicable; `applyBrand(config, base)` es idéntico a `config` (prueba). La marca se elige al crear cualquier vídeo (valor `brand:<id>` en el selector de contexto, sin tocar el contrato de los endpoints) o se marca una por defecto. **Observado:** en el flujo completo de workers con base de datos real, sin marca el render usa la paleta del guionista y anota «Base calibrada»; con una marca por defecto usa su paleta y la anota; el guionista recibe los segundos de la marca. Sección «Marca» vista en Chromium con la demo (lista, formulario, muestra de color), sin errores de consola.
- **VPS:** `scripts/vps/install.sh` (más `update`, `backup`, `uninstall`): genera `docker.env` con secretos, levanta el stack e importa UNA variante del bot. Por defecto sin puertos abiertos (bot por sondeo, panel por túnel SSH); con `--domain`, un Caddy público con ACME que solo reenvía `/webhook/*`. **Observado:** `docker.env` real en un directorio temporal (permisos 600, claves de 64 caracteres y una base64 de 32 bytes, segunda ejecución idéntica, ningún secreto en pantalla); `docker compose config -q` correcto con y sin el overlay; el importador genera la variante pedida y rechaza un valor inválido.
- **Telegram, publicación en masa:** el vídeo terminado ofrece «Publicar en todas (N)» y «Elegir cuentas» (un botón por cuenta). `accept` publica en las cuentas activas ahora, también las conectadas después del render, y cancela los envíos de las desmarcadas; el bot responde con la lista real. **Observado con PostgreSQL real:** cuenta activada después del render recibe el envío, la desmarcada no, aceptar dos veces no duplica, tres toques simultáneos no pierden ninguno; el código de los nodos nuevos se ejecuta en las pruebas y las dos variantes del workflow siguen idénticas salvo el disparador.
- **Revisión independiente (4 importantes y 7 menores, ninguno crítico; todos corregidos):** se podía publicar en una cuenta desmarcada (escritura sin bloqueo y conmutación por posición); «Publicar en todas» usaba la selección guardada; elegir «Base calibrada» heredaba el guion de la marca por defecto; la duración de una marca sin instrucción no se aplicaba; además, el reenvío de `-Nombre:valor` en PowerShell, `-Verbose`, la etiqueta accesible de las pestañas, errores de elección ignorados al crear, `/webhook-test/*` publicado y el cambio de modo del instalador.
- **Suite completa tras las correcciones:** 176 ficheros, 1.533 pruebas pasan y 3 omitidas; `tsc` sin errores; lint salida 0; formato correcto en 742 ficheros; demo del panel regenerada (38 respuestas, con una marca de ejemplo).
- **NOT_RUN:** Windows PowerShell 5.1 real (solo 7.4 en Linux) y los `.cmd`; un VPS real (levantar el stack, ACME, webhook, copias y restauración); n8n y Telegram reales (los nodos nuevos pueden necesitar ajustes al importar); un render real de punta a punta con marca en los motores nativo y HyperFrames (el flujo probado usa el render simulado de las pruebas); el selector de marca del asistente «Crear» y el formulario de marca guardando contra la API real en un navegador; `shellcheck` y `caddy validate` (no instalados); el GIF de la terminal de `docs/media` sigue mostrando el título antiguo.

### V-321ω25 · Demo de la terminal regrabada con el título `cmspread.ps1`

- **Qué:** el GIF, el MP4 y el póster de `docs/media/dev-terminal-demo*` seguían mostrando `dev.ps1` en la barra de la ventana (pendiente de V-321ω24).
- **Observado:** `scripts/demo/terminal.mts` (342 fotogramas) y `scripts/demo/record-terminal.cjs` ejecutados; el póster muestra «PowerShell · .\scripts\cmspread.ps1». La primera grabación sacó las barras duplicadas (`.\\scripts\\…`): el grabador escapaba de más, fallo que ya estaba en la versión anterior; corregido y regrabado.
- **Sigue siendo:** una sesión guionizada y simulada con el renderizador real de la terminal, no una ejecución de la API ni de los workers.

### V-321ω26 · Render real de punta a punta con una marca

- **Qué:** quedaba sin ejecutar (V-321ω24) un render real con marca; el propietario lo pidió.
- **Cómo:** un guion privado (no versionado) monta la API y los manejadores reales de los workers sobre una base de datos nueva: `POST /v1/admin/brands` (marca «Canal de Ejemplo»: paleta `terminal`, narrador grande, sin sonido, sin barra, cámara), `POST /v1/admin/topic/script` con `context: brand:<id>`, `editorialHandler`, aprobación del guion y `renderHandler` con voz real (Edge TTS) y el motor nativo real (Rust). El mismo guion se repite con `brand:base`.
- **Observado:** los dos acaban en `AWAITING_VIDEO_REVIEW` con audio y vídeo validados (1080×1920, h264 + aac, 38,8 s y 39,0 s; ≈ 37 s de proceso cada uno); `brand_used` anota «Canal de Ejemplo» y «Base calibrada». En los fotogramas: con marca, paleta ámbar de `terminal`, cabecera «Canal de Ejemplo» en la portada, narrador grande y sin barra de progreso; con la base, paleta verde de la categoría, sin cabecera, narrador pequeño y con barra. Escenas, textos, subtítulos y tarjeta final son los mismos en ambos.
- **Visto de paso (sin cambiar):** con nombre de canal, la mascota cruza por encima de la cabecera durante ≈ 0,3 s al salir de la portada (el relevo en arco hacia su esquina); antes y después la cabecera se lee entera.
- **NOT_RUN:** con el motor HyperFrames; con un guion escrito por el modelo (aquí es un guion completo, sin LLM); el dossier de bolsa y el tutorial con marca; desde el panel en un navegador.

### V-321ω27 · Ilustraciones de país (ciudad + bandera oficial) como fondo al nombrar un país

- **Qué:** el propietario pidió un set de ilustraciones de ciudades, una por país y con su bandera, ordenadas en el repo y usadas cuando un vídeo nombra el país.
- **Hecho:** 29 ilustraciones propias (formas planas, sin texto ni personas) en `packages/renderer/assets/countries/<iso>.jpg` con su `index.json`; las genera `scripts/countries/build.cjs` desde `scenes.cjs`. La bandera es el SVG oficial de `flag-icons` (no se dibuja a mano). `mentionedCountries` reconoce nombres de país y alias; el worker las pone de fondo (`COUNTRY_ART`, activo por defecto) y `VisualInput.mention` hace que el motor nativo enseñe cada una cuando la voz dice el país (`photoSlots`).
- **Observado:** hoja de contacto mirada entera (29 escenas, cada una con su bandera correcta). Render real de punta a punta (API, workers, Edge TTS, motor nativo) de un guion que nombra Venezuela y Argentina, creado «sin imágenes de fondo»: los registros anotan `país: ve` y `país: ar` con licencia propia; en los fotogramas, la de Venezuela abre el vídeo y la de Argentina entra en la frase «Es el caso de Argentina»; el pie dice «Ilustración propia». Las cifras del guion de la prueba salen de Yahoo Finance (USD/VES 264 → 937 en un año; USD/ARS 104,5 en enero de 2022 → 1.628).
- **Suite completa:** 178 ficheros, 1.542 pruebas pasan y 3 omitidas; `tsc` sin errores; lint salida 0; tras trocear las escenas en ficheros por región, las imágenes regeneradas son idénticas (mismo md5).
- **Límites decididos:** solo nombres de país (ni gentilicios ni monedas); no se usan con fondos elegidos a mano, ni en el dossier ni en las clases; son esquemáticas (evocan la ciudad, no la reproducen).
- **NOT_RUN:** con el motor HyperFrames (ahí entran por turno, no con la voz); en el panel (vista previa de fondos del editor con una ilustración); con «parallax»; los otros 27 países en un vídeo.

### V-321ω28 · Ilustraciones de país también en el dossier y en las clases

- **Qué:** el propietario pidió abrir las ilustraciones de país (V-321ω27) al dossier de bolsa y a las clases.
- **Hecho:** el worker da a esos dos formatos solo las ilustraciones de los países nombrados (nunca fotos de búsqueda ni elegidas a mano). El motor las pinta tenues: en el dossier, sobre el degradado y debajo de todas las escenas (opacidad 0,24); en la clase, opacidad 0,32 y el fondo tranquilo de la clase se sigue viendo (no se corta como con una foto opaca). `photoLayers` reparte el código de las fotos entre los dos formatos.
- **Observado:** render nativo real de los dos formatos con la misma voz real (el guion del trigo y el maíz, que nombra París) y la ilustración de Francia ligada a esa mención: en los fotogramas se intuyen la Torre Eiffel y la bandera detrás; el gráfico del trigo, la tarjeta «ESE DÍA EN BOLSA», las cifras y la vela del concepto «soporte» se leen igual. Pruebas: dossier y clase con ilustración (opacidad, orden de capas, recuento), y el worker sin búsqueda en esos formatos.
- **Límite de la prueba:** la ilustración se pasó al motor a mano (la detección del worker se prueba aparte); «París» es una ciudad, no un país, así que el worker no la habría elegido por sí solo.
- **NOT_RUN:** un dossier o una clase de punta a punta (API → worker) que nombre un país; HyperFrames.

### V-321ω29 · Servicio Qwen3-TTS en Docker: «SoX could not be found!»

- **Qué:** el propietario vio en el contenedor `tts` `/bin/sh: 1: sox: not found` y «SoX could not be found!».
- **Causa (comprobada en PyPI):** `qwen-tts-hf 0.1.1.post1` (dependencia de `faster-qwen3-tts`) declara `sox`, el envoltorio de Python que al importarse busca el programa `sox`; la imagen `python:3.12-slim` no lo trae.
- **Arreglo:** el Dockerfile instala `sox` con `apt-get` desde el repositorio oficial de Debian (paquete 14.4.2+git20190427), junto a ffmpeg. Nada de binarios descargados a mano. Prueba en `tests/scripts.test.ts`.
- **NOT_RUN:** construir la imagen y arrancar el servicio (aquí no hay demonio de Docker ni GPU); que el aviso desaparezca hay que verlo en la instalación del propietario.

### V-321ω30 · Esquema exacto de la respuesta para el modelo local

- **Qué:** el propietario aprobó pasar al modelo local el esquema exacto de cada respuesta (salida estructurada) en lugar de pedir «solo JSON».
- **Hecho:** `llmSchema()` convierte el contrato de zod (forma de entrada) a JSON Schema y le quita longitudes, patrones, formatos y límites numéricos; `chat()` lo manda en `format` (Ollama) o en `response_format: json_schema` (dialecto OpenAI). Si el servidor responde 400 se repite sin esquema y se recuerda por servidor; `LLM_SCHEMA=off` lo desactiva. Lo usan análisis editorial, plan de tema, plan de investigación, informe contrastado e historias.
- **Observado:** los cinco esquemas simplificados se convierten a gramática con el conversor de llama.cpp (copia en Python de `llama-cpp-python` 0.3.38, `json_schema_to_gbnf`): todos sin error (análisis editorial 49 KB / 315 reglas; los demás < 2,1 KB). Sin simplificar, el del análisis editorial **falla** (el patrón del SVG) y el del informe contrastado sube a 117 KB. Pruebas: cuerpo de la petición en los dos dialectos, vuelta a «solo JSON» tras un 400 (y no reintentar el esquema), otros errores no se esconden, `LLM_SCHEMA=off`.
- **Suite completa:** 179 ficheros, 1.553 pruebas pasan y 3 omitidas; `tsc` sin errores; lint salida 0.
- **NOT_RUN:** con Ollama, llama-server, LM Studio o Strata reales y un modelo real (aquí no hay modelo): ni la calidad de las respuestas ni la velocidad con la gramática; si LM Studio o Strata aceptan `strict: true` (si no, el 400 lleva a «solo JSON»).

### V-321ω31 · Esquema exacto también para el revisor, el director y las clases; aviso de frecuencia de Qwen3-TTS

- **Esquema:** el propietario pidió extender V-321ω30. Nuevos contratos: `ApplyReply` (`{guion, titulo, resumen}`) y `CheckReply` (`{cumple, falta}`) en `apps/api/src/revise.ts`, `DirectorBrief` para el director y `TutorialBlock` (`{frases:[{rol,texto}]}`, `rol` limitado a los seis papeles) para cada bloque de la clase. La lectura tolerante de antes se mantiene. **Observado:** los cuatro esquemas convierten a gramática con el conversor de llama.cpp (`llama-cpp-python` 0.3.38) sin error (≤ 6,4 KB); una prueba comprueba que guionista, revisor y director piden cada uno su esquema, y otra que la clase lo pide solo en los bloques.
- **Aviso del TTS («Could not infer sample rate from base model; defaulting to 24000 Hz»):** leído en el código de `faster-qwen3-tts` 0.5.4 (`model.py`, `_infer_sample_rate`): busca el atributo `sample_rate` y el tokenizador de `qwen-tts-hf` 0.1.1.post1 lo expone como `output_sample_rate` (= 24000); el valor por defecto coincide con la frecuencia real (qwen-tts afirma `sr == 24000`). Inofensivo: el servidor calla solo ese mensaje (filtro del registrador probado en Python: el resto de avisos sale) y avisa si la frecuencia no fuera 24 kHz.
- **NOT_RUN:** modelo real con los nuevos esquemas; el servicio de voz arrancado con el filtro (sin GPU ni Docker aquí).

### V-321ω32 · Inspirarse en referencias: por qué funcionan otros vídeos → receta propia

- **Qué:** el propietario pidió montar una marca a partir de contenido que funciona sin copiarlo: entender qué lo hace viral y recrear el mecanismo en vídeos propios.
- **Hecho:** paquete `@cms/inspiration` (datos públicos de gallery-dl → publicaciones; cada vídeo medido contra la mediana de SU cuenta; rasgos que distinguen a los que despegan: gancho escrito, duración, reacción ponderada, sonido, día y franja, temas; control anti-copia de 6 palabras), `viralRecipe` en `@cms/ai` (esquema exacto, reintento si copia y quitar lo copiado), ruta `POST /v1/admin/brands/inspire` y tarjeta en Marca con «Crear marca con esta receta» y «Crear vídeo con esta idea». gallery-dl 1.32.22 (GPL-2.0) en la imagen de Docker, como programa aparte.
- **Observado (red real, desde el contenedor):** TikTok sin sesión: 30 publicaciones de una cuenta pública de ejemplo en ≈ 25-37 s, con vistas, me gusta, comentarios, compartidos, guardados, seguidores, duración, sonido, temas y búsquedas sugeridas; 9 de 30 despegan (≥ 2× la mediana) y su duración mediana es 58 s frente a 100 s del resto. Instagram sin sesión: «usuario no encontrado» (se avisa como «pide iniciar sesión»); Reddit: 403 «bloqueado»; URL no https o de otra web: rechazada antes de ejecutar nada; sin gallery-dl: aviso. Panel real (API levantada con la base de datos de pruebas, Chromium): análisis completo en 37 s, informe, receta solo con datos (sin modelo aquí) y formulario de marca rellenado con la receta; sin errores de consola. El esquema de la receta convierte a gramática con el conversor de llama.cpp (2,4 KB).
- **Pruebas:** normalización (directorio y archivo juntos, foto de perfil fuera, sonido propio), ganchos con tildes, factor por cuenta, rasgos, informe, receta sin modelo, anti-copia, URLs y llamada a gallery-dl sin configuración; receta del modelo con reintento por copia; ruta con 400/422/modelo caído. Los datos de prueba son inventados (nada de terceros en el repo).
- **Suite completa:** 182 ficheros, 1.572 pruebas pasan y 3 omitidas; `tsc` sin errores; lint salida 0; demo del panel regenerada.
- **NOT_RUN:** la receta escrita por un modelo real; Bluesky, X, Threads, Pinterest y Tumblr; gallery-dl dentro de la imagen de Docker (no se ha construido aquí); lo que dice el vídeo y su ritmo de montaje (no se analizan: haría falta descargarlo).

### V-321ω33 · Vídeo «la deducción de 1.200 euros del BOE», comprobado dos veces contra el BOE

- **Qué:** el propietario pidió un vídeo sobre el titular «Es oficial en el BOE: la deducción de casi 1.200 euros que podrán solicitar millones de españoles en la Renta 2026-27», con el porqué y su alcance real, validado dos veces.
- **Validación 1 (norma publicada):** `BOE-A-2026-23604`, Real Decreto-ley 35/2026, de 10 de noviembre (BOE de 11/11/2026, descargado con la API de datos abiertos del BOE). Su disposición final primera redacta el art. 2.2.c) de la Ley 40/2003: se equipara a familia numerosa «La persona progenitora en situaciones familiares en que exista una sola con dos hijas o hijos»; el propio decreto dice que esa disposición produce efectos «a partir del 1 de enero de 2027». El decreto no menciona «1.200» ni ninguna deducción: el dinero sale de la ley del IRPF.
- **Validación 2 (legislación consolidada del BOE, independiente del texto anterior):** Ley 40/2003, art. 2: la versión vigente lleva la nota «con efectos de 1 de enero de 2027, por la disposición final 1.1 del Real Decreto-ley 35/2026»; la versión de 2015 solo equiparaba al «padre o la madre con dos hijos, cuando haya fallecido el otro progenitor». Ley 35/2006 (IRPF), art. 81 bis: hasta 1.200 euros anuales para quien forme parte de una familia numerosa conforme a la Ley 40/2003, y **ya antes** para el ascendiente «separado legalmente, o sin vínculo matrimonial, con dos hijos sin derecho a percibir anualidades por alimentos»; exige alta en la Seguridad Social o mutualidad, o cobrar desempleo o pensiones; se calcula por meses, con el límite de las cotizaciones; se puede pedir el abono anticipado.
- **Conclusiones del vídeo:** no son «millones»: el decreto cifra en casi 1,95 millones los hogares monoparentales (2020) y solo cuentan los de dos hijos, muchos de los cuales ya tenían la deducción; el motivo que da el decreto es el riesgo de pobreza o exclusión social del 50,6 % de los hogares de una persona adulta con hijos frente al 25,7 % del conjunto (INE 2025); y cuenta desde 2027 (no en la renta que se presenta en 2027). Cada cifra y fecha del guion se comprobó por programa contra esos textos.
- **Render real** (API, workers, voz real, motor nativo; marca con el nombre del canal, ilustración de España, fuente «boe.es»): 71,6 s. Errores vistos y corregidos antes de enviarlo: una escena de paro de Eurostat que nada tenía que ver (indicadores apagados en este vídeo), los esquemas «A dónde van los impuestos» y «Cómo se financian las pensiones» disparados por las palabras «IRPF» y «Seguridad Social» (nuevo ajuste `RENDER_FLOWS`, apagado en este vídeo), etiquetas deducidas mal («Millones», «Doble conjunto», «Anuales ¿Por qué») y un análisis con 9 escenas (el máximo es 8) que el render ignoraba en silencio. Enviado a Telegram (HTTP 200).
- **Pendiente (visto, sin cambiar):** el catálogo de esquemas se dispara por palabras sueltas sin mirar de qué habla la frase; un análisis inválido en el render se descarta sin avisar.

### V-321ω34 · Tres vídeos de criptomonedas (las más grandes, por qué subió y cayó el bitcoin, NFT), datos contrastados dos veces

- **Fecha de los datos:** 15/12/2026, hacia las 17:00 UTC. Guiones literales (se locutan tal cual), categoría economía, sin indicadores de Eurostat ni esquemas del catálogo.
- **Las más grandes (capitalización):** CoinGecko y CoinPaprika coinciden en el orden bitcoin (≈905.600 / 906.200 millones $), tether (≈171.800 / 171.700 M$), ether (≈169.500 / 169.600 M$), y después USDC, BNB, XRP y solana. Variación de bitcoin en 30 días −30,4 / −30,2 / −31,2 % y en un año −48,8 / −48,8 / −48,0 % (CoinGecko, CoinPaprika, Yahoo Finance); ether en un año −54,5 / −53,3 / −53,3 %; hyperliquid en un año +114,6 / +123,9 / +123,1 %. El guion redondea a la baja («un 30 %», «casi la mitad», «más de un 50 %», «más que duplicado»).
- **Por qué subió y por qué cae:** máximo de 126.080 $ el 6/10/2025 (CoinGecko y dos medios); aviso de la NSA y otras agencias sobre el cifrado poscuántico el 2/12 (tres medios), sin pruebas públicas de que se haya roto bitcoin (dos medios); por debajo de 50.000 $ el 4/12 por primera vez desde agosto de 2024 (dos medios; un tercero decía febrero de 2024: se evitó afinar más); más de 1.400 millones $ en liquidaciones (dos medios); salidas de los ETF de bitcoin en noviembre (dos medios, con cifras distintas: el guion solo dice «salió mucho dinero»); subida de tipos de la Reserva Federal el 9/12 (nota de prensa de la Fed y un medio); índice de miedo y codicia en 5 (API de alternative.me y un medio).
- **NFT:** precio suelo de CryptoPunks ≈27,98 ETH, Bored Ape ≈5,96 y Pudgy Penguins ≈2,22 (CoinGecko, API de estadísticas de OpenSea sin clave y NFTPriceFloor); CryptoPunk en dólares 38.813 / 38.713. En 30 días, medido en ether, casi plano (−1,8 a +1,8 %); en dólares, todos por debajo de −20 % (−21,4 a −24,4 %), porque el ether cayó ≈24 % en ese mes.
- **Errores encontrados en los renders y corregidos en el código (con test):**
  - Un guion literal que nombra un activo y fechas pasadas perdía su marca literal: se le anteponía la serie histórica y acababa en el modelo (fallaba sin modelo configurado). Ahora el texto literal no se toca (`apps/workers/src/handlers.ts`, test e2e).
  - `ensureDataScenes` añadía las escenas de cifras y cortaba con `slice(0, 8)`: se perdían las últimas escenas del plan (cohete, advertencia) y la última ilustración se quedaba ≈18 s. Ahora se quita la ilustración que menos guion cubre.
  - En vídeos con gráfico de mercado, el reparto gráfico/contexto descartaba los iconos del plan y los deducía por palabras («millones» → hucha). Ahora manda la escena del plan en ese tramo (iconos, o su cifra si la frase la dice); el icono genérico de la categoría ya no sustituye a nada.
  - Unidades que son palabras salían pegadas («172.000millones»): `withUnit` pone espacio; los símbolos (%, €) siguen pegados. En el resumen, un valor largo salta de línea dentro de su columna en lugar de pisar el rótulo.
  - Al partir una escena de cifra larga en tramos, un tramo sin idea propia heredaba una lista de iconos vacía: tarjeta en blanco 4 s («la Reserva Federal subió los tipos»). Ahora sigue el tramo anterior. Las subidas/bajadas sin icono propio (hucha por defecto) también se marcan como genéricas.
  - Etiquetas: «¿Por qué el bitcoin pasó de…?» daba el rótulo «Qué el bitcoin» (los interrogativos son ahora relleno). `ensureDataScenes` comparaba dos cifras de unidades distintas («28 ethers» frente a «39000 dólares», sin separador de miles) y el punto de los miles («12.000») contaba como final de frase: ahora solo compara cifras de la misma unidad, con formato español.
- **Renders reales** (API, workers, voz real, motor nativo, marca del canal): revisados fotograma a fotograma en hojas de contacto antes de enviarlos.

### V-321ω35 · Vídeo «Repsol y el petróleo de Venezuela al mayor ritmo en casi 25 años», contrastado con la serie oficial de CORES

- **Fuente primaria:** hoja `importaciones-crudo.xlsx` de CORES (actualizada el 14/12/2026), columna Venezuela, en kilotoneladas. Enero–octubre de 2026: 3.175,1 kt; el único periodo enero–octubre mayor desde que hay datos mensuales (1996) es el de 2002 (4.101 kt); el máximo entre 2003 y 2025 fue 2.736 kt (2006). Octubre de 2026: 600,7 kt, el mayor octubre de la serie. Venezuela fue el 4.º proveedor de octubre (600,7 de 5.331,7 kt, un 11,3 %), tras EE. UU. (814,6), Nigeria (802,2) y Brasil (727,0). Calculado por programa, no copiado de prensa.
- **Validación 1 y 2 (prensa, independientes de lo anterior):** Reuters (vía GBM): 3,18 millones de t, nivel más alto desde 2002 (4,1 millones), octubre 601.000 t, récord del mes desde 1996. FinanzasDigital: las mismas cifras, 11,3 % y el orden de proveedores. Las dos coinciden con CORES.
- **Matiz del titular:** CORES y Reuters dan importaciones de **España**, no de Repsol. La atribución a Repsol solo aparece en un agregador que además llama a Feijóo «presidente español» (es el líder del PP; el Gobierno sigue en funciones). Por eso el guion dice «España compra… y Repsol está en el centro», y de Repsol solo cuenta lo contrastado: en abril recuperó el control operativo de su empresa mixta, con el objetivo de triplicar la producción en tres años (Reuters, Swissinfo, Euronews/Yahoo).
- **Choque político (tres medios: Euronews/Yahoo, El Periódico de la Energía, Vozpópuli; Estrella Digital como cuarto):** el lunes 14/12 la UE aplazó levantar las sanciones a Delcy Rodríguez a petición del Gobierno español; el PP pide mantenerlas mientras no se libere a todos los presos políticos; Rodríguez: «No ponga en riesgo, por su diatriba política con Venezuela, las inversiones de empresas españolas en Venezuela» (el guion la abrevia sin cambiar el sentido). No se retrata a ninguna persona: iconos, mapa e ilustración del país.
- **Cuatro renders hasta el 10/10**, con fallos corregidos en el motor (con test):
  - El medidor de porcentaje repetía una cifra que ya tenía su escena («50 %» dos veces seguidas): `mentionPass` ya no repite un porcentaje que tiene escena propia.
  - La comparación encogía la cifra para que cupiera la unidad («3,18 millones» diminuto) y sus rótulos grises no se leían sobre un fondo claro: la unidad que es palabra va en su propia línea, el rótulo en tinta y la tarjeta en cristal oscuro.
  - Plan ajustado para no pasar de 8 escenas (el mapa sustituía a la ilustración de «datos oficiales de Cores»), y dos frases aligeradas para que ningún subtítulo pase de 21 caracteres por segundo (máximo final 20,6).

### V-321ω36 · Vídeo «El rally silencioso de los depósitos» y nueva escena «deposit» (recreación de un depósito a plazo)

- **Fuentes y validación:**
  - **Media del 3,20 % y «un punto más en 2026»:** solo la publica elEconomista (cálculo propio sobre las mejores ofertas a un año; su web devuelve 403 al contenedor y al agente). En el guion va atribuida («Según elEconomista»). El punto de subida lo respalda la fuente primaria: euríbor a 12 meses del BCE (API de datos, media mensual) 2,267 % en diciembre de 2025 → 3,314 % en noviembre de 2026.
  - **BCE:** facilidad de depósito 2,00 → 2,25 % (17/06/2026) → 2,50 % (16/09/2026), según la serie oficial del BCE (FM.B.U2.EUR.4F.KR.DFR.LEV). Reunión del jueves 17/12/2026 con subida a 2,75 % descontada: Raisin (ECB Watch Tool y sondeo de Reuters) y Rankia.
  - **Ofertas a 12 meses:**
    - Renault Bank, Depósito Tú+: 3,34 % TAE (3,30 % TIN), desde 500 €, intereses trimestrales (Rankia y Economía Responsable).
    - Banco Finantia: 3,30 % TAE, mínimo 50.000 € (Finantres y Economía Responsable).
    - EBN Banco: 3,20 % TAE (3,16 % TIN), según su propia web.
    - El «3,34 %» del titular es el máximo, el de Renault: con un 3,30 % TIN pagado por trimestres sale exactamente un 3,34 % TAE.
  - **Ejemplo del vídeo:** 10.000 € × 3,30 % TIN = 330 € brutos, 82,50 € por trimestre (el 3,34 % TAE supone reinvertir esos cobros).
- **Nueva escena «deposit» (motor nativo, cualquier vídeo):**
  - `domain/deposit.ts` lee de UNA frase (o dos) del guion el capital, el tipo (TAE/TIN), el plazo, la frecuencia de cobro y el interés. Solo crea la escena si el interés cuadra con capital × tipo × plazo (±3 %), y solo muestra el importe por cobro si el guion lo dice y cuadra.
  - La escena va en una columna medida: rótulo «Depósito a 12 meses» y «10.000 € al 3,34 % TAE»; caja fuerte cuya rueda gira al abrir; contador «+0,00 € → +330,00 €» que sube a saltos; los meses que se llenan uno a uno; y en cada mes de cobro una moneda con «+82,50 €» que vuela a la caja.
  - Va con tests (detector, plan con gráfico y escenas, nodos y saltos del contador).
- **Fallos generales encontrados y corregidos (con test):**
  - Una escena con ancla añadida al plan se metía en la posición 1 y aplastaba todo lo que va entre medias (la primera escena duraba 48 s). Ahora entra en el orden del guion.
  - El director convertía la escena del depósito en una comparativa: una escena que ya enseña sus cifras no se convierte.
  - En vídeos con gráfico, la primera comparativa del cuerpo contaba como «cierre» y cortaba el reparto gráfico/contexto (se perdían el calendario y el gráfico). El cierre es el bloque final.
  - El subtítulo del euríbor («A 12 meses») contaba como nombre del activo, así que cualquier frase con «a 12 meses» enseñaba el gráfico. Ahora no cuenta.
  - Una comparativa del plan solo se usa como contexto si la voz dice una de sus cifras.
- **Render real:** cinco pasadas hasta el 10/10, revisadas fotograma a fotograma; la revisión automática no da avisos. «17 de diciembre» va con el año en el guion: sin año, una fecha futura se lee como del año anterior.
