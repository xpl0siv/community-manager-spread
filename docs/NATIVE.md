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
