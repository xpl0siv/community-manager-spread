<a id="top"></a>

<p align="center">
  <img src="docs/assets/logo-readme.png" alt="CommunityManager SPREAD" width="420">
</p>

<p align="center">
  <img src="docs/assets/banner.svg" alt="community-manager-spread: noticias RSS → IA local → vídeo → redes sociales" width="100%">
</p>

<h1 align="center">community-manager-spread</h1>

<p align="center">
  <b>Local AI Media Distribution Engine</b><br>
  Convierte noticias, ideas o guiones en <b>vídeos verticales</b> con datos reales y los distribuye a tus redes.<br>
  IA local · voz neuronal · render nativo en Rust · aprobación humana en cada paso.
</p>

<p align="center">
  <img alt="Estado" src="https://img.shields.io/badge/estado-pre--alpha%20v0.0.x-orange">
  <img alt="Licencia" src="https://img.shields.io/badge/licencia-MIT-blue">
  <img alt="Node" src="https://img.shields.io/badge/Node-%E2%89%A5%2026-339933">
  <img alt="Render" src="https://img.shields.io/badge/render-Rust%20nativo-b7410e">
  <img alt="IA" src="https://img.shields.io/badge/IA-local%20(Ollama)-8a2be2">
  <img alt="Plataforma" src="https://img.shields.io/badge/probado%20en-Linux-lightgrey">
</p>

<p align="center">
  <a href="#-ver-para-creer">Demos</a> ·
  <a href="#-qué-hace">Qué hace</a> ·
  <a href="#-cómo-funciona">Cómo funciona</a> ·
  <a href="#-puesta-en-marcha">Instalar</a> ·
  <a href="#-documentación">Documentación</a> ·
  <a href="#-estado-y-límites">Estado</a>
</p>

> **Estado: pre-alpha.** El flujo noticia → guion → voz → vídeo → aprobación → publicación está implementado para Telegram, YouTube, Facebook,
> Instagram, TikTok, LinkedIn y X, pero **solo se ha probado con APIs simuladas** (salvo Telegram, con un bot de pruebas real); nada se ha
> ejecutado aún contra las demás redes ni en Windows. Detalle honesto en [Estado y límites](#-estado-y-límites) y [docs/STATUS.md](docs/STATUS.md).

<details>
<summary><b>📑 Índice de esta página</b></summary>

1. [Ver para creer](#-ver-para-creer)
2. [Qué hace](#-qué-hace) · [Datos reales](#datos-reales-apis-de-confianza)
3. [Cómo funciona](#-cómo-funciona)
4. [Documentación](#-documentación)
5. [Requisitos](#-requisitos-windows-11)
6. [Puesta en marcha](#-puesta-en-marcha)
7. [Problemas frecuentes](#-problemas-frecuentes)
8. [Modos editoriales](#-modos-editoriales)
9. [Seguridad y privacidad](#-seguridad-y-privacidad)
10. [Desarrollo y tests](#-desarrollo-y-tests)
11. [Estado y límites](#-estado-y-límites)
12. [Contribuir y licencia](#-contribuir-y-licencia)

</details>

---

## 🎬 Ver para creer

| | | |
|:---:|:---:|:---:|
| <a href="docs/media/como-funciona-es.mp4"><img src="docs/media/como-funciona-es-preview.gif" width="200" alt="Vídeo de ejemplo"></a> | <a href="docs/media/admin-demo.mp4"><img src="docs/media/admin-demo-preview.gif" width="300" alt="Demo del panel /admin"></a> | <a href="docs/media/dev-terminal-demo.mp4"><img src="docs/media/dev-terminal-demo-preview.gif" width="300" alt="Demo de la terminal dev.ps1"></a> |
| **Vídeo generado** (36 s, con voz) | **Panel `/admin`** (49 s) | **Terminal `dev.ps1`** (35 s) |
| Hecho con el propio motor, sin fotos ni servicios externos. [Versión en inglés](docs/media/como-funciona-en.mp4) (muda). | Recorrido por Revisión, Vídeos, Publicaciones, Cuentas, Panorama 360° y Retención. [Demo en línea](docs/ADMIN.md#demo-en-línea) (solo lectura). | Arranque, catálogo de feeds y flujo **S·P·R·E·A·D** completo. Sesión **simulada** con el renderizador real. |

<details>
<summary>Cómo regenerar las demos</summary>

- Vídeo de ejemplo: `node --import tsx tools/make-demo-video.ts --voice` (`--lang en` para inglés; necesita `cms-render` y `edge-tts`). Ver [docs/NATIVE.md](docs/NATIVE.md).
- Panel: `node --import tsx scripts/demo/build.mts` (datos ficticios en `docs/demo/`) y `node scripts/demo/record.cjs` (Chromium de Playwright + ffmpeg).
- Terminal: `node --import tsx scripts/demo/terminal.mts && node scripts/demo/record-terminal.cjs`. No es una grabación de una ejecución real en Windows:
  los fotogramas los dibuja `apps/cli/src/tui.ts` con datos ficticios.

</details>

<p align="right"><a href="#top">↑ Volver arriba</a></p>

---

## ✨ Qué hace

| 📰 Entrada | 🧠 Inteligencia | 🎞️ Vídeo | 📣 Salida |
|---|---|---|---|
| ≈ 830 feeds RSS validados, URL, tema libre o texto propio | Ollama local: guion, traducción, revisión y verificación de hechos | Motor nativo en Rust (≈ 4 s por vídeo), voz Edge TTS, subtítulos por palabra | Telegram, YouTube, Facebook, Instagram, TikTok, LinkedIn y X |
| Temas de bolsa, divisas y cripto con series reales | La IA solo propone un **plan JSON validado**; nunca escribe código | Gráficos animados, mapas, clips autorizados, 740 iconos | Aprobación humana de guion **y** vídeo antes de publicar |

**Capacidades destacadas**

- **Dossier de bolsa («porquecae»)**: tema → noticias → hechos contrastados con series reales (Yahoo, Twelve Data, Binance, BCE) → vídeo con gancho, líneas con marcas, comparación base 100, balance y veredicto. [docs/MARKET.md](docs/MARKET.md) · [docs/BOLSA_CONCEPTS.md](docs/BOLSA_CONCEPTS.md) (39 conceptos para tutoriales).
- **Director de escenas y camarógrafo** deterministas: zonas del lienzo, ritmo por la voz, planos y movimientos. [docs/SCENES.md](docs/SCENES.md) · [docs/CAMERA.md](docs/CAMERA.md).
- **Clips de vídeo en escenas** (Pixabay, NASA, biblioteca propia o enviados al bot de Telegram). [docs/CLIPS.md](docs/CLIPS.md).
- **Retención real**: recolecta la curva de audiencia de cada red y la cruza con la línea de tiempo del vídeo. [docs/METRICS.md](docs/METRICS.md).
- **Panel `/admin`** (WCAG 2.2 AA): nueva publicación, revisión inmersiva con atajos, editor de vídeos, feeds, Panorama 360°, retención y auditoría. [docs/ADMIN.md](docs/ADMIN.md).
- **Terminal `dev.ps1`**: una sola pantalla fija con API, workers y el flujo S·P·R·E·A·D; `n` para noticia real, `f` para el catálogo de feeds, `e` para ver qué activa tu `.env`.
- **n8n** propio en Docker y **todo en 1** (`docker-compose.full.yml`). [docs/n8n.md](docs/n8n.md).
- **Reglas de contenido**: todo texto en pantalla figura literalmente en la fuente, no se retrata a personas reales y el contenido web se trata como dato, nunca como instrucción.

### Datos reales (APIs de confianza)

Los números los pone la API, nunca un modelo, y la fuente se cita en pantalla.

| API | Para qué | Clave | Estado |
|---|---|---|---|
| [Yahoo Finance](https://finance.yahoo.com) (endpoint público no oficial) | IBEX 35, acciones, divisas y cripto: series y búsqueda de instrumentos | no | ✅ en uso |
| **[Twelve Data](https://twelvedata.com)** | Acciones, ETF y EUR/USD | gratuita | ✅ en uso |
| **[Binance](https://developers.binance.com/)** (datos públicos) | Cripto | no | ✅ en uso |
| [Frankfurter](https://frankfurter.dev) (BCE), [Eurostat](https://ec.europa.eu/eurostat), [Banco Mundial](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392), [INE](https://www.ine.es) | Cambios, paro, inflación, PIB | no | ✅ sondeadas |
| [Open-Meteo](https://open-meteo.com), [USGS](https://earthquake.usgs.gov/fdsnws/event/1/), [TheSportsDB](https://www.thesportsdb.com), [npm](https://github.com/npm/registry/blob/main/docs/download-counts.md), [Hacker News](https://github.com/HackerNews/API), [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API), [Wikipedia](https://es.wikipedia.org/api/rest_v1/) / [Wikidata](https://www.wikidata.org/w/api.php) | Tiempo, sismos, deportes, tecnología, cultura y contraste de entidades | no | ✅ sondeadas |

Cobertura por categoría: [docs/APIS.md](docs/APIS.md).

<p align="right"><a href="#top">↑ Volver arriba</a></p>

---

## 🔄 Cómo funciona

```mermaid
flowchart TD
    subgraph S["🟦 S · Source: de dónde sale"]
        RSS["Feeds RSS vía n8n"]
        URL["URL de una noticia"]
        TEMA["Tema libre o tema de bolsa"]
        TXT["Guion o texto propio"]
    end

    subgraph P["🟪 P · Plan: entender y contrastar"]
        INV["Investigación: noticias recientes del tema"]
        API[("APIs de confianza<br/>Yahoo · BCE · Binance · Eurostat…")]
        CON["Contraste: cada cifra frente a la serie real"]
        INF["Informe verificado<br/>lo no contrastable se omite"]
        GUI["Guion con Ollama local<br/>solo texto literal de la fuente"]
        AUTO["Autorrevisión del modelo<br/>y linter del guion"]
    end

    subgraph R["🟨 R · Review"]
        R1{"¿Aprobar guion?<br/>panel · terminal · Telegram"}
    end

    subgraph E["🟧 E · Encode: vídeo"]
        TTS["Edge TTS: voz y tiempos por palabra"]
        PLAN["Plan JSON validado<br/>la IA nunca escribe código"]
        DIR["Director de escenas + camarógrafo<br/>ritmo marcado por la voz"]
        SIM["Simulación y revisión del guion visual"]
        REN["cms-render nativo en Rust<br/>gráficos · mapas · clips · iconos"]
        FFP["FFprobe valida el MP4"]
    end

    subgraph A["🟩 A · Approve"]
        A1{"¿Aprobar vídeo?"}
    end

    subgraph D["🟥 D · Distribute"]
        PUB["Publicadores por red<br/>YouTube · TikTok · Instagram · Facebook · X · LinkedIn · Telegram"]
        EST["PUBLISHED · FAILED · UNKNOWN<br/>con reconciliación, sin duplicados"]
    end

    MET["📈 Retención real<br/>curva de audiencia × línea de tiempo"]

    TEMA --> INV
    RSS & URL --> CON
    TXT --> GUI
    INV --> CON
    API --> CON
    CON --> INF --> GUI --> AUTO --> R1
    R1 -- "corregir" --> GUI
    R1 -- "sí" --> TTS --> PLAN --> DIR --> SIM --> REN --> FFP --> A1
    A1 -- "regenerar" --> PLAN
    A1 -- "sí" --> PUB --> EST
    EST --> MET
    MET -. "panel: qué escena retiene y cuál pierde audiencia<br/>guía el siguiente guion (decisión humana)" .-> TEMA
```

<details>
<summary>Infraestructura por debajo</summary>

```
API Fastify ──▶ PostgreSQL (fuente de verdad) + outbox ──▶ BullMQ/Redis
  workers: editorial (Ollama) · render (Edge TTS + cms-render) · publish (adaptadores) · métricas (retención)
  EDITORIAL_MODE=review_all: nada avanza sin aprobación humana del guion y del vídeo
```

</details>

**S·P·R·E·A·D** = **S**ource → **P**lan → **R**eview → **E**ncode → **A**pprove → **D**istribute.

<p align="right"><a href="#top">↑ Volver arriba</a></p>

---

## 📚 Documentación

La documentación está ordenada como un libro, de lo general a lo específico. Índice completo con cada capítulo y sus apartados:
**[docs/README.md](docs/README.md)**.

| Parte | Capítulos |
|---|---|
| **I. Primeros pasos** | [Estado y plan](docs/STATUS.md) · [Siguientes pasos](docs/NEXT_STEPS.md) |
| **II. Uso diario** | [Panel `/admin`](docs/ADMIN.md) · [Catálogo de feeds](docs/FEEDS.md) · [n8n y automatización](docs/n8n.md) |
| **III. Motor de vídeo** | [Render nativo (Rust)](docs/NATIVE.md) · [Director de escenas](docs/SCENES.md) · [Camarógrafo](docs/CAMERA.md) · [Plantillas](docs/templates.md) · [Clips](docs/CLIPS.md) · [Iconos](packages/icons/README.md) |
| **IV. Datos y contenido** | [APIs de confianza](docs/APIS.md) · [Bolsa, divisas y cripto](docs/MARKET.md) · [Conceptos de bolsa](docs/BOLSA_CONCEPTS.md) · [Retención real](docs/METRICS.md) |
| **V. IA local** | [Modelos locales](docs/MODELS.md) |
| **VI. Redes y publicación** | [Plataformas](docs/PLATFORMS.md) · [Vincular cuentas (OAuth)](docs/OAUTH.md) · [Revisión de TikTok](docs/TIKTOK_REVIEW.md) |
| **VII. Calidad** | [Registro de verificaciones](docs/VERIFIED.md) · [Protocolo de trabajo](docs/WORKING_PROTOCOL.md) |
| **Apéndices** | [Privacidad](docs/privacy.html) · [Términos](docs/terms.html) · [Licencias de terceros](THIRD_PARTY_NOTICES.md) · [MIT](LICENSE) |

<p align="right"><a href="#top">↑ Volver arriba</a></p>

---

## 🧰 Requisitos (Windows 11)

| Herramienta | Para qué | Comprobación |
|---|---|---|
| Node.js ≥ 26 | Runtime | `node -v` |
| Docker Desktop | PostgreSQL y Redis (aislados, solo `127.0.0.1`) | `docker version` |
| FFmpeg + FFprobe en el `PATH` | Validación y medios | `ffprobe -version` |
| Python 3 (marca «Add python.exe to PATH») | Instalar Edge TTS (locución) | `python --version` |
| Ollama + un modelo descargado | IA editorial | `ollama list` |

Motor de render nativo (Rust, opcional pero ≈ 4× más rápido): lo descarga `scripts\install.ps1`. Sin él se usa HyperFrames, que va fijado
(v0.10.12) en `package.json` y no hace falta instalar aparte.

## 🚀 Puesta en marcha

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

### Atajo: todo en una terminal

**Atajo (Windows):** `.\scripts\dev.ps1` aplica las migraciones y deja **todo en una sola terminal**: API y workers con logs legibles y un asistente
de demostración que inserta una noticia de ejemplo, espera su análisis, te pide aprobarla y abre el vídeo al terminar. Teclas: `d` otra demo, `a` panel, `l` pendientes, `q` salir. (`npm run cms -- dev` hace lo mismo.)
Si PowerShell bloquea el script: `powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1`.

O a mano, en dos terminales:

```powershell
npm run start:api        # http://127.0.0.1:3100
npm run start:workers    # editorial + render + publicación
```

### Con una noticia real

```powershell
.\scripts\dev.ps1                 # abre el menú; escribe  n  y pulsa Enter
#   · pega la URL de una noticia  →  descarga el texto, lo lee y sigue el flujo guiado
#   · o escribe un tema (p. ej. «carril bici Valencia») → lista las noticias recientes y eliges una
npm run cms -- news:search "carril bici Valencia"          # solo buscar: muestra titulares con su URL
npm run cms -- article:add https://diario.example/noticia  # añadir desde una URL
npm run cms -- article:add --title "Mi titular" --file noticia.txt   # o con tu propio texto
```

Si la web de un diario bloquea la descarga (403) o no tiene texto extraíble, **no se intenta saltar el bloqueo**: la búsqueda por tema usa el resumen que da el RSS (fuente limitada, con revisión humana obligatoria), y puedes pegar la URL del **feed RSS/Atom** del medio (`news:feed <url>` o `n` en `dev`; muchos incluyen el texto completo) o guardar el texto en un `.txt` y darle la ruta.

### Feeds y automatización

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

### Panel, pruebas e instalador

**Panel de administración:** con la API en marcha, abre `http://127.0.0.1:3100/admin` e introduce tu `API_KEY`. Permite
aprobar guiones y vídeos (con reproductor), ver publicaciones, reintentar o reconciliar, activar/desactivar cuentas y revisar la auditoría.

**Pruebas por pieza** (cada una por separado, sin base de datos): `npm run cms -- render:test`, `tts:test`, `ai:test`.

**Actualizar tu `.env` / `docker.env` con variables nuevas:** `.\scripts\sync-env.ps1 -WhatIf` muestra lo que añadiría y `.\scripts\sync-env.ps1` lo añade al final, sin tocar lo que ya tienes (con copia `.bak`).

**Instalador (Windows):** `.\scripts\install.ps1 -DryRun` muestra lo que haría; `update.ps1` hace copia y actualiza;
`uninstall.ps1` solo para contenedores salvo que pidas borrar datos (con confirmación). Aún no se han ejecutado en Windows.

Feeds RSS → vídeos automáticos con n8n (Docker propio o tu n8n existente): [docs/n8n.md](docs/n8n.md). Catálogo de feeds: [docs/FEEDS.md](docs/FEEDS.md).

## 🩺 Problemas frecuentes

- **`Configuración inválida: API_KEY ... received undefined`** o **«No se encontró .env»**: falta crear el `.env`.
  Ejecuta `npm run cms -- init` (desde la carpeta del proyecto) y vuelve a lanzar `doctor`.
- **`npm warn deprecated cron-parser / node-abort-controller`** durante `npm install`: avisos de dependencias
  internas de BullMQ. No afectan al funcionamiento.
- **Versión de Node**: se desarrolla y prueba con Node 22 LTS. Versiones más nuevas deberían funcionar, pero no están probadas.
- **`Edge TTS - spawn edge-tts ENOENT`**: ejecuta `npm run cms -- setup:tts`. Instala el paquete para tu usuario y,
  si Windows no lo encuentra en el `PATH`, guarda la ruta completa en `TTS_COMMAND`.

## 🧭 Modos editoriales

`EDITORIAL_MODE` en `.env`: `review_all` (por defecto, todo requiere aprobación) · `review_flagged` ·
`fully_automatic` (publicación sin revisión; actívalo solo de forma consciente).

## 🔒 Seguridad y privacidad

### Garantías implementadas

- El contenido RSS se trata como datos, nunca como instrucciones; la IA no ejecuta comandos ni elige rutas ni cuentas.
- Cada hecho debe citar un fragmento **literal** de la fuente; los inventados se descartan y las cifras del guion
  ausentes en la fuente marcan la noticia para revisión.
- Sin fallback a IA en la nube: Ollama debe ser local/privado salvo `ALLOW_REMOTE_OLLAMA=true`.
- Credenciales de redes cifradas con AES-256-GCM; nunca en logs ni en el repositorio.
- API con `x-api-key`, escucha solo en `127.0.0.1` por defecto; PostgreSQL y Redis solo en loopback.
- Ejecución de procesos externos sin shell (`execFile`); el texto va por archivo, no por línea de comandos.
- Estado `UNKNOWN`: ante un error ambiguo **nunca** se reintenta a ciegas; se resuelve a mano con
  `POST /v1/publications/:id/resolve` o se reencola solo si está `FAILED`.

### Lo que NO es local

- **Edge TTS** envía el texto del guion al servicio online de Microsoft.
- **Fotos libres (Openverse):** solo se envían 1-3 palabras clave genéricas por noticia (nunca el texto). Se desactiva con `IMAGES_ENABLED=false`.
- HyperFrames puede obtener fuentes web al renderizar. Su telemetría se desactiva (`HYPERFRAMES_NO_TELEMETRY=1`).

## 🧪 Desarrollo y tests

```bash
npm run typecheck
npm test                      # unitarios (no necesita servicios)
TEST_DATABASE_URL=postgresql://user@127.0.0.1:5432/media_test \   # la BD debe acabar en _test (se vacía)
TEST_REDIS_URL=redis://127.0.0.1:6379 \
RUN_RENDER_TESTS=1 npm test   # integración completa con PostgreSQL, Redis y render real
```

## 📊 Estado y límites

| Área | Estado |
|---|---|
| Noticia → Ollama → guion con fuentes | ✅ probado con Ollama **simulado**; falta un modelo real |
| Render nativo (Rust), HyperFrames y validación FFprobe | ✅ render real (nativo ≈ 4 s en Windows) |
| Edge TTS (voz y tiempos por palabra) | ✅ servicio real verificado en Linux; ⚠️ no en Windows |
| Dossier de bolsa y divisas con series reales | ✅ varios vídeos generados y contrastados; ⚠️ proveedores no oficiales (Yahoo) pueden limitar |
| Catálogo de feeds, `dev.ps1`, panel `/admin` | ✅ probados (panel con PostgreSQL real y navegador); ⚠️ traducción y texto propio sin Ollama real |
| Aprobación humana (guion y vídeo) y recuperación sin duplicados | ✅ probado (UNKNOWN, redelivery, caída a mitad) |
| Publicar en redes | ✅ Telegram con bot de pruebas; ⚠️ YouTube, Facebook, Instagram, TikTok, LinkedIn y X solo con API simulada |
| Retención real | ✅ lógica probada; ⚠️ sin audiencia real todavía |
| Docker todo en 1 e instaladores | 🟡 el stack arranca (informe del usuario); ⚠️ instaladores solo en `-DryRun` |
| Windows 11 | ❌ desarrollado y probado en Linux; **pendiente de validar** |

Tabla completa y criterios de aceptación: [docs/STATUS.md](docs/STATUS.md). Todo lo ejecutado queda en [docs/VERIFIED.md](docs/VERIFIED.md).

Límites conocidos: detección de duplicados por `(fuente, id)` y no semántica, sin programación a futuro de publicaciones y sin alta de cuentas
desde el panel.

<p align="right"><a href="#top">↑ Volver arriba</a></p>

---

## 🤝 Contribuir y licencia

Convención de commits: [Conventional Commits](https://www.conventionalcommits.org/). Protocolo de trabajo: [docs/WORKING_PROTOCOL.md](docs/WORKING_PROTOCOL.md).

[MIT](LICENSE) © 2026 xpl0siv. Licencias de terceros (iconos, GSAP, HyperFrames…): [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
