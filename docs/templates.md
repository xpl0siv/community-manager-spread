# Plantillas de vídeo

La composición se genera por código en `packages/renderer/src/compose.ts` (HyperFrames + GSAP, sin CDN)
y se adapta al contenido de cada noticia. Versión actual: **0.3.0** (se guarda en `scripts.template_version`).

## Qué se muestra y de dónde sale cada cosa

| Elemento | Cuándo | Origen / verificación |
|---|---|---|
| Etiqueta de categoría (ECONOMÍA, POLÍTICA…) | siempre | `category` de la IA |
| **ÚLTIMA HORA** (roja, pulsante) | `urgency ≥ 0.8` | `urgency` de la IA |
| **Lugar** (chip con icono) | si la noticia lo indica | `location`: el nombre y su fragmento deben figurar **literalmente** en la fuente; si no, se descarta y la noticia se marca para revisión. El guion debe mencionarlo. |
| **Gráfico de barras** | ≥ 2 datos con la misma unidad | `dataPoints`: cada dato exige un fragmento literal de la fuente que contenga esa cifra. Los no verificables se descartan. |
| **Cifra destacada** | 1 dato | ídem |
| Momento del gráfico | cuando se pronuncia la cifra en la locución | posición de la cifra en el guion + tiempos reales de Edge TTS |
| **Escenas ilustradas** (3-6 por vídeo) | siempre | La IA elige iconos del catálogo cerrado; si no lo hace bien, se infieren del guion por palabras clave. Ver abajo. |
| Fotos con movimiento (zoom/desplazamiento) | si hay imágenes | Openverse, solo licencias de `IMAGE_LICENSES` |
| Fondo animado | si no hay imágenes | generado por código, color según categoría |
| Subtítulos con **palabra activa** | siempre | la palabra que se pronuncia se tiñe sutilmente; las dichas quedan blancas y las pendientes atenuadas. Tiempos por palabra de Edge TTS (biblioteca Python); si no hay, por frase (SRT) y la palabra se interpola |
| Pie: **Fuente** + crédito de imagen | siempre | hostname de la noticia; autor y licencia de cada foto |

**Nunca se calculan ni se inventan cifras.** Si el artículo no trae datos comparables, no hay gráfico.

## Escenas que recrean la noticia

La IA identifica qué protagoniza la noticia (un objeto, un animal, un oficio, un lugar) y propone una secuencia de escenas
animadas con iconos de un **catálogo cerrado de 217 ilustraciones** (`packages/icons`, Noto Emoji de Google, Apache-2.0):

| Layout | Animación | Ejemplo |
|---|---|---|
| `hero` | el protagonista aparece con rebote y flota | un perro, un edificio |
| `travel` | un vehículo/animal/persona cruza la escena sobre una carretera en movimiento (de frente, como un tren o un oso, «se acerca») | un autobús → la ciudad |
| `duo` | dos elementos que se relacionan, unidos por puntos | gobierno + edificio |
| `crowd` | varias personas o animales aparecen en cascada | vecinos, manifestantes |
| `rise` / `fall` | el elemento y una flecha verde/roja que se dibuja | precios, ventas |
| `place` | un pin cae sobre una cuadrícula con ondas y el nombre del lugar | «Valencia» |

- Cada escena empieza **cuando se pronuncia su frase ancla** (3-6 palabras literales del guion) y dura hasta la siguiente.
- La palabra destacada de cada escena (`keyword`) debe figurar **literalmente** en el guion.
- Si hay un gráfico de datos, las escenas se reducen y suben mientras el gráfico ocupa la parte inferior.
- **La IA no puede elegir archivos ni rutas**: solo claves del catálogo; las desconocidas se descartan. Si quedan menos de 2 escenas
  válidas, se infieren del guion (`inferScenes`).
- **Nunca se retrata a personas reales**: hay iconos de oficio genéricos (alcalde → `official`, policía, médico, juez…). El nombre,
  si se menciona, aparece solo como texto literal.
- Son ilustraciones de apoyo, no una reconstrucción de lo ocurrido.
- El catálogo está en `packages/icons/src/catalog.ts` (alias en español e inglés para el respaldo por palabras clave).

## Imágenes sin copyright

- Buscador: [Openverse](https://openverse.org) (sin clave de API). Por defecto solo `cc0` y `pdm` (dominio público),
  que no exigen atribución. Con `IMAGE_LICENSES=cc0,pdm,by` también acepta CC BY y muestra el crédito en el vídeo.
- Son **imágenes de archivo ilustrativas**: el vídeo lo indica («Imagen ilustrativa») para no sugerir que muestran el hecho real.
  La IA solo propone palabras clave genéricas (nunca nombres de personas ni marcas).
- Se registran en la tabla `article_visuals` (URL, licencia, autor) para trazabilidad.
- **Privacidad:** a Openverse solo se envían esas palabras clave, nunca el texto de la noticia. Desactívalo con
  `IMAGES_ENABLED=false`. Las descargas solo admiten HTTPS a direcciones públicas, con límite de tamaño y tipo (JPEG/PNG/WebP),
  y se re-codifican con FFmpeg.
- Comprueba tu conexión con: `npm run cms -- images:test "city street"`.
- La licencia la declara cada imagen en Openverse; este proyecto no puede garantizarla jurídicamente. Revisa el vídeo antes de publicar.

## Aprobación en dos pasos

1. **Guion** (`review:list` / `review:approve`) — antes de gastar tiempo en renderizar.
2. **Vídeo final** (`video:list` / `video:approve`) — antes de publicar. Con `review_all` es obligatorio; con
   `review_flagged` solo si la IA marcó la noticia; con `fully_automatic` no hay pasos manuales.

## Añadir una plantilla o formato

`TEMPLATE_VARIANTS` y `LAYOUT` en `compose.ts` definen los formatos (`news-vertical` 9:16, `news-horizontal` 16:9).
Un formato nuevo es una entrada en ambos mapas; un tema nuevo, una entrada en `THEME`.
Tras cualquier cambio visual, renderiza con `RUN_RENDER_TESTS=1 npm test` y revisa los fotogramas.
