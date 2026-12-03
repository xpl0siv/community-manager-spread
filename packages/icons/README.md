# @cms/icons

Catálogo **cerrado** de ilustraciones para las escenas de los vídeos (personas por oficio, animales, vehículos,
edificios, objetos, clima…). La IA solo puede elegir claves de este catálogo: nunca rutas ni archivos arbitrarios.
No hay iconos de personas concretas: los oficios se representan de forma genérica.

- Arte: **Noto Emoji** de Google (Apache-2.0), obtenido de `@svgmoji/noto@2.0.0`. Texto de licencia en
  `LICENSE-NOTO-EMOJI.txt`. Los SVG no están modificados salvo la eliminación de comentarios XML.
- `src/catalog.ts` lista cada icono con su código Unicode (`code`), categoría y alias en español e inglés
  (usados por la búsqueda por palabras clave de respaldo). Está generado: para añadir o cambiar iconos, localiza el
  archivo `<code>.svg` en `@svgmoji/noto/svg`, cópialo a `assets/<key>.svg` y añade la entrada.
- Los SVG se cargan con `<img>` (no en línea), así los identificadores internos no chocan entre iconos.
