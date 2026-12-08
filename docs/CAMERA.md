# El camarógrafo (plano, ángulo y movimiento por escena)

Módulo `packages/renderer/src/camera.ts`. Trabaja **con el guionista** (qué se dice) **y el director** (qué escena toca en cada momento,
`director.ts`) y decide CÓMO se mira cada escena. Es determinista, sin IA, y se desactiva con `RENDER_CAMERA=false`.

## Núcleo de la teoría que aplica

| Concepto | Qué decide | Cómo lo traducimos |
|---|---|---|
| **Valor de plano** (tamaño) | Descriptivos/abiertos (GPG, PG, PE) sitúan; narrativos (PA, PM, PMC) muestran la acción; expresivos/cerrados (PP, PPP, PD) dan énfasis | Zoom base de la escena (`SIZE_SCALE`: de 0,92 a 1,09) |
| **Ángulo** | normal = neutral · picado = inferior, frágil · contrapicado = ensalza, magnifica · cenital = vista desde arriba · holandés = inestabilidad | normal: nada · picado/contrapicado: compresión/estiramiento vertical de ≈ 3,5 % · cenital: deriva de ≈ 1° · holandés: inclinación de ≈ 3,5° |
| **Movimiento** | acercarse concentra la atención; alejarse revela el contexto; paneo/inclinación dan variedad | push-in / pull-out (≈ 3 % de recorrido), pan, tilt (≈ 1,8 % del ancho) |
| **Ritmo** | no repetir, variar | ver reglas |

### Qué plano toca (función narrativa)
- **Primera escena** → PG («establishing shot»), que se abre (pull-out). **Lugar / mapa / terremoto** → GPG o PG cenital que se abre.
- **Cifras** (`stat`) → PP que se acerca. **Cambio «de X a Y»** (`change`) → PP que se acerca, **contrapicado si sube y picado si baja**.
- **Subida** (`rise`) → contrapicado. **Caída** (`fall`) → picado que se aleja. **Alerta** → plano holandés.
- **Texto y tarjetas** (`compare`, `summary`, `rank`, `table`, `quote`…) → PM casi estático y **sin zoom** (legibilidad).
- **Llamada a la acción** → PP que se acerca. **Datos en barras** → cenital estático.

### Reglas de ritmo
1. No se repite (tamaño, movimiento) en dos escenas seguidas (se alterna push-in/pull-out y, si hace falta, paneo/inclinación).
2. Como mucho un ángulo marcado cada tres escenas (salvo `change` y `alert`, que los pide el dato).
3. Las escenas cortas (< 2 s) se mueven menos; las largas (> 5 s) algo más.
4. En escenas con texto el movimiento es mínimo (amount ≤ 0,35).

## Límites y rendimiento (medido)
- El motor es 2D (CPU): **no hay 3D ni perspectiva real**. Picado y contrapicado son aproximaciones de una transformación 2D.
- Todo se reduce a **como mucho 5 tweens de transformación** (escala, desplazamiento, rotación) sobre un grupo envolvente de la escena:
  no hay trabajo extra por píxel. El zoom total no pasa de ≈ 1,12 porque el escenario recorta lo que se sale (una escena de prueba con
  la etiqueta pegada al borde se recortaba y se corrigió moviéndola; **las escenas nuevas deben dejar ≈ 8 % de margen**).
- Coste medido en renders completos de 34,5 s (CPU de usuario, mínimo de 3 pasadas por configuración): **entre +1,9 % y +5,9 %** según la
  pasada (la máquina de pruebas tiene ruido); los planos estáticos de texto no cuestan nada (no se reescala). Para quitarlo: `RENDER_CAMERA=false`.

## Y el 3D de HyperFrames
HyperFrames ofrece (registro `registry/`, nombres vistos; solo `glitch` y `grain-overlay` se leyeron de verdad): `transitions-3d`,
`code-3d-extrude`, `product-turntable`, `camera-dolly-zoom`, `cuboid-carousel`, `three-orbiting-cards`, `camera-rig-depth-stack`,
`parallax-zoom`, `cinematic-zoom`, `camera-shake`, `char-slam-explode`, `headline-slam`, `light-leak`, `flash-through-white`, `glitch`
(WebGL con fragment shader)… Son HTML/WebGL que corre en un navegador: **`cms-render` no puede ejecutarlos** (es un reproductor 2D en
CPU) y meterlos en el camino de dibujo rompería el rendimiento. La vía que no lo toca:
1. **Fuera de línea**: renderizar con HyperFrames un clip 3D corto (p. ej. una moneda que gira, una caja que se extruye, una transición
   `glitch`) a vídeo/PNG con canal alfa, **una vez**, y guardarlo como recurso del catálogo.
2. **Dentro**: un nodo `clip` en `cms-render` que reproduce ese recurso como una textura más (decodificado por ffmpeg, mezclado como la
   imagen de fondo). Coste = un blit por fotograma, como las fotos.
3. El camarógrafo decide **cuándo** entra el recurso (p. ej. «irrupción» en la portada, moneda en una escena de dinero) igual que decide el
   plano. **Esto último NO está implementado**: es el siguiente paso si se quiere.

## Transiciones coordinadas con la cámara

El camarógrafo (`planTransitions` en `camera.ts`), a partir del plano que sale, el que entra y lo que cuenta la escena (director), elige una transición especial como las de «Atenuaciones y desenfoques» de un editor de vídeo: **quemar** al entrar la llamada a la acción, **fundido en negro** al entrar el resumen, **desenfoque** que se aclara al entrar un lugar/mapa/gráfico, **fundido en blanco** al entrar una cifra o alerta, **mosaico** en un salto de plano de 3 o más escalones y **bandas horizontales** al pasar a un ángulo cenital u holandés. Ritmo: una cada ≥ 3,5 s, nunca la misma dos veces seguidas y nunca en la primera escena. Mosaico y desenfoque son efectos REALES sobre lo ya dibujado (nodo `fx` de Rust, `fxpost.rs`; el desenfoque grande se hace a media resolución); el resto son superposiciones. Ajuste: `RENDER_TRANSITIONS=true|false` (necesita `RENDER_CAMERA`).

## Cámara de llegada (V-209): coste casi nulo

Antes la cámara hacía un zoom o desplazamiento continuo durante TODA la escena: cada sprite (texto, iconos, tarjetas, gráficos) se reescalaba con filtro en cada fotograma. Medido con el motor actual, **+11 % de CPU en noticias y +21 % en tutoriales**. Ahora cada plano es una **«llegada» de ≈ 1 s**: la escena entra desde su pose inicial (más lejos con plano abierto o push-in; más cerca con plano cerrado o pull-out; algo desplazada en los paneos; como máximo ≈ 12 % con el plano más extremo y ≈ 4-8 % lo habitual) y se **asienta en el encuadre completo** (escala 1, sin desplazamiento), donde se queda. Asentada se dibuja sin remuestrear (camino rápido) y el texto se lee más nítido. Solo el **ángulo** (picado, contrapicado, holandés, cenital) persiste, y ya se limita a una escena de cada tres. Medido: **+2-3 % de CPU** (en el nivel del ruido de la medida, ±1,5 %). Cero literal no es posible mientras haya movimiento: los fotogramas de la llegada siguen reescalándose.

