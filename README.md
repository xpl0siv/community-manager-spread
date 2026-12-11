<p align="center">
  <img src="docs/assets/logo.png" alt="CommunityManager SPREAD" width="360">
</p>

<p align="center">
  <img src="docs/assets/banner.svg" alt="community-manager-spread: noticias RSS → IA local → vídeo → redes sociales" width="100%">
</p>

# community-manager-spread

**Local AI Media Distribution Engine** — Plataforma local-first que convierte noticias (RSS u otras fuentes) en vídeos verticales y los
distribuye a redes sociales, usando IA local (Ollama), Edge TTS, un motor de render nativo en Rust (con HyperFrames como respaldo) y FFmpeg.
n8n orquesta; **Media Factory** (este repo) gestiona el ciclo de vida de los contenidos.

> **Estado: pre-alpha (v0.0.x).** El flujo noticia → guion → voz → vídeo → aprobación → publicación está implementado
> para Telegram, YouTube, Facebook, Instagram, TikTok, LinkedIn y X, pero **solo se ha probado con APIs simuladas**; nada se
> ha ejecutado aún contra las redes reales ni en Windows. No hay versión estable hasta cumplir los criterios de aceptación
> (ver [Estado y límites](#estado-y-límites) y [docs/STATUS.md](docs/STATUS.md)).

## APIs de confianza

Fuentes de datos reales que el motor usa (o usará) para contrastar y dibujar los vídeos. Los números los pone la API, nunca un modelo, y se cita la fuente en pantalla.

| API | Para qué | Clave | Estado |
|---|---|---|---|
| **[Twelve Data](https://twelvedata.com)** | Acciones, ETF y EUR/USD: serie de precios para el gráfico animado de bolsa | gratuita | ✅ en uso |
| **[Binance](https://developers.binance.com/)** (datos públicos) | Cripto: serie de precios | no | ✅ en uso |
| [Frankfurter](https://frankfurter.dev) (BCE), [Eurostat](https://ec.europa.eu/eurostat), [Banco Mundial](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392), [INE](https://www.ine.es) | Cambios, paro, inflación, PIB | no | ✅ sondeadas |
| [Open-Meteo](https://open-meteo.com), [USGS](https://earthquake.usgs.gov/fdsnws/event/1/), [TheSportsDB](https://www.thesportsdb.com), [npm](https://github.com/npm/registry/blob/main/docs/download-counts.md), [Hacker News](https://github.com/HackerNews/API), [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API), [Wikipedia](https://es.wikipedia.org/api/rest_v1/) / [Wikidata](https://www.wikidata.org/w/api.php) | Tiempo, sismos, deportes, tecnología, cultura y contraste de entidades | no (TheSportsDB: clave de pruebas) | ✅ sondeadas |

Qué se puede contrastar y qué visual dibujar **por categoría**, con el estado real de cada una: [docs/APIS.md](docs/APIS.md). Gráficos de bolsa: [docs/MARKET.md](docs/MARKET.md).

## Vídeo de ejemplo

Generado con el propio software (motor nativo, sin fotos ni servicios externos): explica el flujo en 36 s, **con voz** (Edge TTS). Pulsa la imagen para verlo
(versión en inglés, muda: [`como-funciona-en.mp4`](docs/media/como-funciona-en.mp4)).

<p align="center">
  <a href="docs/media/como-funciona-es.mp4"><img src="docs/media/como-funciona-es-preview.gif" width="270" alt="Vídeo «Cómo funciona SPREAD»: subtítulos, iconos animados, cifra y tarjeta final"></a>
</p>

> Para regenerarlo en tu equipo: `node --import tsx tools/make-demo-video.ts --voice` (`--lang en` para inglés; sin `--voice` sale mudo, con subtítulos
> y efectos de sonido sintéticos; necesita `cms-render` y `edge-tts`). Más detalle: [docs/NATIVE.md](docs/NATIVE.md). El panel también tiene una
> [demo en línea](docs/ADMIN.md#demo-en-línea).

## Demo del panel `/admin`

Recorrido de 49 s por el panel (Revisión, Vídeos, Noticias, Publicaciones, Cuentas, Panorama 360°, Retención real y Feeds) grabado sobre la
[demo estática](docs/ADMIN.md#demo-en-línea) con datos ficticios. Pulsa la imagen para ver el vídeo.

<p align="center">
  <a href="docs/media/admin-demo.mp4"><img src="docs/media/admin-demo-preview.gif" width="560" alt="Recorrido por el panel /admin: revisión de vídeos, publicaciones, cuentas, panorama y retención"></a>
</p>

> Se regenera con `node scripts/demo/record.cjs` (Chromium de Playwright y ffmpeg).

## Demo de la terminal (`dev.ps1`)

Sesión de 35 s de la interfaz de terminal: arranque de API y workers, catálogo de feeds y el flujo **S·P·R·E·A·D** completo (guion, revisión,
render, aprobación y publicación). Pulsa la imagen para ver el vídeo.

<p align="center">
  <a href="docs/media/dev-terminal-demo.mp4"><img src="docs/media/dev-terminal-demo-preview.gif" width="560" alt="Terminal de dev.ps1: arranque, catálogo de feeds y flujo SPREAD"></a>
</p>

> Es una sesión **simulada y guionizada**: los fotogramas los dibuja el renderizador real de la terminal (`apps/cli/src/tui.ts`) con datos
> ficticios; no es una grabación de una ejecución real en Windows. Se regenera con
> `node --import tsx scripts/demo/terminal.mts && node scripts/demo/record-terminal.cjs`.

## Qué incluye

- **`dev.ps1`**: una sola pantalla de terminal fija (sin scroll) con API, workers y el flujo **S·P·R·E·A·D** (Source → Plan → Review → Encode → Approve → Distribute); tablas ASCII para elegir país/tema, feed y titular; opción de **texto propio** y un resumen compacto de todo lo que activa tu `.env` (tecla `e`).
- **Catálogo de ≈ 830 feeds RSS** validado (notas A/B/C/X), filtrado a los utilizables, con suscripciones para n8n ([docs/FEEDS.md](docs/FEEDS.md)) e importador opcional de Atlas Feed.
- **Idioma de publicación** (`CONTENT_LANGUAGE`): si la fuente está en otro idioma, Ollama traduce; validación editorial laxa (avisos, no bloqueos, salvo lo grave).
- **Render nativo en Rust** (`cms-render`, ≈ 4 s por vídeo), con gancho, zoom, efectos de sonido, tarjeta final, GIPHY y fotos libres (Openverse, Pixabay) con atribución ([docs/NATIVE.md](docs/NATIVE.md)).
- **Gráficos de bolsa/cripto con datos reales** (el instrumento se infiere de la noticia, la serie viene de Binance o Twelve Data y se cita en pantalla) y **portadas con el título** para elegir la miniatura de YouTube ([docs/MARKET.md](docs/MARKET.md)).
- **n8n** propio en Docker y **todo en 1** (`docker-compose.full.yml`: Postgres, Redis, API, workers y n8n) ([docs/n8n.md](docs/n8n.md)).
- **`/admin`** (9 secciones en 6 grupos, WCAG 2.2 AA; ver [docs/ADMIN.md](docs/ADMIN.md)): **Nueva publicación** (el flujo de la terminal en el navegador: feed, URL, tema o texto propio → noticia → Ollama → render → aprobación → publicar), **Revisión inmersiva** (cola de guiones y vídeos por aprobar, **«Corregir con Ollama»** los avisos, elige en qué redes publicar, atajos de teclado), **editor de vídeos** (ver y cambiar título, texto, categoría, iconos de cada escena y fondos —con búsqueda en Openverse/Pixabay— y mandar a regenerar), gestor de **Feeds** (tabla con búsqueda, filtros, orden, suscripción en bloque y validación), Panorama 360° (embudo SPREAD, rendimiento por plataforma, actividad, fuentes, errores), revisión de guiones y vídeos, publicaciones, cuentas y auditoría.
  > **[Demo en línea](https://xpl0siv.github.io/community-manager-spread/demo/)** del panel (datos ficticios, solo lectura): se publica con GitHub Pages desde `docs/` y se regenera con `scripts/demo/build.mts` (ver [docs/ADMIN.md](docs/ADMIN.md#demo-en-línea)).

## Flujo

```
n8n (RSS) ──POST /v1/articles──▶ API ──▶ PostgreSQL (fuente de verdad) + outbox
                                            │ BullMQ/Redis
        editorial worker: Ollama → JSON validado + verificación de hechos
                  │  (review_all: espera aprobación humana)
        render worker:    Edge TTS (voz + tiempos por palabra) → escenas dirigidas por la IA + imágenes → cms-render nativo (o HyperFrames) → FFprobe (valida) → data/renders/<id>.mp4
                  │  (review_all: aprobación del VÍDEO antes de publicar)
        publish worker:   adaptador por red → PUBLISHED | FAILED | UNKNOWN (+ reconciliación)
```

## Requisitos (Windows 11)

| Herramienta | Para qué | Comprobación |
|---|---|---|
| Node.js ≥ 26 | Runtime | `node -v` |
| Docker Desktop | PostgreSQL y Redis (aislados, solo `127.0.0.1`) | `docker version` |
| FFmpeg + FFprobe en el `PATH` | Validación y medios | `ffprobe -version` |
| Python 3 (marca «Add python.exe to PATH») | Para instalar Edge TTS (locución) | `python --version` |
| Ollama + un modelo descargado | IA editorial | `ollama list` |

Motor de render nativo (Rust, opcional pero ≈ 4× más rápido; ver [docs/NATIVE.md](docs/NATIVE.md)): lo descarga `scripts\install.ps1`. Sin él se usa HyperFrames.

HyperFrames **no** hace falta instalarlo aparte: va fijado (v0.10.12) en `package.json`. En el primer render
puede descargar su Chrome headless.

## Puesta en marcha

```powershell
git clone https://github.com/xpl0siv/community-manager-spread
cd community-manager-spread
npm install

npm run cms -- init --data-root D:\MediaEngine\data   # crea .env con secretos generados (no sobrescribe)
# edita .env y pon OLLAMA_MODEL=<tu modelo de `ollama list`>

docker compose up -d                                   # PostgreSQL + Redis (no toca tu n8n)
npm run cms -- migrate
npm run cms -- setup:tts                               # instala Edge TTS (pip --user) y lo registra en .env
npm run cms -- doctor                                  # diagnóstico: debe salir todo [OK]
```

**Atajo (Windows):** `.\scripts\dev.ps1` aplica las migraciones y deja **todo en una sola terminal**: API y workers con logs legibles y un asistente
de demostración que inserta una noticia de ejemplo, espera su análisis, te pide aprobarla y abre el vídeo al terminar. Teclas: `d` otra demo, `a` panel, `l` pendientes, `q` salir. (`npm run cms -- dev` hace lo mismo.)
Si PowerShell bloquea el script: `powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1`.

O a mano, en dos terminales:

```powershell
npm run start:api        # http://127.0.0.1:3100
npm run start:workers    # editorial + render + publicación
```

**Con una noticia real (sin el ejemplo):**

```powershell
.\scripts\dev.ps1                 # abre el menú; escribe  n  y pulsa Enter
#   · pega la URL de una noticia  →  descarga el texto, lo lee y sigue el flujo guiado
#   · o escribe un tema (p. ej. «carril bici Valencia») → lista las noticias recientes y eliges una
npm run cms -- news:search "carril bici Valencia"          # solo buscar: muestra titulares con su URL
npm run cms -- article:add https://diario.example/noticia  # añadir desde una URL
npm run cms -- article:add --title "Mi titular" --file noticia.txt   # o con tu propio texto
```

Si la web de un diario bloquea la descarga (403) o no tiene texto extraíble, **no se intenta saltar el bloqueo**: la búsqueda por tema usa el resumen que da el RSS (fuente limitada, con revisión humana obligatoria), y puedes pegar la URL del **feed RSS/Atom** del medio (`news:feed <url>` o `n` en `dev`; muchos incluyen el texto completo) o guardar el texto en un `.txt` y darle la ruta.

**Catálogo de ≈ 830 feeds RSS** por país, tema, categoría e idioma ([docs/FEEDS.md](docs/FEEDS.md)): `npm run cms -- feeds:groups`, `feeds:list`, `feeds:check`, `feeds:export`, o `n` → `f` en `dev`.

La noticia es siempre la **fuente**: el guion y lo que sale en pantalla solo pueden contener lo que dice el texto (nada se inventa). Usa fuentes cuyo contenido puedas reutilizar; el vídeo cita la fuente en el pie. Para automatizarlo con RSS, n8n envía las noticias a `POST /v1/articles` ([docs/n8n.md](docs/n8n.md)).

Prueba sin n8n:

```powershell
npm run cms -- demo:article          # inserta una noticia de ejemplo
npm run cms -- review:list           # tras unos segundos: análisis pendiente de aprobar
npm run cms -- review:approve <id>   # aprueba el guion: genera voz + vídeo en D:\MediaEngine\data\renders\<id>.mp4
npm run cms -- video:list            # vídeos listos pendientes de aprobar para publicar
npm run cms -- video:approve <id>    # aprueba el vídeo final (encola la publicación)
npm run cms -- images:test "city street"   # comprueba la búsqueda de fotos libres
```

Publicar en Telegram (crea el bot con @BotFather, añádelo como admin al canal):

```powershell
npm run cms -- accounts:add-telegram --label mi-canal --chat-id @micanal   # pide el token; se guarda cifrado
```

Otras redes (cuentas desactivadas por defecto, publicación privada al empezar): [docs/PLATFORMS.md](docs/PLATFORMS.md).

**Panel de administración:** con la API en marcha, abre `http://127.0.0.1:3100/admin` e introduce tu `API_KEY`. Permite
aprobar guiones y vídeos (con reproductor), ver publicaciones, reintentar o reconciliar, activar/desactivar cuentas y revisar la auditoría.

**Pruebas por pieza** (cada una por separado, sin base de datos): `npm run cms -- render:test`, `tts:test`, `ai:test`.

**Actualizar tu `.env` / `docker.env` con variables nuevas:** `.\scripts\sync-env.ps1 -WhatIf` muestra lo que añadiría y `.\scripts\sync-env.ps1` lo añade al final, sin tocar lo que ya tienes (con copia `.bak`).

**Instalador (Windows):** `.\scripts\install.ps1 -DryRun` muestra lo que haría; `update.ps1` hace copia y actualiza;
`uninstall.ps1` solo para contenedores salvo que pidas borrar datos (con confirmación). Aún no se han ejecutado en Windows.

Feeds RSS → vídeos automáticos con n8n (Docker propio o tu n8n existente): [docs/n8n.md](docs/n8n.md). Catálogo de feeds: [docs/FEEDS.md](docs/FEEDS.md).

## Problemas frecuentes

- **`Configuración inválida: API_KEY ... received undefined`** o **«No se encontró .env»**: falta crear el `.env`.
  Ejecuta `npm run cms -- init` (desde la carpeta del proyecto) y vuelve a lanzar `doctor`.
- **`npm warn deprecated cron-parser / node-abort-controller`** durante `npm install`: avisos de dependencias
  internas de BullMQ. No afectan al funcionamiento.
- **Versión de Node**: se desarrolla y prueba con Node 22 LTS. Versiones más nuevas deberían funcionar, pero no están probadas.

- **`Edge TTS - spawn edge-tts ENOENT`**: ejecuta `npm run cms -- setup:tts`. Instala el paquete para tu usuario y,
  si Windows no lo encuentra en el `PATH`, guarda la ruta completa en `TTS_COMMAND`.

## Modos editoriales

`EDITORIAL_MODE` en `.env`: `review_all` (por defecto, todo requiere aprobación) · `review_flagged` ·
`fully_automatic` (publicación sin revisión; actívalo solo de forma consciente).

## Garantías de seguridad implementadas

- El contenido RSS se trata como datos, nunca como instrucciones; la IA no ejecuta comandos ni elige rutas ni cuentas.
- Cada hecho debe citar un fragmento **literal** de la fuente; los inventados se descartan y las cifras del guion
  ausentes en la fuente marcan la noticia para revisión.
- Sin fallback a IA en la nube: Ollama debe ser local/privado salvo `ALLOW_REMOTE_OLLAMA=true`.
- Credenciales de redes cifradas con AES-256-GCM; nunca en logs ni en el repositorio.
- API con `x-api-key`, escucha solo en `127.0.0.1` por defecto; PostgreSQL y Redis solo en loopback.
- Ejecución de procesos externos sin shell (`execFile`); el texto va por archivo, no por línea de comandos.
- Estado `UNKNOWN`: ante un error ambiguo **nunca** se reintenta a ciegas; se resuelve a mano con
  `POST /v1/publications/:id/resolve` o se reencola solo si está `FAILED`.

## Privacidad: lo que NO es local

- **Edge TTS** envía el texto del guion al servicio online de Microsoft.
- **Fotos libres (Openverse):** solo se envían 1-3 palabras clave genéricas por noticia (nunca el texto). Se desactiva con `IMAGES_ENABLED=false`.
- HyperFrames puede obtener fuentes web al renderizar. Su telemetría se desactiva (`HYPERFRAMES_NO_TELEMETRY=1`).

## Desarrollo y tests

```bash
npm run typecheck
npm test                      # unitarios (no necesita servicios)
TEST_DATABASE_URL=postgresql://user@127.0.0.1:5432/media_test \   # la BD debe acabar en _test (se vacía)
TEST_REDIS_URL=redis://127.0.0.1:6379 \
RUN_RENDER_TESTS=1 npm test   # integración completa con PostgreSQL, Redis y render real
```

## Estado y límites

| Criterio de aceptación | Estado |
|---|---|
| Noticia → Ollama → guion con fuentes | ✅ probado con Ollama **simulado**; falta probar con un modelo real |
| Edge TTS | ⚠️ adaptador probado con ejecutable simulado; falta probar el servicio real |
| Render nativo (Rust) y HyperFrames + validación FFprobe | ✅ probados con el render real (nativo ≈ 4 s en Windows) |
| Catálogo de feeds, validación y filtrado | ✅ validado por el mantenedor (722 feeds: A 109 · B 309 · C 80 · X 224); ⚠️ `--deep` y Atlas sin ejecutar |
| `dev.ps1` (pantalla fija), traducción por idioma, texto propio | ✅ probado en Linux (tmux) y por el usuario en Windows en lo básico; ⚠️ traducción y vídeo desde texto propio sin probar con Ollama real |
| Docker todo en 1 | 🟡 la imagen se construye y el stack arranca (informe del usuario); ⚠️ sin probar un render real dentro del contenedor |
| Plantillas con fotos, lugar, gráficos y fuente | ✅ renderizadas y revisadas visualmente ([docs/templates.md](docs/templates.md)); ⚠️ la descarga de fotos reales de Openverse **no se ha podido probar aún** (usa `images:test`) |
| 740 iconos profesionales (Phosphor + Material Design) y 217 emoji como toque opcional | ✅ catálogo generado, verificado y con licencias ([packages/icons](packages/icons/README.md)); ⚠️ los iconos de Material Design pueden llevar licencia propia por icono (no auditados uno a uno; ver [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)) |
| Subtítulos sincronizados, con la palabra activa resaltada | ✅ lógica y render verificados; ⚠️ los tiempos **por palabra** de Edge TTS real no se han podido probar aquí (se probó con una biblioteca simulada que imita su formato; sin ellos se usan tiempos por frase) |
| Escenas compuestas por el modelo: 14 tipos (icono, viaje, dúo, multitud, subida/bajada, lugar, cifra animada, comparación, pasos, cita, titular, órbita, alerta) con dirección de arte (paleta, ánimo, fondo, transición) | ✅ renderizadas y revisadas fotograma a fotograma; el linter de HyperFrames da 0 errores y su comprobación está en el pipeline ([docs/templates.md](docs/templates.md)); ⚠️ **la calidad de las escenas que elegirá tu modelo real no está medida** (si falla, se infieren del guion) |
| Aprobación humana (guion y vídeo final) | ✅ |
| Publicar en una red real | ⚠️ Telegram, YouTube, Facebook, Instagram, TikTok, LinkedIn y X implementados y probados con API simulada; **ninguna con prueba real** |
| Recuperación sin duplicados | ✅ probado (UNKNOWN, redelivery, caída a mitad) |
| Migraciones, outbox, BullMQ | ✅ probado con PostgreSQL y Redis reales |
| Instalador `install.ps1`, `update.ps1`, `uninstall.ps1` | ⚠️ escritos y probados en `-DryRun` (PowerShell 7 en Linux); **no ejecutados en Windows** |
| Panel de administración `/admin` (con Panorama 360°) | ✅ probado con PostgreSQL real y captura en navegador; las métricas son del pipeline (no vistas/likes de cada red) |
| Probado en Windows 11 | ❌ desarrollado y probado en Linux; **pendiente de validar en Windows** |

Otros límites conocidos: formatos vertical y horizontal (sin «resumen diario» ni «explicativo» aún; sin mapas, como el de España, todavía), detección de
duplicados por `(fuente, id)` y no semántica, sin programación a futuro de publicaciones y sin alta de cuentas desde el panel.

## Contribuir

Convención de commits: [Conventional Commits](https://www.conventionalcommits.org/). Protocolo de trabajo:
[docs/WORKING_PROTOCOL.md](docs/WORKING_PROTOCOL.md).

## Licencia

[MIT](LICENSE) © 2026 xpl0siv.

Avisos de licencias de terceros (iconos Noto Emoji, GSAP, HyperFrames…): [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
