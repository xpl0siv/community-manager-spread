# Plantillas de vídeo

La composición se genera por código (`packages/renderer`) y se renderiza con HyperFrames + GSAP, sin CDN. Versión
actual: **0.4.0** (se guarda en `scripts.template_version`).

## Quién compone qué

> **La IA dirige; nuestro código compone.** El modelo (Ollama) devuelve un *plan* en JSON —dirección de arte y escenas—,
> **nunca HTML ni JavaScript**. Nuestro compilador lo convierte en una composición de HyperFrames. Así el modelo no puede
> elegir rutas, acceder a la red ni ejecutar nada, y el resultado tiene un diseño coherente aunque el modelo sea pequeño.

Cadena de seguridad y calidad (cada paso tiene tests):

1. **Esquema** (Zod): el JSON debe tener la forma exacta.
2. **Verificación** (`@cms/ai`): iconos solo vía el resolutor del catálogo; todo texto (rótulos, cifras, citas, titulares)
   debe figurar **literalmente** en el guion (o en la fuente, para las citas); cada layout exige sus campos y, si no los
   cumple, se degrada o se descarta.
3. **Normalización** (`@cms/renderer`): segunda línea de defensa antes de compilar.
4. **Linter de HyperFrames** (`hyperframes lint`) sobre lo compilado: si hay errores, se reconstruye con las escenas
   inferidas del guion (`inferScenes`) y se registra en el log.
5. **Validación del vídeo** con FFprobe y **doble aprobación humana** (guion y vídeo) en `review_all`.

## Dirección de arte (`direction`)

| Campo | Valores | Efecto |
|---|---|---|
| `palette` | `auto`, teal, amber, crimson, azure, violet, emerald, slate | acento y fondo; `auto` = por categoría (economía → esmeralda, política → azul…) y carmesí si es «última hora» |
| `mood` | `auto`, serious, urgent, calm, energetic, positive, somber | curvas y velocidad de las animaciones; fija la transición y el fondo por defecto |
| `background` | `auto`, aurora, grid, rays, dots, waves, spotlight | fondo animado determinista |
| `transition` | `auto`, fade, push, zoom, wipe | entrada/salida entre escenas |

## Las 14 escenas

**Con iconos** (placas de cristal con iconos duotono, o iconos grandes con resplandor):

| Layout | Qué muestra |
|---|---|
| `hero` | el protagonista en una placa grande con anillos giratorios y partículas |
| `travel` | un vehículo cruza la escena sobre una carretera en movimiento hacia un destino; los iconos de frente (cabezas de animales, coches de frente) «se acercan» |
| `duo` | dos elementos unidos por una línea con un pulso que viaja |
| `crowd` | varias personas o cosas aparecen en cascada, en distintos tonos |
| `rise` / `fall` | el elemento y una gráfica con flecha verde/roja que se dibuja |
| `place` | un pin cae sobre una cuadrícula con ondas y el nombre del lugar |

**Con texto y datos:**

| Layout | Qué muestra | Verificación |
|---|---|---|
| `stat` | cifra grande que **cuenta hasta su valor** + unidad + etiqueta | la cifra debe estar en el guion o en los datos verificados |
| `compare` | dos tarjetas con icono, etiqueta, valor y barras proporcionales, con «VS» | etiquetas y valores literales del guion |
| `steps` | 2-4 pasos con placas y conectores que se dibujan | etiquetas literales |
| `quote` | cita con comillas grandes, revelada palabra a palabra, con su autor | texto literal de la **fuente** |
| `headline` | titular cinético en mayúsculas con la palabra principal resaltada | frase literal del guion |
| `orbit` | un icono central y 2-4 elementos relacionados que orbitan | iconos del catálogo |
| `alert` | sirena con ondas y franja de aviso | texto literal opcional |

Cada escena empieza **cuando se pronuncia su frase ancla** y dura hasta la siguiente. Si hay un gráfico de datos, las
escenas se reducen y suben mientras el gráfico ocupa la parte inferior.

## Subtítulos

Anclados a los tiempos reales de Edge TTS. La palabra que se pronuncia se tiñe del color de acento; las dichas quedan
blancas y las pendientes atenuadas. Tiempos por palabra con la biblioteca Python de Edge TTS; si no están, por frase
(interpolando la palabra). Líneas equilibradas.

## Iconos (`packages/icons`)

- **740 iconos profesionales** vectoriales de un color, agrupados en 10 categorías: Phosphor Icons (duotono, MIT) y
  Material Design Icons (Apache-2.0), vía Iconify. Heredan el color por CSS, así que cambian con la paleta.
- **217 ilustraciones de Noto Emoji** (Apache-2.0) como **toque opcional** (`emoji:dog`) o cuando un concepto no tiene
  icono profesional (águila, oso, lobo…).
- La IA **no escribe claves**: da un nombre en inglés o español («city hall», «aerogenerador») y el **resolutor**
  (`resolveIcon`) lo convierte en el icono más parecido o lo descarta. No se vuelca el catálogo al prompt (solo ~16 nombres
  habituales por categoría).
- **Nunca se retrata a personas reales**: hay iconos genéricos de oficio; el nombre, si aparece, es texto literal.
- Regenerar el catálogo: `npm i --no-save @iconify-json/ph@1.2.2 @iconify-json/mdi@1.2.3 && npx tsx tools/build-icons.mjs`
  (la lista está en `tools/icon-manifest.mjs`).

## Imágenes de archivo sin copyright

- [Openverse](https://openverse.org), por defecto solo `cc0` y `pdm` (sin atribución); con `IMAGE_LICENSES=cc0,pdm,by` también
  CC BY, con el crédito en el vídeo. Son fondos ilustrativos («Imagen ilustrativa»).
- A Openverse solo se envían 1-3 palabras clave genéricas, nunca el texto de la noticia. `IMAGES_ENABLED=false` lo desactiva.
- Descargas solo HTTPS a direcciones públicas, con límite de tamaño y tipo; se re-codifican con FFmpeg. Quedan registradas en
  `article_visuals`. Prueba: `npm run cms -- images:test "city street"`.
- La licencia la declara cada imagen; este proyecto no puede garantizarla jurídicamente. Revisa el vídeo antes de publicar.

## Añadir una escena, un layout o un formato

- **Escena nueva:** una rama en `buildScenes` (`scenes.ts`) usando las primitivas (`plate`, `bare`, `chip`, `words`,
  `particles`), el tipo en `SceneLayout` (`@cms/contracts`), su verificación en `verifyScenes` (`@cms/ai`) y su
  normalización en `normalizeScene`. Añade un test y comprueba que `hyperframes lint` sigue sin errores.
- **Formato nuevo:** entradas en `TEMPLATE_VARIANTS` y `LAYOUT` (`project.ts`).
- **Revisión visual rápida:** `npx hyperframes snapshot <proyecto> --at 2,5,8` genera PNG de instantes concretos en
  segundos, sin renderizar todo el vídeo.
