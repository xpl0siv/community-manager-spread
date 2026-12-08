# Motor de render nativo (Rust)

`native/cms-render` dibuja los fotogramas directamente en la CPU y los codifica con ffmpeg, sin abrir Chrome. HyperFrames sigue siendo el motor de respaldo y la referencia visual.

```
guion + escenas ─▶ buildNativePlan (TypeScript: diseño, tiempos, animaciones) ─▶ plan.json ─▶ cms-render (Rust) ─▶ ffmpeg ─▶ MP4
```

- **El diseño vive en TypeScript** (`packages/renderer/src/native.ts`): paletas, 14 layouts, fondos, transiciones, subtítulos con palabra activa, gráficos. Emite un árbol de nodos con «tweens» (curvas de GSAP) y Rust solo lo reproduce.
- **Rust** (`native/cms-render/src`): evaluador de curvas, sprites cacheados (rectángulos con sombra, iconos SVG con resvg, texto con Inter incrustada), máscaras, capas y fotogramas en paralelo (rayon).
- **Selección** con `RENDER_ENGINE` (`auto` = nativo si hay binario y, si falla, HyperFrames; `native`; `hyperframes`) y `RENDER_NATIVE_ENCODER` (`x264` | `nvenc`).
- **Binario**: `native/bin/cms-render(.exe)` (lo descarga `install.ps1`/`update.ps1` de la pre-versión `native-latest` y comprueba su SHA-256) o `native/cms-render/target/release/` si lo compilas (`cargo build --release`), o `CMS_RENDER_BIN`.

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

