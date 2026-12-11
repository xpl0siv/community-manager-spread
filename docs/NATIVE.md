# Motor de render nativo (Rust)

`native/cms-render` dibuja los fotogramas directamente en la CPU y los codifica con ffmpeg, sin abrir Chrome. HyperFrames sigue siendo el motor de respaldo y la referencia visual.

```
guion + escenas ─▶ buildNativePlan (TypeScript: diseño, tiempos, animaciones) ─▶ plan.json ─▶ cms-render (Rust) ─▶ ffmpeg ─▶ MP4
```

- **El diseño vive en TypeScript** (`packages/renderer/src/native.ts`): paletas, 14 layouts, fondos, transiciones, subtítulos con palabra activa, gráficos. Emite un árbol de nodos con «tweens» (curvas de GSAP) y Rust solo lo reproduce.
- **Rust** (`native/cms-render/src`): evaluador de curvas, sprites cacheados (rectángulos con sombra, iconos SVG con resvg, texto con Inter incrustada), máscaras, capas y fotogramas en paralelo (rayon).
- **Selección** con `RENDER_ENGINE` (`auto` = nativo si hay binario y, si falla, HyperFrames; `native`; `hyperframes`) y `RENDER_NATIVE_ENCODER` (`x264` | `nvenc`).
- **Binario**: `native/bin/cms-render(.exe)` (lo descarga `install.ps1`/`update.ps1` de la pre-versión `native-latest` y comprueba su SHA-256) o `native/cms-render/target/release/` si lo compilas (`cargo build --release`), o `CMS_RENDER_BIN`.

## Arquitectura del compositor (TypeScript, por dominios)

`packages/renderer/src/native.ts` es solo una **fachada**: re-exporta la API pública. El código que construye el plan vive en
`packages/renderer/src/native/`, en tres capas cuyas dependencias van siempre hacia dentro (lo comprueba
`packages/renderer/test/architecture.test.ts`):

| Capa | Qué contiene | Puede importar de |
| ---- | ------------ | ----------------- |
| `domain/` | Modelo del plan (`N`, `Tw`, `NativePlan`) y reglas puras: editorial (gancho, palabras clave, literalidad, densificado), clips, formato y textos del cierre | solo `domain/` |
| `composition/` | Cómo se dibuja: lienzo de escena `C`, pintura, efectos, apertura/portada, gráfico y `layouts/` | `domain/`, `composition/` |
| `application/` | Casos de uso: `scenesToNodes`, `buildNativePlan`, dossier, `writeNativePlan` | todas |

**`buildNativePlan` = tubería de etapas** (`application/build/`): `index.ts` encadena 14 etapas con una responsabilidad cada una
(`context`, `direction`, `backdrop`, `captions`, `scene-specs`, `timeline`, `sound`, `camera`, `data-chart`, `badge`, `narrator`,
`text-layers`, `footer`, `assemble`). Cada etapa recibe lo que producen las anteriores (`c`) y devuelve solo lo que usan las siguientes;
ninguna reasigna lo de otra. El orden importa: cada etapa añade sus capas encima de las anteriores.

**Escenas = estrategias.** Cada tipo de escena es una función `SceneLayout` registrada en `composition/layouts/index.ts`
(`SCENE_LAYOUTS`), una por fichero (`layouts/<familia>/<escena>.ts`), en las familias `narrative`, `figures`, `sports`, `geo`, `tech` y `closing`. Para añadir una escena:
escribe la función en su familia, regístrala y añade su prueba; `scenesToNodes` no cambia.

**Refactorizar sin cambiar el vídeo.** Con `CMS_GOLDEN_DIR=<dir>`, cada plan que generan los tests se guarda como huella
(`golden.ts`, rutas temporales y UUID normalizados). Ejecuta la suite antes y después y compara con `diff -r`: si todo coincide,
el plan de cada vídeo es idéntico byte a byte.

## Qué cambia respecto a HyperFrames

| | HyperFrames | Nativo |
|---|---|---|
| Tipografía | la del sistema (Segoe UI en Windows) | Inter incrustada (idéntica en todos los equipos; algo más ancha, algunos subtítulos saltan de línea distinto) |
| Fondos de rejilla/puntos | CSS | píxeles pintados directamente |
| Trazo de flechas (rise/fall) | `stroke-dashoffset` | revelado de izquierda a derecha |
| Bordes discontinuos del banner de alerta | franjas diagonales | degradado |
| GIFs animados | no | sí (fase GIPHY, pendiente) |

## Cómo comprobar la paridad

`par.mts`-style: se construye el mismo `BuildProjectInput`, se hacen instantáneas de HyperFrames (`hyperframes snapshot --at`) y del nativo (`cms-render plan.json --snap 1.5,3 --snap-dir dir`) y se compara con SSIM. Resultado en V-070.

## GIPHY (opcional)

`GIPHY_ENABLED=true` + `GIPHY_API_KEY` en el `.env` añaden un sticker animado por vídeo (solo con el motor nativo). Por defecto: stickers, clasificación `g`, búsqueda con palabras genéricas según la categoría (nunca texto de la noticia), atribución «GIF vía GIPHY» en el pie, ficha de licencia en `article_visuals` y aprobación humana del vídeo. Presupuesto en memoria de 90 llamadas/hora. Comprobar la clave: `npm run cms -- giphy:test`.

## Retención (master class de vídeos virales)

Con el motor nativo se añaden, configurables con `VIRAL_HOOK`, `VIRAL_PUNCH`, `VIRAL_SFX` y `VIRAL_CTA` (todos `true` por defecto):

- **Gancho cinético (0-2,7 s):** la frase de apertura del guion, a gran tamaño y palabra a palabra, con la cifra resaltada. El guion ya pide una primera frase de ≤ 14 palabras con lo más llamativo y verificable.
- **Zoom punch:** un pequeño golpe de cámara en cada cambio de escena y cada ~2,6 s si la escena es larga.
- **Efectos de sonido sintéticos** (whoosh, pop, hit) generados por ffmpeg y mezclados bajo la voz; sin ficheros externos.
- **Tarjeta final:** pregunta para abrir el debate (según categoría e idioma) y «Guárdalo · Compártelo».
- Se mantiene la neutralidad: no se fabrica indignación ni se exagera; el gancho es curiosidad sobre un dato real.

## Parallax (fotos con profundidad y luz, sin GPU)

Opción por vídeo (**Videos → editar → Fondos → «Parallax»**) o para todos (`PARALLAX_DEFAULT=true`). Solo con el motor nativo; con HyperFrames las fotos van planas.

1. **Profundidad:** `npm run parallax:setup` (lee `DATA_ROOT` de tu `.env`; o `-- <carpeta>`) instala `onnxruntime-node` (sin tocar `package.json`) y deja **Depth Anything V2 Small** (Apache-2.0, 19 MB, SHA-256 comprobado) en `<DATA_ROOT>/models/`. Cada foto se procesa **en CPU** (≈ 0,6–1 s) a un mapa de 518×518 (blanco = cerca) que se guarda junto a la foto.
2. **Movimiento y luz** (`native/cms-render/src/parallax.rs`, nodo `par`): por fotograma, un **trazado de rayos sobre el mapa de profundidad** (como el «parallax occlusion mapping») desplaza cada píxel según su profundidad y lo cercano tapa a lo lejano; las **normales** salen del propio mapa y se ilumina con una **luz que se mueve** (Lambert por píxel) más una niebla suave que oscurece lo lejano. No hay G-Buffer real, GPU ni path tracing: es una aproximación 2,5D barata.
3. **Si falta algo** (modelo, librería, una foto que falla) esa foto va plana y se avisa en el log; el vídeo no se rompe.

**Coste medido** (4 núcleos, 1080×1920, 30 fps, una foto a pantalla completa): ≈ 67 ms por fotograma con parallax frente a ≈ 20 ms sin él; un vídeo de 8 s pasó de ≈ 11 s a ≈ 21 s de render. Los límites: no hay información detrás de los objetos (los bordes de lo cercano se «estiran» un poco), el mapa de profundidad es una estimación y el velo oscuro que garantiza el contraste de los subtítulos reduce lo que se aprecia del efecto.

**Con Docker** (`docker-compose.full.yml`): pon `PARALLAX=true` en `docker.env` y reconstruye (`up -d --build`). El `Dockerfile` instala entonces `onnxruntime-node` (solo el binario de la arquitectura de la imagen) y descarga el modelo a `/opt/cms/models`, comprobando su SHA-256 (la imagen crece ≈ 320 MB). Sin `PARALLAX=true` no cambia nada. Después, activa «Parallax» por vídeo en el panel o con `PARALLAX_DEFAULT=true`.

## GPU (opcional, `RENDER_NATIVE_GPU`)

`RENDER_NATIVE_GPU=true|false` (por defecto `false`) y `RENDER_NATIVE_ENCODER=x264|nvenc`. **Hoy la GPU acelera solo el efecto «parallax»** (el paso más caro por fotograma: ≈ 75 ms en CPU con 4 hilos a 1080×1920); el resto del dibujo (fotos, texto, iconos, tarjetas) sigue en CPU, así que un vídeo sin parallax apenas gana. Pasar todo el compositado a la GPU es un proyecto aparte y no está hecho.

- **Cómo funciona** (`native/cms-render/src/gpu.rs`): wgpu (Vulkan en Linux/Windows, DirectX 12 en Windows) con un shader de cómputo que repite el algoritmo de la CPU (trazado sobre la profundidad, normales, luz y niebla). Las fotos se suben una vez a la GPU; por fotograma solo viajan los parámetros y vuelve la imagen. **Nunca es obligatoria:** sin adaptador, con un adaptador solo por software o si una comprobación inicial (un fotograma pequeño, GPU frente a CPU) no coincide, se sigue en CPU con el mismo resultado y un aviso.
- **Comprobar tu GPU:** `native\bin\cms-render.exe --gpu-selftest` (Linux: `cms-render --gpu-selftest`) dice qué adaptador usa y mide CPU frente a GPU en un fotograma de 1080×1920.
- **Docker:** añade a `docker.env` `COMPOSE_PATH_SEPARATOR=,` y `COMPOSE_FILE=docker-compose.full.yml,docker-compose.gpu.yml` (o usa `-f docker-compose.full.yml -f docker-compose.gpu.yml`) y arranca con `docker compose --env-file docker.env up -d --build`, con `RENDER_NATIVE_GPU=true` (y `RENDER_NATIVE_ENCODER=nvenc` para codificar en la GPU) en `docker.env`; necesita controladores NVIDIA y NVIDIA Container Toolkit. **En Docker Desktop con WSL2 (Windows) la GPU sirve para NVENC, pero NVIDIA no ofrece Vulkan dentro de WSL2: el parallax en GPU puede no encontrar adaptador. Para eso usa el motor nativo fuera de Docker (`scripts\dev.ps1`), donde Vulkan/DirectX 12 ven la RTX.**
- **No confundir** con `RENDER_GPU` / `RENDER_BROWSER_GPU`, que son del motor HyperFrames (Chrome).

## Rendimiento del motor (V-208)

- **Composición rápida de sprites** (`blit.rs`): el 95 % de los dibujos son «source-over» de un sprite sin escala ni giro (fondos desenfocados, tarjetas, SVG de gráficos, capas de escena). Un bucle de enteros con aritmética SWAR (dos canales por registro de 32 bits) y recorte/máscara propios sustituye al recorrido general de tiny-skia (≈ 10 ns/píxel → ≈ 2 ns). Tiene tests contra tiny-skia (diferencia ≤ 2 niveles), con opacidad, recorte, máscara y fuera del lienzo.
- **Cámara en capa** (`st.cam`, solo escenas de concepto): lo de dentro se dibuja a escala 1 (caminos rápidos) y la capa se transforma una vez; −20 % por fotograma en esas escenas. En las escenas de iconos y en el dossier salía más lento (medido), por eso no se usa en ellas.
- **Manchas desenfocadas del fondo**: el desenfoque sigue calculándose a media resolución, pero se amplía una sola vez al prepararlo.
- **Qué manda hoy:** el codificador x264 (≈ 12 ms/fotograma en CPU, compartiendo núcleos con el dibujo); `superfast` no ayuda (el fichero se triplica y el tiempo no baja). Con `RENDER_NATIVE_ENCODER=nvenc` el límite pasa a ser el dibujo.


## Apertura épica con la miniatura (`RENDER_OPENER`)

El primer fotograma del vídeo **es la miniatura**, que es lo que las plataformas enseñan como vista previa. Si se eligió una en el panel (Portada), se usa esa imagen. Si no, el worker compone al vuelo una portada «bold» con el título y la primera foto, sin rasterizarla aparte. A los 0,45 s la portada «golpea»: se contrae con un temblor corto y un destello de acento. A los 0,6 s la cámara la atraviesa (zoom ×1,9 y fundido, despejada a 0,94 s) y debajo ya está el titular disruptivo, que arranca a 0,9 s. Con miniatura, la portada del titular dura 0,54 s más (3,54 s en vez de 3,0 s) y la primera escena entra después.

- Una portada apaisada en un vídeo vertical va como tarjeta entera, para que no se recorte su título, sobre la misma foto desenfocada.
- Funciona igual en el formato de noticias y en el dossier de bolsa. Solo en vertical, con el motor nativo y con `VIRAL_HOOK`.
- `RENDER_OPENER=false` la quita.

## Columnas 3D en «de X a Y»

La escena de cambio («el gasto pasó de 503.000 a 766.000 millones de euros») dibuja dos **prismas isométricos**. Cada uno tiene cara frontal, cara lateral más oscura, tapa más clara y sombra en el suelo. Cada columna es un único SVG que se rasteriza una vez y crece desde la base con la escala del grupo, sin coste por píxel en cada fotograma. El valor inicial va **bajo** su columna, donde la flecha no lo pisa, y el contador llega al valor final con su unidad (`millones de €`).

Más cosas del mismo cambio:
- «52 por ciento», como lo escribe un guion pensado para la voz, cuenta como porcentaje.
- En una cifra suelta, una unidad larga baja a su propia línea y el número reduce su tamaño si no cabe.
- La etiqueta de una cifra suelta es el sujeto literal que la precede («La deuda pública alcanza…» → «Deuda pública»).

## Mapas fuera del catálogo con OpenStreetMap (`MAP_GEOCODE`, apagado por defecto)

El catálogo de lugares (`packages/quakes/src/places.ts`, ≈ 120) no sale a la red. Con `MAP_GEOCODE=true`, un lugar que la noticia nombra («en Getafe», «desde San Martín de la Vega») y que no está en el catálogo se localiza con **Nominatim** (OpenStreetMap). Se cumple su [política de uso](https://operations.osmfoundation.org/policies/nominatim/):

- como mucho 1 petición por segundo y 2 nombres por vídeo;
- un User-Agent que identifica la aplicación, sin datos personales;
- caché en disco de cada nombre, también de los que no se encuentran (`DATA_ROOT/cache/geocode`);
- atribución «© OpenStreetMap contributors» en el mapa.

Solo vale una coincidencia clara: mismo nombre, tipo lugar o frontera, e importancia ≥ 0,35. Así un apellido no acaba en una aldea homónima. Se descartan instituciones, meses y siglas. El rótulo es siempre el **literal** del texto. Una ciudad se enseña con su país alrededor (ventana de 14°), porque el contorno 1:110m no tiene calles. `MAP_GEOCODE_URL` permite usar una instancia propia.
