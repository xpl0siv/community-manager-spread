# Panel `/admin`: mapa de secciones, acciones y accesibilidad

`http://127.0.0.1:3100/admin` (la clave es tu `API_KEY`). Las páginas son públicas pero inertes; los datos pasan siempre por la API key.

## Secciones (10, en 6 grupos)

| Grupo | Sección | Para qué sirve | Acciones principales |
|---|---|---|---|
| **Trabajo** | **Revisión** | La cola de decisiones humanas: guiones y vídeos por aprobar, de uno en uno | Aprobar (`A`), rechazar (`R` dos veces), editor completo (`E`), saltar (`→`); editar el guion en el sitio; **corregir los avisos con Ollama**; elegir en qué redes publicar y el texto/etiquetas |
| | **Nueva publicación** | El flujo de la terminal: feed, URL, tema o texto propio → noticia → Ollama → render → aprobación → publicar | Elegir fuente (los feeds se **filtran y ordenan por categoría**, nota, nombre o país) y noticia, confirmar, crear, seguir el proceso en la misma pantalla. En el modo **Tema**: *Buscar noticias*, *Bolsa: analizar tema*, *Tema verificado* y **Tutorial de bolsa** (elegir 2-3 conceptos, hasta 4, de 39; tema libre sin contraste, sin fotos de fondo; ver [MARKET.md](MARKET.md#tutoriales-de-conceptos-de-bolsa-tema-libre)) |
| **Contenido** | **Vídeos** | Biblioteca y editor de cada vídeo | Cambiar título, texto, categoría, iconos de cada escena y fondos (búsqueda en Openverse/Pixabay); **reordenar iconos y fondos arrastrando o con botones ‹ ›**; **subir una imagen propia** como fondo o **superpuesta** (logotipo/marca, posición, tamaño y transparencia); guardar y **regenerar** |
| | **Noticias** | El pipeline completo de noticias | Filtrar por estado, buscar, abrir en Revisión o en el editor |
| | **Guion de producto** | Documento de rodaje (escenas, ganchos, CTA, tomas) para grabar a mano; no crea ni publica nada | Rellenar producto, público, transformación, objetivo, duración y tono → «Generar guion» |
| **Distribución** | **Publicaciones** | Resultado de cada envío por red (vista Lista o Calendario) | Reintentar, reconciliar, resolver a mano (publicaciones en duda); filtrar por estado y red |
| | **Cuentas** | Redes conectadas | «Conectar una cuenta»: asistente con pasos y enlaces oficiales por red (YouTube, Facebook/Instagram, LinkedIn, X, TikTok, Telegram); Reconectar, Desconectar y Activar/Desactivar (con confirmación). Las cuentas nuevas nacen desactivadas. Requiere `CREDENTIALS_ENCRYPTION_KEY`; la redirección es `http://127.0.0.1:3100/oauth/callback/<red>` (cambiable con `OAUTH_REDIRECT_BASE`) |
| **Fuentes** | **Feeds** | Catálogo de feeds validados (A/B/C/X) | Buscar, filtrar, ordenar, suscribir a n8n en bloque, validar una selección |
| **Análisis** | **Panorama 360°** | Embudo SPREAD, rendimiento por plataforma, actividad, fuentes y errores | Solo lectura; los avisos llevan a la sección que los resuelve |
| **Sistema** | **Auditoría** | Quién hizo qué y cuándo | Filtrar por actor, acción u objetivo |

**Qué se sintetizó respecto a la fase 1:** «Resumen» se eliminó (lo cubre Panorama), «Guiones» también (era una copia de Revisión, que además permite editar y corregir) y «Calendario» pasó a ser una vista de Publicaciones. De 12 secciones a 9, agrupadas por intención. Las que requieren acción llevan un contador (Revisión: pendientes; Publicaciones: fallidas o en duda).

## Arquitectura del código (módulos ES por dominio)

El panel ya no es un único `app.js`: son módulos ES en `apps/api/src/admin/`, cargados desde `index.html` con
`<script type="module" src="/admin/main.js">` (la CSP sigue siendo `script-src 'self'`; el servidor solo sirve los módulos que
lista al arrancar). Las dependencias van hacia dentro y lo exige `tests/admin-architecture.test.ts`:

| Capa | Ficheros | Qué hace |
| ---- | -------- | -------- |
| `core/` | `dom`, `format`, `state`, `api`, `net`, `prefs`, `router` | DOM seguro (solo `textContent`), formato, estado de la sesión (`ui`), cliente de la API, red, preferencias y rutas |
| `features/` | `editorial`, `sources`, `dashboard`, `videos`, `articles`, `product`, `clips`, `publishing`, `accounts`, `analytics`, `audit`, `shared` | Una sección (contexto) por fichero; lo que usan varias, en `shared` |
| `shell/` | `navigation`, `views` | Menú, paleta, ayuda, pintado de la sección y registro de vistas |
| `main.js` | | Arranque (avisos de red, ruta inicial, atajos y primer pintado) |

- **Estado:** lo que antes eran variables globales (clave, sección, ruta…) vive en `ui` (`core/state.js`).
- **Sin ciclos hacia `shell`:** `core/router.js` exporta `render`, que delega en la función que registra `shell/navigation.js` al cargar;
  así `core` y `features` navegan sin depender de `shell`.
- **Una sección no importa otra** (solo `features/shared`); dentro de una sección grande sus módulos sí se importan entre sí.
- **Secciones grandes, por responsabilidades:** `features/editorial/` = `create/` («Nueva publicación»: `view`, pasos `source-step`,
  `pick-step`, `confirm-step`, `feeds`, `context` y `modes/` con una estrategia por modo de entrada: `feeds`, `url`, `sports`, `text`
  y `topic` con `topic-literal`, `topic-dossier`, `topic-verify`, `topic-tutorial`) y `review/` («Revisión»: `view`, `queue`, `head`,
  `actions`, `cards`, `body`, `keys`). Cada pieza recibe el **contexto de su vista** como primer parámetro (`NV`, `SB`, `TB`, `RV`): lo
  que usa de la vista, explícito; las `let` compartidas van con *getter/setter*.
- **Refactorizar sin cambiar la interfaz:** `node scripts/dev/panel-snapshot.cjs . antes.json` (y lo mismo después) guarda el DOM de las
  12 secciones, la paleta y la ayuda con la API simulada de la demo y el reloj fijo, y los errores de consola; `cmp` debe dar igual.

## Teclado

`Ctrl K` paleta «Ir a…» · `?` ayuda · `/` buscar (Feeds) · `A` `R` `E` `→` en Revisión · `Esc` cierra diálogos y paneles · `Tab` / `Mayús+Tab` navegan · «Saltar al contenido» con el primer `Tab`.
Los atajos de **una sola tecla** se pueden desactivar con el botón «Atajos» de la cabecera (WCAG 2.1.4); `Ctrl K` y la navegación normal no dependen de eso.

## Accesibilidad

Objetivo: **WCAG 2.2 nivel AA**. Lo que se hizo:

- Estructura: regiones (`banner`, `nav`, `main`), un `h1` por sección (el foco va a él al cambiar de sección y el título de la pestaña lo refleja), `aria-current` en la sección activa, enlace «Saltar al contenido».
- Contraste: paleta calculada (texto ≥ 4,5:1, bordes de controles ≥ 3:1) en tema **claro y oscuro**; tema automático (el del sistema) o manual; soporta `forced-colors` y `prefers-reduced-motion`.
- Teclado y foco: contorno de foco visible en todo, diálogos nativos (`<dialog>`: foco atrapado, `Esc`, el foco vuelve a quien lo abrió) en lugar de `confirm()`/`prompt()`, tablas desplazables con foco.
- Información no solo por color: los estados llevan texto en español («Vídeo por aprobar», «En duda»…); los avisos correctos duran 6 s en una región `status` y los errores se quedan hasta cerrarlos en una región `alert`.
- Tablas con título y cabeceras `scope`; controles con nombre accesible; objetivos táctiles ≥ 24 px (≥ 44 px en móvil); sin desbordamiento horizontal desde 320 px.

### Cómo se comprueba

```powershell
npm test                                           # tests/admin-a11y.test.ts: paleta, estructura y reglas estáticas (sin navegador)
$env:CMS_URL="http://127.0.0.1:3100"; $env:CMS_KEY="<tu API_KEY>"
npm run a11y:audit                                 # 9 secciones: nombres, encabezados, contraste real, tamaño, foco, reflow
npm run a11y:audit -- --theme dark --width 375     # oscuro y móvil
node tools/ui-tour.cjs                             # recorrido funcional de las 10 secciones (estados vacíos, filtros, tutorial, móvil)
npm run a11y:flows                                 # 19 flujos con teclado (saltar, paleta, diálogos, atajos, tema, clave incorrecta…)
```
(Las dos últimas usan Playwright, que no es dependencia del proyecto: instálalo globalmente y exporta `NODE_PATH`.)

### Límites conocidos

- Las comprobaciones automáticas detectan lo mecánico; **no se ha revisado con un lector de pantalla** (NVDA/JAWS/VoiceOver) ni con usuarios con discapacidad. Es lo siguiente a hacer.
- La paleta de comandos y el panel lateral de Feeds usan roles básicos, no el patrón completo de *combobox*/*listbox* de WAI-ARIA.
- El contraste de texto sobre fotos o sobre el reproductor de vídeo no se evalúa; los vídeos generados no llevan subtítulos incrustados accesibles aparte (los subtítulos están quemados en la imagen) ni descripción de audio.
- Solo español; los textos no están preparados para traducirse.


## Diseño y navegación (v3)

- **Estilo:** colores del logotipo (cian → magenta sobre negro), esquinas rectas, sombras duras y tipografía monoespaciada del sistema (sin fuentes externas: la CSP no las permite). Tema oscuro por defecto; el botón «Tema» cicla oscuro → auto → claro.
- **Botones:** todos con la misma altura (34 px), relleno y tipografía; solo cambian de color según su función (acento, correcto, peligro).
- **Movimiento:** entrada de cada página con pasos (`steps()`), pulsación de botones y cursor parpadeante en el título. Se desactiva con «reducir movimiento» del sistema.
- **Rutas:** cada sección tiene URL (`/admin#/videos`, `#/cuentas`…) y el editor de un vídeo también (`#/videos/<id>`): Atrás/Adelante funcionan y se puede guardar o compartir el enlace (siempre pide la clave).

- **Búsqueda de feeds (Nueva publicación):** escribir no repinta la pantalla: el campo conserva el foco y lo escrito, solo se rehace la lista (pausa de 250 ms, `Intro` busca ya), aparece «Buscando…» y las respuestas que llegan fuera de orden se descartan. Categoría y orden también actualizan solo la lista.
- **Si Ollama no responde:** el guion hace **3 intentos como máximo** (pausas de 3 y 6 s, ≈ 10 s en total) y se para. Antes de crear un vídeo, el panel comprueba Ollama; si no responde (o falta el modelo) **no crea nada** y te lo explica con los comandos para copiar (`ollama serve`, `ollama list`, `ollama pull <modelo>`, el perfil `ollama` de Docker). Si falla durante el guion, el paso **«Guion IA»** se marca con «!» y aparece el mismo aviso con **Comprobar de nuevo** (también se comprueba solo cada 4 s) y **Reintentar el guion**, que no gasta otro intento si Ollama sigue apagado. El panel **no puede arrancar programas de tu equipo**: lo arrancas tú y él lo detecta. Lo que escribías (URL, tema o texto propio) se conserva.
- **El paso que parpadea** en el indicador es el que trabaja de verdad: «P» mientras Ollama escribe el guion y «E» mientras se renderiza (antes parpadeaba siempre «E»).
- **Vistas previas de fondos (Openverse, Flickr, Pixabay):** el servidor las descarga con **como mucho 3 a la vez** (el navegador pide muchas de golpe y las APIs limitan por ráfaga), reintenta una vez los fallos pasajeros (429, 5xx, tiempo agotado) y, si la miniatura falla, **prueba con la imagen original**. Si no hay forma, la tarjeta muestra «Sin vista previa» con el motivo (`miniatura: HTTP 424 · original: HTTP 403`) y se puede elegir igualmente. Un rechazo de una API de miniaturas ya no pone ese servidor en pausa para el resto de imágenes.
- **Publicaciones → Fallidas:** incluye también las **noticias que no llegaron a publicarse** porque su guion o vídeo no se pudo generar (p. ej. Ollama apagado), con el motivo y un botón **Reintentar** para las de Ollama. El contador de la sección las suma.
- **Publicaciones → Calendario:** un **mes navegable** (‹ ›, datos de los últimos 120 días, fechas en UTC) con, por día, las publicaciones por red (verde = publicadas, rojo = fallidas, «✕» = noticias sin generar); al pulsar un día se ve su detalle. Debajo, el gráfico **Aportación por red**: una cuadrícula tipo «contribuciones» (17 semanas, de lunes a domingo) para todas las redes y para cada una, con 5 niveles de verde y contorno rojo en los días con fallos.
- **Panorama 360° → «Requiere tu atención»:** cada aviso tiene **Ver (filtradas)**, que abre la sección con el filtro ya puesto (p. ej. Noticias → Fallidas, Publicaciones → Fallidas) y, en los fallos, **Marcar como vistas**: ya los has revisado y dejan de contar en Panorama y en el contador del menú. Siguen en su lista con la etiqueta **Visto** (con «Quitar “visto”» por si te arrepientes) y **reaparecen solos si cambian de estado** (por ejemplo, si reintentas y vuelve a fallar). Panorama indica cuántos fallos vistos hay. Es un cambio de base de datos (migración `0005`, se aplica sola al arrancar).
- **Progreso de una publicación:** el seguimiento muestra una **barra** con la fase, el porcentaje, el tiempo transcurrido y los segundos que se estiman restantes. Es una **estimación**: se calcula con lo que tardaron los últimos guiones y renders de tu equipo (por defecto 45 s y 90 s si aún no hay historial) y nunca llega al final de su tramo hasta que la fase termina de verdad. Las fases que esperan a una persona (revisar el guion, aprobar el vídeo) no llevan tiempo.
- **Menos peticiones:** el seguimiento hace **una sola petición** (`/v1/admin/follow/<id>`: noticia + cola filtrada + progreso) cada 2,5 s, en vez de dos; se **detiene con la pestaña oculta** y baja a una cada ~7 s cuando espera a una persona. Los promedios se guardan 5 minutos.
- **¿HTTP/2?** No es un cuello de botella aquí: el panel se sirve en `127.0.0.1` (sin latencia de red) y las peticiones son pocas y pequeñas. Los navegadores solo usan HTTP/2 sobre TLS (HTTPS); activarlo exigiría un certificado local o un proxy inverso (Caddy/Nginx) delante, a cambio de una mejora que en un panel local no se nota. Lo que sí pesaba eran los **sondeos repetidos**, que es lo que se ha reducido. Si algún día expones el panel por Internet, ponlo detrás de un proxy con HTTPS: ahí HTTP/2 viene incluido.
- **Del editor a la revisión:** «Editor completo» / «Editar y regenerar» guarda antes lo que hayas escrito en la revisión y, en el editor, el botón **← Volver a la revisión** te lleva de nuevo a ese mismo vídeo para aprobarlo, sin pasar por la cola de pendientes.
- **Feeds → ⬆ Importar lista:** trae un OPML o una lista de URLs, comprueba cada feed de forma segura desde el servidor (notas A/B/C/X) y guarda solo lo que sirve; ver [FEEDS.md](FEEDS.md#importar-tu-propia-lista-opml-o-urls).

## Contexto del canal por vídeo y editor compacto

- **Contexto («plantilla» del canal):** se define en **Cuentas → Contexto** (instrucción para el guion + duración objetivo; una cuenta puede ser la predeterminada). Al **crear** un vídeo (noticia, texto propio o dossier de bolsa) aparece el selector **«Contexto del canal»**: *Predeterminado*, *Sin contexto* o cualquier cuenta con contexto. Se guarda por vídeo y el análisis lo usa al escribir el guion. En **Vídeos → editar** la cabecera muestra cuál se aplicó («Contexto: porquecae · 40 s») o «Sin contexto de canal».
- **Editor:** las **fotos del último render** están junto al vídeo (un clic las añade a «Fondos»); en «Fondos», **↻** cambia solo ese fondo por otra foto (de la búsqueda o del último render); los controles de las tarjetas quedan alineados; la **noticia original** completa está al lado del texto del vídeo, con buscador y «＋ al texto» por párrafo; junto a la categoría se ve la **paleta** que usará el vídeo; la **portada** está plegada; las **cuentas** pendientes de publicar aparecen marcadas.


## Editor de vídeo: orden de las cajas y portada

«Avisos y datos» va plegado con un contador (⚠ avisos, ✗ cifras corregidas). Bajo «Contenido» está la «Noticia original» plegada. «Portada» e «Iconos» van lado a lado. En la portada se elige la imagen de fondo entre las fotos del render, las elegidas a mano, las propias y las de la búsqueda abierta (también sirve si el vídeo no lleva fotos): se baja el original con la misma protección SSRF y solo se usa para la portada.

## Móvil

El panel se usa en pantallas desde 320 px: sin desbordes horizontales en ninguna sección (revisado en Chromium a 320, 360, 390 y 768 px), cabecera compacta (sin versión, atajos ni ayuda), menú en tira con scroll que deja la sección activa centrada, columnas del editor que se apilan, y en pantallas táctiles se ocultan los atajos de una tecla y los controles tienen al menos 40 px de alto.

## Cortes y microcortes de conexión

- **Servidor → internet:** cada petición a noticias, Yahoo, Wikipedia… se anota como «llegó» o «no llegó» (`@cms/netwatch`). Un error HTTP (429, 500) cuenta como «llegó»; solo son corte los fallos de red (DNS, conexión cortada, tiempo agotado, rechazo, TLS). Éxitos y fallos mezclados en pocos minutos = **microcortes**.
- **Al analizar un tema o buscar noticias**, si fallaron peticiones durante la operación el panel avisa: «⚠ Conexión inestable: 1 de 2 peticiones fallaron (conexión cortada). Lo encontrado puede estar incompleto» con **«Recrear informe»** / **«Repetir búsqueda»** para cuando creas que vuelve la conexión, y **«Comprobar conexión»** (sondea ahora Noticias, Mercado y Referencia y dice cuál falla y por qué).
- **Navegador → panel:** si el navegador pierde la red o el servidor del panel no responde, aparece un aviso fijo («Sin conexión con el servidor del panel»); al volver cambia a «La conexión parece haber vuelto» con **«Reintentar»**. Nada se reintenta solo en bucle: decides tú.
- **Vídeos fallidos por la red** (el último error menciona `fetch failed`, `ENOTFOUND`, tiempo agotado…): el editor ofrece **«Recrear ahora»** (vuelve a generar voz y vídeo).
- API: `GET /v1/admin/net/status[?probe=1]`.

## Estado de los modelos
En la cabecera hay un indicador (`Modelo conectado` / `Modelo desconectado` / `Modelo: clave rechazada` / `Modelo sin configurar`) que se comprueba solo cada 20 s mientras la pestaña está visible (como la comprobación de `dev.ps1`). Al pulsarlo se abre el detalle: modelo de lenguaje (Ollama, llama-server, LM Studio o Strata: servidor, dirección, latencia y si hay clave de API; nunca se muestra su valor) y modelo de profundidad del «parallax» (opcional; solo el nombre del archivo). La consulta es ligera: lista los modelos del servidor, no carga nada ni gasta tokens. Ruta: `GET /v1/admin/models/status`.

Un `401/403` se distingue de «caído»: con Strata significa que su clave de API se renovó y la de `docker.env`/`.env` quedó vieja; el aviso explica cómo sincronizarla (`scripts\start-system.ps1`).


## Fondos al crear un vídeo

En «Nueva publicación», junto al contexto del canal, hay dos casillas:
- **Sin imágenes de fondo**, marcada por defecto: solo el fondo animado y las escenas.
- **Parallax**, desmarcada y solo disponible si hay imágenes.

La elección se guarda con el vídeo (`article_visuals:<id>`) y el worker la aplica al análisis (`imagesMode: "none"` / `parallax`). Después se puede cambiar en el editor (Fondos). Un tutorial nunca lleva fotos de fondo, así que en su tarjeta no aparecen las casillas.

## Tutorial: requisitos previos, ejemplo real y plan de curso

- **Requisitos previos:** si un concepto elegido da por sabido otro que no está en la selección (por ejemplo, el MACD da por sabida la media exponencial), sale un aviso con el botón «Añadir». No bloquea: el guionista recibe «SE DA POR SABIDO…» y solo lo menciona.
- **Ejemplo real:** se puede elegir un valor del catálogo (IBEX y sus valores, acciones de EE. UU. o cripto). Los indicadores que se calculan de los precios (medias, bandas, MACD, RSI, estocástico y volumen) se dibujan entonces con velas diarias reales, con el rótulo «EJEMPLO REAL · NOMBRE» y la fuente y fecha debajo. Las figuras y las velas sueltas siguen siendo ilustración, porque un tramo real no tiene por qué mostrarlas.
- **Plan de curso:** todos los conceptos en 18 episodios de hasta 3, de menos a más nivel, y cada uno apoyado solo en los anteriores. Los episodios ya creados salen tachados como «hechos». «Usar» rellena la selección con ese episodio.

## Guion completo en «Tema» (ingesta directa)

Si en «Tema» escribes el **guion completo** y pulsas «Usar como guion», ese texto es el que se locuta y se monta, **sin modelo**: ni se reescribe, ni se resume, ni se contrasta. La tarjeta muestra las palabras y los segundos aproximados y permite cambiar el título. Si nombra conceptos de bolsa, ofrece el «Vídeo de clase» (escenas ilustradas de esos conceptos, sin fotos de fondo). Las cifras, los lugares y las escenas salen del propio guion. Funciona aunque Ollama esté apagado. Con un texto de 40 palabras o más con frases, el panel lo sugiere solo.

## Avisos del montaje

Al renderizar, el worker revisa el vídeo con su línea de tiempo real (`lintVideo`): escenas que no da tiempo a leer, tramos de más de 14 s sin cambios, huecos sin escena, subtítulos de más de 21 caracteres por segundo, un cierre sin tiempo y, en las clases, el guion visual de cada concepto. Salen en «Avisos y datos» como «🎬 Montaje» y no bloquean nada. Para probar un guion antes de crearlo: `npm run video:sim -- --file guion.txt` (o `tutorial:sim` para una clase).

## Demo en línea

`docs/demo/` es una copia **estática y de solo lectura** del panel para GitHub Pages: `https://xpl0siv.github.io/community-manager-spread/demo/`
(requiere activar Pages sobre la carpeta `docs/` en los ajustes del repositorio; el mismo Pages que usa el relé OAuth de TikTok).

- Sin servidor: `demo-shim.js` sustituye `fetch()` por respuestas grabadas (`fixtures.json`) y rechaza cualquier acción que escriba
  («Modo demo…»). Entra directo, sin clave.
- Los datos son **inventados** (cuentas «de ejemplo», sin credenciales). Se graban de la API real sembrando una BD local desechable,
  así que tienen las mismas formas que en producción: `DEMO_DATABASE_URL=postgresql://…/media_demo_test node --import tsx scripts/demo/build.mts`
  (la BD debe ser local y acabar en `_test`).
- los módulos del panel (`main.js`, `core/`, `shell/`, `features/`) y `app.css` son copias exactas del panel real; `tests/demo.test.ts` falla si dejan de coincidir (hay que regenerar) y vigila que la demo
  no incluya claves, rutas privadas ni URL firmadas.
- Sin vídeos ni miniaturas (no se publican ficheros de medios); las secciones que dependen de un servidor (modelos, conexión de cuentas) se
  ven vacías o sin conectar.
