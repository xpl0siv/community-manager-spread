# Avisos de terceros

El código de este repositorio es MIT (ver `LICENSE`). Incluye o usa lo siguiente, con sus propias licencias:

| Componente | Uso | Licencia |
|---|---|---|
| **Phosphor Icons** | Iconos profesionales de las escenas (568 SVG, variante duotono), en `packages/icons/assets/pro/` | MIT (© 2023 Phosphor Icons) — `packages/icons/LICENSE-PHOSPHOR.txt` |
| **Material Design Icons** (Pictogrammers) | Iconos profesionales complementarios (172 SVG), en `packages/icons/assets/pro/` | «Pictogrammers Free License»: Apache-2.0, **o la licencia propia de cada icono redistribuido** (no auditados uno a uno; los usados son animales, vehículos, oficios y objetos genéricos) — `packages/icons/LICENSE-MDI.txt` |
| **Noto Emoji** (Google) | Ilustraciones a color opcionales (217 SVG), en `packages/icons/assets/noto/` | Apache-2.0 — texto en `packages/icons/LICENSE-NOTO-EMOJI.txt` |
| **HyperFrames** (HeyGen) | Renderizado de los vídeos (dependencia npm, versión fijada) | Apache-2.0 |
| **GSAP** (GreenSock) | Animaciones. Es una dependencia npm que se copia a cada proyecto de render temporal; **no** se redistribuye en este repositorio | Licencia «Standard no charge» de GreenSock (https://gsap.com/standard-license) — **no es MIT**. Léela antes de usar el proyecto comercialmente o de redistribuirlo |
| **Edge TTS** | Locución (se instala aparte con `pip`; no se redistribuye aquí) | LGPL-3.0-only y MIT; usa el servicio online de Microsoft |
| **Openverse** | Búsqueda de fotos libres (servicio externo) | Cada imagen tiene su propia licencia (por defecto solo CC0 y dominio público); se guarda en `article_visuals` |
| Otras dependencias npm | Fastify, BullMQ, pg, zod, pino… | MIT (ver `package-lock.json`) |

Los vídeos generados contienen iconos de Phosphor, Material Design y, opcionalmente, Noto Emoji; estas licencias permiten su uso
en obras derivadas sin atribución en pantalla, pero hay que conservar los avisos de licencia al redistribuir el repositorio.
Los iconos se obtuvieron vía los paquetes `@iconify-json/ph@1.2.2` y `@iconify-json/mdi@1.2.3`.

## Motor de render nativo (`native/cms-render`)

- **Inter** (tipografía incrustada en el binario) — © The Inter Project Authors, licencia SIL Open Font License 1.1 (`native/cms-render/fonts/OFL.txt`).
- **resvg / usvg / tiny-skia** (rasterizado vectorial) — MPL-2.0 / BSD-3-Clause; **ttf-parser**, **image**, **rayon**, **serde**, **anyhow** — MIT / Apache-2.0.

## Catálogo de feeds RSS

- `packages/media-search/data/feeds.json` deriva de **awesome-rss-feeds** (plenaryapp), licencia **CC0 1.0 Universal** (dominio público): https://github.com/plenaryapp/awesome-rss-feeds. Cada medio conserva sus propios derechos sobre su contenido.

## Natural Earth (contorno del mundo del mapa de terremotos)

`packages/quakes/src/land.ts` contiene tierra firme de Natural Earth 1:110m (https://www.naturalearthdata.com), **dominio público**, simplificada a una cifra decimal. Los sismos son datos del USGS (dominio público de EE. UU.).

## Efecto «parallax» (opcional)

- **Depth Anything V2 Small** (modelo de profundidad, `depth-anything-v2-small-q4f16.onnx`) — © Lihe Yang et al., licencia **Apache-2.0**. No se incluye en el repositorio: `npm run parallax:setup` lo descarga del paquete npm `img-auto-parallax` (MIT, © Anthony Fu), que lo redistribuye sin modificar, y comprueba su SHA-256. Los pesos Base y Large son CC-BY-NC-4.0 y NO se usan.
- **onnxruntime-node** (inferencia en CPU) — MIT; se instala con `npm install --no-save`, no forma parte de `package.json`.
