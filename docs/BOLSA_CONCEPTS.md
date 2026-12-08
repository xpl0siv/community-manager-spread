# Vídeos de bolsa que explican conceptos: qué tenemos, qué falta y cómo elegirlos

> **Estado (V-202):** el registro de conceptos, el selector del panel («Nuevo vídeo → Tema → Tutorial de bolsa») y el modo tutorial sin contraste ya están hechos con **39 conceptos**. Los §1 y §4 de abajo son el estudio previo; lo implementado se resume en [MARKET.md](MARKET.md#tutoriales-de-conceptos-de-bolsa-tema-libre). Pendiente: datos reales OHLC («ejemplo real»), plan de serie («curso»), prerrequisitos automáticos y los conceptos no recomendados (Elliott, puntos y figuras).

Documento de decisiones. Fuente de consulta: el índice completo y varias páginas de un manual de análisis técnico de referencia (547 páginas, 19 capítulos; PDF escaneado, leído a mano porque no hay OCR en el contenedor). **Es solo material de estudio**: no se copia texto ni figuras del libro al repositorio (los conceptos son de uso común; cada explicación del vídeo se redacta con palabras propias y cada escena se dibuja con nuestro código y nuestros colores). El PDF no se guarda en el repositorio.

## 1. Mapa del manual → qué tenemos

Leyenda: ✅ hecho · 🟡 parcial · ⬜ falta. «Datos» = ilustración sintética (no necesita datos) o real (necesita OHLC/volumen).

| Capítulo del manual | Conceptos explicables | Gráfico representativo | Estado | Datos |
|---|---|---|---|---|
| 1-2 Filosofía y teoría de Dow | tendencias primaria/secundaria/menor, confirmación entre índices, el volumen confirma | tres tendencias superpuestas; dos índices que confirman o divergen | ⬜ | ilustración |
| 3 Construcción de gráficos | línea vs barras vs velas, escala aritmética vs logarítmica, volumen, interés abierto | el mismo precio en líneas/barras/velas; lineal vs log | 🟡 (línea y velas) | ilustración |
| 4 Tendencia | tendencia alcista/bajista/lateral, soporte y resistencia (y su inversión de papel), líneas de tendencia y canal, retrocesos porcentuales (⅓, ½, ⅔), abanicos, **huecos (gaps)**, días de cambio | recta de tendencia, canal, niveles tocados, retroceso en 38/50/62 %, hueco | ✅ tendencia, soporte, resistencia, gap · ⬜ canal, retrocesos, abanico, inversión de papel | ilustración |
| 5 Modelos de cambio | cabeza y hombros (y a la inversa), dobles y triples techos/suelos, platillos y púas (V) | silueta del patrón con la línea del cuello y el objetivo | ⬜ | ilustración |
| 6 Modelos de continuación | triángulos (simétrico, ascendente, descendente), banderas y banderines, cuñas, rectángulos, movimiento medido | figura con las dos rectas que convergen y la rotura | ⬜ (rotura ✅) | ilustración |
| 7 Volumen e interés abierto | el volumen confirma la tendencia; volumen en la rotura; clímax de ventas; ratio put/call | velas + barras de volumen; rotura con volumen alto | 🟡 (barras de volumen y rotura) | ilustración / real |
| 8 Largo plazo | gráficos semanales/mensuales, tendencias de largo plazo | serie larga con tendencia | 🟡 (serie real) | real |
| 9 Medias móviles | media simple/exponencial, cruce de medias (de corto sobre largo), **bandas de Bollinger** y su ancho = volatilidad, sobres | dos medias que se cruzan; bandas que se abren/cierran | 🟡 media simple ✅ · ⬜ cruce, EMA, Bollinger | ilustración / real |
| 10 Osciladores | momento, tasa de cambio, **RSI (70/30)**, **estocástico**, Williams %R, **MACD (línea, señal, histograma)** y divergencias | panel inferior con la banda 70/30, o con las dos líneas | ✅ MACD · ⬜ RSI, estocástico, divergencia | ilustración / real |
| 10 Sentimiento | opinión contraria, encuestas de inversores | termómetro de sentimiento | ⬜ | real (otra fuente) |
| 11 Puntos y figuras | gráfico de puntos y figuras (X y O) | columnas X/O | ⬜ (poco representativo para vídeo vertical) | real |
| 12 Velas japonesas | velas básicas (cuerpo y sombras), **martillo, hombre colgado, estrella fugaz, doji**, envolvente, estrella de la mañana/tarde, harami, tres soldados/cuervos | una vela clave rodeada, con tendencia previa y confirmación | ✅ 4 patrones · ⬜ envolvente, estrellas, harami, soldados | ilustración |
| 13 Ondas de Elliott | impulso 5 ondas, correcciones A-B-C, retrocesos de Fibonacci | zigzag etiquetado 1-2-3-4-5 y A-B-C | ⬜ (alto riesgo de «vender humo»; baja prioridad) | ilustración |
| 14 Ciclos | ciclos estacionales, barómetro de enero | línea con ciclos repetidos | ⬜ | real |
| 15-16 Sistemas y gestión del dinero | stop-loss, relación riesgo/beneficio, tamaño de posición, tipos de órdenes | gráfico con entrada, stop y objetivo | ⬜ (**de alto valor didáctico**) | ilustración |
| 17 Entre mercados | correlación bonos/acciones/dólar/materias primas, fuerza relativa entre sectores | dos series normalizadas a 100 | 🟡 (comparación base 100 ✅) | real |
| 18 Indicadores bursátiles | amplitud (avance/descenso), McClellan, nuevos máximos/mínimos | histograma de amplitud | ⬜ | real (otra fuente) |
| 19 Lista de comprobación | cómo combinar técnico y fundamental | tarjeta de checklist | ⬜ | ilustración |

Resumen: hoy hay **12 conceptos** (colgado, martillo, estrella fugaz, doji, soporte, resistencia, tendencia alcista/bajista, media móvil, rotura, gap, volatilidad) **+ MACD**. El manual da para unos **45-50 conceptos** dibujables; los siguientes 12 con más retorno están en el §4.

## 2. Qué decisiones de diseño se desprenden del manual

1. **Orden pedagógico.** El propio libro avanza: gráficos → tendencia → soporte/resistencia → figuras → volumen → medias → osciladores → velas → gestión. Un vídeo que explica 2-3 conceptos debe respetar que un concepto se apoya en el anterior (no explicar «rotura» antes que «resistencia»). Propuesta: cada concepto lleva `nivel` (1-5) y `requiere: [ids]`; el director ordena por nivel y, si falta un prerrequisito, lo añade como escena breve o lo cita en la voz.
2. **Una señal nunca va sola.** Todo el libro insiste en confirmar (volumen, otra herramienta, tendencia mayor). Cada escena de patrón debe terminar con un «a confirmar con…» en la narración, y el veredicto del vídeo no debe prometer rentabilidad. Ya hay aviso «No es asesoramiento financiero»; propongo añadir **«Ilustración, no datos reales»** (hecho) y una línea de **riesgo** en las escenas de gestión.
3. **Ilustración vs dato real.** Un concepto se explica mejor con un caso de manual (limpio, sintético), pero un **ejemplo real** (el mismo patrón en un valor concreto) da credibilidad. Cada concepto debe declarar si admite ambos; la escena real exige OHLC y se rotula con fuente y fecha, la sintética se rotula «ILUSTRACIÓN».
4. **Poco texto, una idea por escena** (vertical, ≤ 9,5 s): título del concepto (literal del texto), el gráfico animado en 3 tiempos (contexto → señal → confirmación) y una frase de la narración. Es lo que ya hace el director de bolsa.

## 3. Cómo se elegirían los conceptos (propuesta)

Tres modos, de menos a más control, siempre con el tope de 2-3 conceptos por vídeo:

1. **Automático desde el guion** (hoy): se detectan por palabras literales del texto.
2. **Elegidos por la persona al crear el vídeo**: un selector «Conceptos a explicar» (casillas agrupadas por capítulo: Tendencia · Niveles · Velas · Medias · Osciladores · Gestión) en el formulario de «Nuevo vídeo de bolsa». Si se eligen, el guion los incluye (el modelo recibe la lista y la definición breve de cada uno) y el director **garantiza** una escena por cada uno, en orden pedagógico.
3. **Plan de serie**: «Curso de bolsa» (p. ej. 10 vídeos de 60 s, uno por nivel), con el siguiente concepto sugerido según los ya publicados.

Cambios técnicos necesarios:
- **Registro de conceptos** (un archivo `concepts.ts`): `{ id, nombres/regex, nivel, requiere, familia, builder(escena), modos: ilustración|real, definición breve, advertencia }`. Hoy están mezclados en `dossier-plan.ts`; hay que sacarlos para que el panel, el guionista y el director lean la misma lista.
- **Entrada `concepts: string[]`** en la creación del vídeo (API + panel + worker) y `directDossier` que la respete antes de la detección automática.
- **Guionista**: el prompt recibe «explica X, Y» con su definición; el verificador exige que cada concepto elegido se nombre literalmente (así el rótulo es literal, como pide la regla del proyecto).
- **Datos reales**: OHLC y volumen. Yahoo (ya usado) y Binance (cripto) los dan; hoy solo guardamos cierres. Con OHLC: velas reales, RSI/MACD/Bollinger/medias calculados sobre la serie real, y «ejemplo real» del patrón.

## 4. Siguientes pasos por retorno (esfuerzo ≈ días de trabajo, 1 = pequeño)

| # | Entrega | Por qué | Esfuerzo |
|---|---|---|---|
| 1 | Registro de conceptos + selector en el panel + `concepts` en la API/worker | habilita elegir; base de todo lo demás | 3 |
| 2 | RSI (70/30), estocástico y **divergencia** (panel inferior reutilizando el del MACD) | los osciladores son lo más pedido tras las velas | 1 |
| 3 | Cruce de medias (corto/largo) y EMA | explica «cruce dorado/de la muerte» | 1 |
| 4 | Bollinger (bandas que se abren y cierran) | explica volatilidad con un gráfico muy reconocible | 1 |
| 5 | Cabeza y hombros (+ inverso), doble techo/suelo | los patrones de cambio más famosos | 2 |
| 6 | Triángulos, banderas, cuñas, rectángulo | continuación + «movimiento medido» (objetivo) | 2 |
| 7 | Soporte/resistencia: inversión de papel y retrocesos 38/50/62 % | completa el capítulo central | 1 |
| 8 | Stop-loss y relación riesgo/beneficio (entrada, stop, objetivo) | educación con más valor y menos riesgo de «señales» | 1 |
| 9 | Velas: envolvente, estrella de la mañana/tarde, harami, tres soldados | ampliar el catálogo de velas | 1 |
| 10 | OHLC real (Yahoo/Binance) + escena «ejemplo real» del concepto | credibilidad; permite MACD/RSI reales | 3 |
| 11 | Dow/tendencias (primaria-secundaria-menor) y confirmación por volumen | cierra la parte de fundamentos | 1 |
| 12 | Plan de serie («curso») con orden por nivel | fideliza; usa el registro | 2 |

No recomiendo, por ahora: **Elliott** (muy subjetivo, riesgo de dar señales dudosas), **puntos y figuras** (poco legible en vertical) y **ciclos/estacionalidad** sin datos propios.

## 5. Riesgos y reglas a mantener

- **Nada de recomendaciones de compra/venta** en las escenas: son explicaciones. Aviso «No es asesoramiento financiero» siempre.
- **Derechos de autor:** el manual es un libro con copyright. Se usa para decidir el catálogo y verificar que cada concepto está bien definido; el texto y los dibujos son nuestros y no se copia nada (ni figuras, ni frases, ni ejemplos numéricos).
- **Exactitud:** cada escena sintética debe cumplir la definición (tests de forma: sombra ≥ 2× el cuerpo, hueco real entre velas, histograma = línea − señal…). Antes de añadir un concepto se escribe su test de forma.
- **Lo que no se sabe:** si estas escenas retienen más que el vídeo actual; hay que medirlo con las analíticas de las redes tras publicar unos cuantos.

## 6. Preguntas abiertas (a decidir)

1. ¿El selector de conceptos va en «Nuevo vídeo de bolsa» o también en el editor de un vídeo ya creado?
2. ¿Prefieres que la escena de un concepto siempre sea ilustración, o que cuando haya datos reales muestre el mismo concepto en un valor real (más creíble, pero se ve «feo» a veces)?
3. ¿Hasta cuántos conceptos por vídeo de 60-90 s? (propuesta: 2-3).
4. ¿Empezamos por el registro + selector (#1) o por ampliar gráficos (#2-#6)?
