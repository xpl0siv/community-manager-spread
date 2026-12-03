# @cms/icons

Catálogo **cerrado** de iconos para las escenas de los vídeos. La IA no elige archivos ni rutas: da un nombre y
`resolveIcon()` lo convierte en una clave del catálogo (o lo descarta).

| Estilo | Origen | Licencia | Cantidad | Uso |
|---|---|---|---|---|
| **pro** | Phosphor Icons (duotono) y Material Design Icons, vía Iconify | MIT / Apache-2.0 | 740 | estilo por defecto; vectorial de un color que hereda el color por CSS |
| **emoji** | Noto Emoji (Google) | Apache-2.0 — `LICENSE-NOTO-EMOJI.txt` | 217 | toque opcional (`emoji:<clave>`) o conceptos sin icono pro |

- `src/catalog-pro.ts` está **generado** por `tools/build-icons.mjs` desde `tools/icon-manifest.mjs`: no se edita a mano.
  Cada icono tiene categoría y alias en español e inglés. Los 217 conceptos principales heredan los alias de su emoji.
- `assets/pro/*.svg` y `assets/noto/*.svg` se cargan con el sprite de la composición (pro) o con `<img>` (emoji).
- No hay iconos de personas concretas: los oficios son genéricos.
- Orientación (`iconFacing`): revisada a ojo; los vehículos laterales de Phosphor miran a la derecha, las cabezas de frente se
  «acercan». Ver `docs/VERIFIED.md`.
- Conjuntos **no** usados: Solar y Streamline (CC BY 4.0, exigirían atribución en pantalla).
