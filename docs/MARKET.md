# Gráficos de bolsa con datos reales y portadas (miniaturas)

## Gráficos animados de bolsa/cripto

El vídeo incluye una escena de **gráfico animado** (línea que se dibuja, precio que cuenta del primer al último valor, variación del periodo,
máximo/mínimo y la **fuente** con la fecha de cierre) cuando la noticia trata de un instrumento del **catálogo cerrado**
([`packages/market/src/catalog.ts`](../packages/market/src/catalog.ts)).

**Cómo se infiere (sin IA, sin inventar):**

1. Se busca en el título y el guion el instrumento por alias literal (palabra completa, sin tildes). Gana el más mencionado (el título pesa ×3);
   hace falta una mención en el título o dos en el texto. «meta» (objetivo) no se confunde con Meta Platforms.
2. El periodo sale del texto: *semana* → 10 días, *trimestre* → 65, *año* → 250; por defecto, 30 días.
3. Se descarga la serie real y se valida (≥ 8 puntos, valores positivos, fechas crecientes). Si algo falla, **el vídeo sale igual sin gráfico**.

**Los números del gráfico no los escribe ningún modelo**: vienen del proveedor y se rotulan con su nombre y la fecha. Es la única excepción
a «todo texto del vídeo figura en la fuente»: la fuente aquí es la serie de mercado, citada en pantalla. Los instrumentos que son un ETF
(S&P 500 → SPY, oro → GLD, petróleo → USO) se rotulan como tal para no presentar el ETF como el índice.

| Instrumentos | Proveedor | Clave |
|---|---|---|
| Cripto (BTC, ETH, SOL, XRP, BNB, DOGE, ADA) | Binance (datos públicos) | ninguna |
| Acciones (NVDA, AAPL, MSFT, AMZN, GOOGL, META, TSLA, NFLX, AMD, INTC, PLTR, COIN, ORCL), ETF (SPY, QQQ, GLD, USO) y EUR/USD | Twelve Data | `TWELVEDATA_API_KEY` (gratuita en twelvedata.com) |

**Bolsa española (Yahoo Finance, sin clave):** IBEX 35 (`^IBEX`) e Iberdrola, Endesa, BBVA, CaixaBank, Santander, Inditex, Telefónica, Indra, Sacyr, Ferrovial, Solaria, Enagás, Repsol, ACS y Sabadell (`.MC`), en euros. Es un endpoint público **no oficial** de Yahoo: puede limitar o bloquear peticiones automáticas (el vídeo sale entonces sin gráfico y queda un aviso). No se ha probado contra Yahoo real desde el sandbox.

Ajustes: `MARKET_DATA=true|false` (por defecto, sí) y `TWELVEDATA_API_KEY`. Las series se guardan en caché una hora y media en `DATA_ROOT/market`.
Solo con el motor de render nativo. Los datos son informativos, pueden tener retraso y **no son asesoramiento financiero**: revisa el vídeo antes de publicar.

Stooq se descartó: bloquea las peticiones automáticas con una comprobación de JavaScript.

## Portadas (miniaturas) con el título

En `/admin → Vídeos → (un vídeo)`, tarjeta **Portada (miniatura)**: escribe el título que quieres sobre la imagen (por defecto, el del vídeo),
elige formato (horizontal 16:9 para YouTube o vertical 9:16) y fondo (una foto del vídeo o solo color) y pulsa **Generar portadas**.
Salen hasta cuatro estilos — *Impacto*, *Dividida*, *Neón* y *Bolsa* (solo si hay datos de mercado: línea real, precio y variación) —;
pulsa el que quieras para **elegirlo**. Se compone con el mismo motor nativo que el vídeo (sin HTML) y se guarda como JPEG de menos de 2 MB.

La elegida se sube como miniatura a **YouTube** justo después de publicar. Es opcional y **nunca hace fallar una publicación ya hecha**; si YouTube la
rechaza (las miniaturas personalizadas exigen un canal verificado) queda un aviso en el registro. Las demás redes no permiten subir una imagen
por API en nuestro adaptador y usan un fotograma del vídeo.

## Marcador de deportes (TheSportsDB)

En noticias de **deportes** con **dos clubes** del catálogo ([`packages/sports/src/catalog.ts`](../packages/sports/src/catalog.ts), ≈ 50 clubes de España,
Inglaterra, Italia, Alemania, Francia y Portugal) el vídeo incluye una escena de **marcador**: escudos, nombres (el ganador resaltado), goles que cuentan de 0 al
resultado, «FINAL · fecha», la liga y la fuente.

- **Inferencia:** los dos clubes más mencionados (título ×3), por alias literal. Se busca cada equipo en TheSportsDB, se toma su último partido y se exige
  que el rival sea el otro club, que esté terminado, con marcador entero y de los últimos 10 días.
- **Contraste:** si el texto trae un marcador («2-1») y **contradice** al de la API, **no se muestra ninguno** y queda un aviso en el registro del worker.
- **Escudos:** se descargan con las protecciones SSRF; si fallan, se dibujan las iniciales.
- **Ajustes:** `SPORTS_DATA=true|false` y `SPORTSDB_API_KEY` (por defecto la clave de pruebas `123`, suficiente para el último partido; con tu clave premium hay más cobertura).
- **Límites:** solo fútbol, solo el último partido de cada club y solo con el motor nativo. La clave gratuita `3` ya no funciona. Los escudos y datos son de TheSportsDB:
  respeta sus términos y cita la fuente (ya sale en pantalla).

### Clasificación de la liga

Si la noticia deportiva habla de la tabla (clasificación, liderato, puntos, jornada, descenso, Champions…) y no hay marcador que mostrar, el vídeo lleva la **clasificación real** de La Liga, Premier League, Serie A, Bundesliga o Ligue 1: puesto, **escudo**, club, partidos jugados, diferencia de goles y puntos, con la temporada y la fecha de actualización. La liga sale de su nombre en el texto o, si no se dice, de los clubes mencionados (se buscan en las 5 ligas). Los clubes de la noticia van resaltados.

- **Contraste:** si una frase da por líder a un club que no va primero, no se muestra la tabla y se pide revisar el vídeo.
- **Límite de la clave gratuita (`123`):** la API devuelve solo las **5 primeras filas**; un club fuera de ellas no sale en la tabla. Con tu clave premium (`SPORTSDB_API_KEY`) la tabla es completa (se muestran 6 filas).
- Al empezar la temporada, si la nueva está vacía se usa la anterior. Caché de 3 horas. Se activa con el mismo `SPORTS_DATA`.

## Barras de indicadores: paro, inflación y PIB (Eurostat / Banco Mundial)

En noticias de **economía** o **sociedad** que traten de **paro**, **inflación** o **PIB** de un país del catálogo
([`packages/indicators/src/catalog.ts`](../packages/indicators/src/catalog.ts): UE, EE. UU., Reino Unido, China, Japón, México, Argentina, Brasil…) el vídeo incluye una escena de
**barras**: la cifra del país (que cuenta hasta su valor) y barras proporcionales con la **media UE** (o el **mundo**) y dos países de referencia, con periodo y fuente.

- **UE → Eurostat** (sin clave, datos mensuales o trimestrales): paro (`une_rt_m`), inflación armonizada (`prc_hicp_minr`) y PIB interanual (`namq_10_gdp`).
  Se usa el último periodo con dato para el país y la media UE; las referencias entran si tienen dato de ese periodo.
  `prc_hicp_manr` está **descontinuado** (sustituido por `prc_hicp_minr`).
- **Resto → Banco Mundial** (sin clave, **anual** y con retraso de un año o más): se rotula la fuente y el periodo.
- **Contraste:** si el texto dice «paro del 9 %» junto a la palabra clave y el dato real es 10,3 %, **no se muestra el indicador** y queda un aviso en el registro del worker.
- Ajuste: `INDICATORS_DATA=true|false`. Prioridad entre escenas de datos: bolsa/cripto → marcador → indicador (solo una por vídeo).
- Límites: un país y un indicador por vídeo; no se interpreta «paro juvenil», regiones ni comparaciones entre dos países.

## Mapa de terremotos (USGS)

En noticias de **mundo** o **ciencia** sobre un terremoto («terremoto», «sismo», «temblor»…) con un **lugar conocido** (≈ 50 países y regiones sísmicas) o una **magnitud**, el vídeo
incluye una escena con **mapa**: contorno del mundo centrado en el epicentro, ondas que se expanden, la magnitud contando, el lugar («a 262 km al OSO de Adak, Alaska»),
profundidad, hora UTC y los sismos ≥ 2,5 de los últimos 7 días en un radio de 1.200 km.

- **Datos:** USGS (sin clave). Contorno: Natural Earth 1:110m (dominio público; ver [THIRD_PARTY_NOTICES](../THIRD_PARTY_NOTICES.md)).
- **Elección del sismo:** magnitud del texto ±0,3 y lugar compatible (de los últimos 5 días). **Sin magnitud en el texto solo valen sismos de las últimas 48 h**, para no mostrar uno antiguo.
- **Contraste:** si el texto dice «magnitud 6,5» y el sismo real compatible más cercano no está a ±0,3, **no se muestra el mapa** (aviso en el registro del worker).
- Ajuste: `QUAKES_DATA=true|false`. Prioridad entre escenas de datos: bolsa → marcador → indicador → terremoto (solo una por vídeo).
- Límites: un sismo por vídeo; la zona del Pacífico cerca de la línea de fecha se recorta en el borde del mapa; la magnitud de USGS puede diferir de la de los servicios nacionales (IGN, JMA…).

## Tutoriales de conceptos de bolsa (tema libre)

**Dónde:** panel → *Nueva publicación* → *Tema* → botón **«Tutorial de bolsa»**: casillas agrupadas por familia (Tendencia, Niveles y huecos, Figuras, Velas, Medias y bandas, Osciladores, Gestión del riesgo, Volatilidad). Se eligen **2-3 conceptos (hasta 4)**; lo escrito en el cuadro del tema es el título del vídeo. Es *tema libre*: **no hay búsqueda ni contraste de fuentes** (menos ruido); el worker tampoco busca datos de mercado, cifras ni ubicaciones.

**Cómo funciona:** `POST /v1/admin/topic/tutorial` crea el artículo con las definiciones de los conceptos (de menos a más nivel), las reglas del guionista (sin cifras de mercado ni recomendaciones, nombrar cada concepto con su nombre exacto, explicar cuándo falla, cerrar con una pregunta) y una línea `CONCEPTOS_IDS`. El worker la lee y el render dibuja **una escena ilustrada por concepto** en el momento en que la voz lo nombra (ancla = el rótulo literal). Las escenas salen en el orden en que se nombran; los elegidos que el guion no nombre van al final, por nivel.

**Los 39 conceptos** (`packages/renderer/src/concepts.ts`):
- *Tendencia:* alcista, bajista, lateral, canal.
- *Niveles y huecos:* soporte, resistencia, rotura, cambio de papel, retroceso (zona 38-62 %), gap.
- *Figuras:* cabeza y hombros (y su inverso), doble techo/suelo, triángulos (ascendente, descendente, simétrico), bandera.
- *Velas:* hombre colgado, martillo, estrella fugaz, doji, envolvente alcista/bajista, estrella de la mañana/tarde, harami, tres soldados.
- *Medias y bandas:* media móvil, exponencial, cruce de medias, Bollinger.
- *Osciladores:* MACD (línea, señal e histograma), RSI (70/30), estocástico (80/20).
- *Gestión:* stop loss, riesgo y beneficio (zonas de pérdida y objetivo), volumen.
- *Volatilidad.*

**Cómo se dibujan:** velas **ilustrativas** deterministas que cumplen la definición (hay un test de forma por familia: sombra ≥ 2× cuerpo, hueco real entre velas, hombros por debajo de la cabeza, cuerpo envuelto, stop que nunca se toca…). Los indicadores (EMA, MACD, RSI de Wilder, estocástico, Bollinger) se **calculan de verdad** sobre esas velas. Toda escena lleva la etiqueta **ILUSTRACIÓN**: no son datos de mercado. En un vídeo de noticias (no tutorial) de categoría *economía*, los conceptos que nombre el guion (hasta 3) también reciben su escena; en otras categorías no, para no confundir «soporte» o «resistencia» de otros temas.

**Guionista de clase (arnés).** Un tutorial no usa el prompt de noticias (55-90 palabras, «solo hechos del artículo») ni una sola llamada larga: un modelo local pequeño devolvía ≈ 85 palabras sin estructura. Se **escribe por bloques** (`packages/ai/src/tutorial-write.ts`), cada uno corto, con su prompt de **profesor** y su comprobación y reintento (hasta 2 por bloque, con los avisos como corrección):
1. **Gancho** (2 frases): pregunta o situación cotidiana que lleva a los conceptos y promesa de lo que se aprenderá.
2. **Un bloque por concepto** (5-7 frases, 65-95 palabras): nombre exacto → analogía cotidiana → cómo se ve en el gráfico → cómo se lee → cuándo falla → regla práctica; el segundo y siguientes enlazan con el anterior.
3. **Cierre**: puente entre conceptos, resumen, aviso de contenido educativo y pregunta a la audiencia.

**Ficha didáctica por concepto («spec»)** (`packages/renderer/src/concept-specs.ts`): para cada uno de los 39 conceptos hay una ficha propia (analogía, cómo se ve, cómo se lee, cuándo falla, regla práctica), sin cifras de mercado. Va en el texto base del tutorial y el guionista la usa como apoyo de cada bloque (la redacta con sus palabras y la alarga, sin contradecirla): así el guion no depende de que el modelo «sepa» el tema ni se queda vago.

Estilo de clase (frases de 8-16 palabras, nunca > 25, sin jerga sin explicar, sin «compra/vende», sin cifras de mercado inventadas). Total: ≈ 75 + 65 palabras por concepto (2 conceptos ≈ 205-265 palabras ≈ 80-100 s de voz). Al final un **arnés determinista** comprueba el guion entero (nombres exactos, longitud, pregunta final, sin recomendaciones, frases ≤ 28 palabras) y lo que quede suelto se anota como aviso en la revisión. Llamadas al modelo: n + 2 (cada una breve). No se aplica el contexto del canal (duración/tono de noticias) a los tutoriales.

**Modo clase (director, camarógrafo y transiciones).** Los conceptos salen en el orden en que la **voz** los nombra (no el del título); cada gráfico dura hasta el siguiente. Entre conceptos hay un **fundido encadenado lento** (≈ 0,9 s) y ninguna transición especial (mosaico, destello…). Dentro de un concepto largo el director reparte tres tiempos que siguen la clase: las **velas** (qué es), las **líneas o el indicador** (cómo se construye, hacia el 28 % de la escena) y el **anillo sobre la señal** (cómo se lee, hacia la mitad). El camarógrafo se acerca despacio al gráfico.

**Un tutorial no lleva fotos de fondo** (ni sticker): solo el fondo de la paleta, las escenas de concepto y el cierre. El gráfico de cada concepto **se queda en pantalla mientras se explica** (sin iconos de relleno entre medias) y el camarógrafo se acerca despacio. Cada gráfico va sobre un **panel con el color oscuro de la paleta** (no negro puro) con rejilla visible, para que resalte y se lea bien; las líneas del indicador entran antes de terminar el barrido, así que se ven incluso en escenas cortas.

**Rendimiento:** cada escena son ≈ 8 nodos (un SVG con velas y panel que se revela con un barrido, un SVG de líneas, anillos y textos); no se anima vela a vela. Medido: un vídeo de 44 s con 2 conceptos tardó lo mismo que sin ellos (22,3 s frente a 22,8 s, dentro del ruido).

**Límites:** son ilustraciones (no hay aún «ejemplo real» con OHLC); no se avisa si falta un prerrequisito (p. ej. explicar MACD sin EMA); Elliott, puntos y figuras y ciclos no están.

## Velas japonesas en el formato de bolsa (dossier)

Si el guion de un vídeo del formato de bolsa nombra un concepto, el director añade su escena (hasta 2) con marco oscuro estilo trading; la vista ampliada de las series reales conserva ≥ 30 puntos para mantener el aspecto de gráfica real.

## Director de bolsa

Ninguna escena se queda quieta más de 9,5 s: una serie larga muestra su vista ampliada a las últimas sesiones y el resto se rellena con tarjetas «EN CORTO» con la narración literal; el veredicto es lo último.

## Mapa de localización (ciudades, regiones y países)

Cuando el titular nombra un lugar (o el texto lo nombra dos veces) y **no hay otra escena de datos reales**, el vídeo incluye una escena **«UBICACIÓN»**: el contorno del mundo
(Natural Earth 1:110m, dominio público) encuadrado en el lugar, una chincheta que cae con ondas, el nombre **tal como aparece en el texto** y la atribución «Mapa: Natural Earth».

- **Sin red:** ≈ 120 lugares con coordenadas propias (ciudades de España, comunidades, capitales y países). No se descarga nada ni se usan teselas de OpenStreetMap (su política de uso no permite el uso masivo).
- **Reglas:** el nombre debe empezar por mayúscula (así «lima» o «palma» no valen) y el rótulo es el literal del texto. Prioridad más baja: bolsa → marcador → indicador → terremoto → tiempo → ficha → mapa.
- Ajuste: `MAP_DATA=true|false`. Límites: el contorno 1:110m es tosco a escala de ciudad (se ve la costa y los países, no calles); un lugar por vídeo; los lugares fuera del catálogo no tienen mapa; las coordenadas son aproximadas.

## Avisos de contraste en el panel y portadas con datos

- **Revisión:** cuando el texto contradice a un dato real (marcador, indicador o magnitud), la escena **no se muestra** y se añade un **motivo de revisión** al vídeo: pide
  aprobación humana aunque el modo editorial no la exigiera, y aparece en «Revisión» (⚠) y en el editor de vídeos («Avisos y datos»). Además se deja una **nota** (ℹ) con el origen
  de los datos mostrados (por ejemplo «Marcador de TheSportsDB: Barcelona 2-1 Atlético»).
- **Portadas:** además de *Impacto*, *Dividida*, *Neón* y *Bolsa*, hay portadas **Marcador** (escudos, resultado enorme, ganador resaltado) y **Terremoto** (mapa a toda la portada con el
  epicentro y la magnitud), que salen solo si hay datos reales de ese tipo para el vídeo.
- **Mapa y línea de fecha:** la ventana del mapa ya no se recorta en ±180°: el contorno se repite desplazado 360° y el epicentro queda centrado.

## Portada como previsualización del vídeo

La portada elegida se usa como **«poster»** del reproductor en «Revisión» y en el editor de vídeos: se ve **entera** (ajustada, sin recortar, así que el texto nunca se corta)
con un botón de reproducir encima a modo de previsualización; al darle al play desaparece. En la tarjeta «Portada (miniatura)» hay además una **previsualización** con
el botón y la duración, tal como se vería en una lista. Para un reproductor vertical conviene elegir una portada **vertical (9:16)**; una horizontal se muestra con bandas.

El título de la portada se ajusta para que **ninguna palabra se corte**: la letra baja hasta que la palabra más larga cabe entera (mínimo de 24 px) y las líneas no pasan del máximo de cada estilo.

## La moneda y el escudo siempre a la vista

- **Economía:** el gráfico y la portada de bolsa llevan una **placa con la marca del activo** junto al ticker: el icono de la moneda (₿ bitcoin, € euro, $ dólar, monedas para el oro, barril para el petróleo)
  o, para otras criptomonedas, su ticker (ETH, SOL, ADA…). No son logotipos de empresas (marcas registradas): las acciones usan el símbolo del dólar.
- **Deportes:** el escudo del club es lo más importante de la escena. Se toma del partido o de la búsqueda de equipos, se descarga con las protecciones SSRF y **se guarda en disco**
  (`DATA_ROOT/badges`): una vez descargado sale siempre, aunque luego falle la red. Si un escudo no se puede descargar, el club se dibuja con **su color** y sus iniciales,
  y la revisión recibe una nota («Sin escudo de X: no se pudo descargar»).

## Tarjeta local: tiempo y calidad del aire (Open-Meteo)

En noticias de la categoría **local** que hablen del **tiempo** (calor, frío, lluvia, tormenta, viento, nieve, DANA…) o de la **calidad del aire** (contaminación, partículas…) y que tengan una
**ciudad** (el lugar que la IA extrae del texto), el vídeo incluye una tarjeta con datos reales de **Open-Meteo** (sin clave, uso no comercial):

- **Tiempo:** icono y descripción del tiempo actual, temperatura que cuenta, viento y tres tarjetas de día (hoy y los dos siguientes) con máxima, mínima e icono; lluvia prevista.
- **Aire:** índice europeo (EAQI) que cuenta, tramo con su color (buena → extremadamente mala), escala de seis tramos con marcador y PM2,5 / PM10.
- **Contraste:** si el texto dice «40 grados» y ninguna temperatura real (actual o máximas y mínimas de los próximos días) está a ±2,5 °, no se muestra la tarjeta y se pide revisión.
- Ajuste: `LOCAL_DATA=true|false`. Límites: un solo lugar por vídeo; la ciudad se busca por nombre (el primer resultado de la geocodificación: «Valencia» → España); los datos son de modelos meteorológicos, no oficiales (AEMET).

## Gráfico de tecnología: descargas de npm

En noticias de **tecnología** sobre un paquete del catálogo (React, Vue, Angular, Svelte, Next.js, Nuxt, Express, TypeScript, Vite, Webpack, Tailwind, ESLint, Prettier, Jest, Vitest, Axios,
Lodash, Electron, Playwright, Prisma, Zod, Astro) el vídeo usa la **escena de gráfico** con las **descargas diarias** del último mes (media de 7 días, para quitar el efecto del fin de semana),
la cifra en millones o miles, la variación y la **última versión** del registro de npm. Datos de la API pública de npm, sin clave. Ajuste: `TECH_DATA=true|false`.

**Portada de Hacker News:** si la noticia no es de un paquete de npm, pero habla de una historia que está **ahora** en la portada de Hacker News (API de Algolia, sin clave), el vídeo muestra las 5 primeras historias por puntos con **puntos y comentarios** y la de la noticia **resaltada** (si no está entre las 5, va en último lugar con su puesto real). Se reconoce con al menos **dos palabras o versiones** en común entre el titular y el título inglés; si no se encuentra, no hay escena. Caché de 30 minutos. Se activa con el mismo `TECH_DATA`.

## Ficha de persona (política, Wikidata)

En noticias de **política** el vídeo puede llevar una **ficha** con el nombre, el **cargo actual** (o el último, con «desde AÑO») y el **partido**, leídos de **Wikidata** (sin clave) y con su identificador visible («Datos: Wikidata (Q…)»).
Cómo se decide, sin que ningún modelo escriba nada:

1. Se sacan hasta 3 nombres propios del titular y del guion (2–4 palabras con mayúscula).
2. Solo vale una **persona** (P31=Q5) con **cargos públicos** (P39) cuyo nombre coincida exactamente; entre varias, la de más páginas en Wikipedia.
3. **Contraste:** si el texto llama «ministro/alcalde/presidente/diputado/senador/consejero» a la persona y Wikidata no recoge ese cargo, **no se muestra la ficha** y la revisión del vídeo queda obligada con el motivo.
4. **Sin foto:** el proyecto nunca retrata a personas reales; la ficha lleva un icono.

Si la API falla, el vídeo sale igual sin ficha. Caché de un día. Ajuste: `POLITICS_DATA=true|false`.

## Ficha de artista (cultura, MusicBrainz)

En noticias de **cultura** el vídeo puede llevar la misma ficha que política, pero para un **artista**: nombre, tipo (artista/grupo), país, «desde AÑO», **último álbum de estudio** (sin directos ni recopilatorios) con su año y el género principal, de **MusicBrainz** (sin clave, 1 petición por segundo).
El nombre sale del titular o del guion y solo se acepta si MusicBrainz tiene **una única** coincidencia exacta (≥ 95 puntos): con homónimos no se adivina y el vídeo sale sin ficha. Sin portadas de disco (licencias). Ajuste: `CULTURE_DATA=true|false`.

## Dato contrastado (otras, Wikipedia)

En noticias de categoría **otras** que nombran una entidad conocida (una organización, un lugar, un concepto: «Banco Central Europeo», una sigla como «BCE») el vídeo puede llevar una tarjeta «**dato contrastado**»: el nombre de la página y **una o dos frases literales** del resumen de Wikipedia (REST, sin clave), con la **fuente, la licencia (CC BY-SA 4.0) y el enlace** a la vista.

- Solo se usan nombres de **varias palabras** o **siglas de 3–6 letras** (las palabras sueltas darían páginas de conceptos que nada tienen que ver); las más largas, primero; máximo 3 intentos.
- Se descartan las **páginas de desambiguación**, las frases que no caben (más de 230 caracteres en la primera) y **las personas** (el proyecto nunca retrata ni «fichas» a personas fuera de política): se reconocen por «nacido/a», fechas de nacimiento y la descripción («futbolista», «actor»…).
- **No hay contraste automático** (lo que dice Wikipedia no contradice a nadie): la nota de revisión recuerda **comprobar que es de lo que habla la noticia**, porque un homónimo puede colarse.
- Caché de 7 días. Ajuste: `FACTS_DATA=true|false`.

## Código de la documentación oficial (llms.txt)

Muchos proyectos publican un `llms.txt` (índice de páginas en Markdown pensado para modelos). En noticias de **tecnología**, si el guion nombra **Vue, React, Vite, Node.js o Bun** (`packages/docs`), el vídeo puede llevar una **ventana de editor con un bloque de código REAL** de su documentación, que se escribe solo (máquina de escritura), con el **nombre y la dirección de la página a la vista**.

- Se elige la página por las palabras del guion (con un pequeño glosario español→inglés) y el bloque que comparte más palabras con él; si nada encaja, una página de arranque (instalación, primeros pasos). Solo bloques que **caben enteros** (≤ 12 líneas, ≤ 40 columnas, ≥ 3 líneas): no se recorta ni se reescribe el código.
- La documentación **no es de confianza**: solo se leen vallas de código (texto), solo se piden direcciones https del mismo dominio, se descartan bloques con caracteres de control o invisibles y con marcas propias de la web. El código nunca se ejecuta y ningún modelo lo escribe.
- **Licencias: sin verificar** (no se pudieron consultar desde el entorno); por eso va siempre atribuido y en bloques cortos. Si no quieres usarlo: `CODE_DOCS=false`.
- Caché de 7 días. Ajuste: `CODE_DOCS=true|false`.

## Marca de propiedad (logotipo en pequeño)

El logotipo del proyecto aparece en pequeño **abajo a la derecha** en los **vídeos** y en las **portadas** (los títulos dejan ese sitio libre). Se desactiva con `WATERMARK=false`
y se cambia por un **PNG propio con transparencia** con `WATERMARK_PATH=/ruta/mi-logo.png` (si el archivo no existe o no es un PNG válido, se usa el logotipo del proyecto).

## Formato de bolsa «porquecae» (tema → dossier verificado → vídeo)

Para canales que contrastan **la subida o bajada de un valor con las noticias asociadas** (referencia: los Shorts «Trump y los imanes» y «Bolsa 2026»). Se crea desde **Nueva publicación → Tema → «Bolsa: analizar tema»**; la persona revisa la propuesta antes de crear nada.

1. **Búsqueda y lectura:** se buscan noticias del tema y se lee su texto (con las protecciones SSRF de siempre; si una web no se puede leer se usa el resumen del feed).
2. **Hechos con fecha (sin IA):** `@cms/dossier` detecta los instrumentos del catálogo cerrado y las frases que los nombran con una fecha (explícita o la de publicación) y, si la dan, una cifra con signo. El extracto es **literal** de la noticia.
3. **Verificación con series reales:** cada hecho se contrasta con la serie de precios (Twelve Data / Binance). La sesión se elige entre la fecha y los días vecinos según lo que dice la noticia; si la cifra de la noticia y la de la serie difieren (±3 puntos o el 25 %), el hecho se marca **sin verificar** (aviso y revisión humana del vídeo) y se rotula la cifra de la serie. Sin cifra en la noticia solo cuentan los movimientos de ≥ 4 % en un día.
4. **Todo lo numérico lo calcula el código:** gancho (mayor movimiento verificado en un día), precio actual, cambio desde el cierre previo al primer hecho, distancia al máximo, balance y veredicto. El modelo solo escribe el guion a partir de esos datos (el texto base lleva las cifras y la fuente) y la comprobación de cifras del guion sigue activa.
5. **Datos del día del render:** al renderizar se vuelven a descargar las series y se recalculan precios, cambios, balance y veredicto; los hechos (fechas, extractos, fuentes) se conservan.
6. **Escenas** (motor nativo, vertical, paleta marino + dorado): gancho con cifra gigante, ranking opcional (barras de rentabilidad del año, «los que más suben», «los que más caen»), un gráfico de línea por valor con marcas de los hechos y el cambio desde el primero, «El balance», «El veredicto» con botón «COMENTA» y el aviso «No es asesoramiento financiero». Pie con la fuente de los datos y «Voz sintética generada por IA»; barra de progreso dorada.

Ajustes: `CHANNEL_BRAND` (nombre del canal en el aviso final), `PROGRESS_BAR`, contexto de la cuenta (duración objetivo e instrucción del guion), `TWELVEDATA_API_KEY` para acciones. **Límites:** hasta 3 valores por vídeo; las etiquetas de los hechos son «fecha + cifra» (no el nombre del protagonista); los «datos oficiales» (BCE, Fed, INE) **no están implementados**; el ranking de muchos valores usa el catálogo actual (no Brent, plata ni IBEX) y la cuota de la clave gratuita; sin motor nativo el vídeo sale en el formato de siempre.


## Valores fuera del catálogo y comparativa (dossier)

- Al analizar un tema, además del catálogo cerrado se buscan **empresas citadas en las noticias** (nombres propios repetidos en frases con contexto bursátil) con la búsqueda de Yahoo Finance (`/v1/finance/search`, sin clave). La coincidencia es **estricta**: solo se acepta una *acción* cuyo nombre empieza, como palabra completa, por el nombre citado (se prefiere la Bolsa de Madrid). Ante la duda no hay gráfico.
- La moneda sale de la propia serie (Yahoo la declara); monedas en peniques (p. ej. GBp) se rechazan para no mostrar cifras ×100.
- El valor encontrado guarda `symbol` y `provider` en el dossier para recalcular su serie el día del render.
- Los gráficos salen **en el orden en que se nombran** los valores (hasta 4) y, con 2 o más, hay una escena **comparativa base 100**.
- **Movimiento continuo**: zoom lento en cada escena, latido de la cifra del gancho, de los marcadores y del punto vivo del último precio.
- `npm run market:check [-- ID…]` descarga la serie de cada instrumento del catálogo y dice cuáles fallan (carga `.env`; respeta el límite de Twelve Data).
- Límite conocido: esto solo actúa en el formato dossier («Bolsa: analizar tema»); los vídeos normales siguen graficando solo el catálogo.

## Contraste de la noticia con datos reales («no es verdad por salir en prensa»)

Antes de que el modelo escriba el guion, las cifras de la noticia se comprueban con series reales (`@cms/dossier` → `contrast.ts`, `article.ts`):

- **Qué se contrasta:** el movimiento de un día («cayó un 3,62 % tras las elecciones»), la variación «desde» una fecha («alza del 22 % desde…») y el precio o nivel actual («cotiza a 65,96 €», «19.466 puntos»). Cada afirmación queda como ✓ confirmada o ✗ corregida, con la frase literal, la fuente, lo que decía la noticia y el dato real.
- **Dónde actúa:** en el formato dossier (bolsa desde un tema) y en **cualquier artículo** que nombre valores del catálogo o empresas halladas por búsqueda (si `MARKET_DATA` está activo). Se guarda en `contrast:<id>`.
- **Qué recibe el modelo:** un bloque «CONTRASTE DE DATOS» al principio del artículo con las correcciones, lo confirmado y datos propios (cierre, variación 1/5/21 sesiones). El prompt le dice que esa parte manda, que no repita las cifras corregidas y que reescriba con los datos reales y el contexto del canal.
- **Qué se ve:** en el editor, «Avisos y datos» (plegado) lleva un contador de cifras corregidas y la lista del contraste; la vista previa del dossier también.
- **Límites (honestos):** solo se contrasta lo que tiene una serie de datos (bolsa, cripto, divisas del catálogo y valores hallados en Yahoo). No se verifica **quién dijo qué** (p. ej. que una cifra sea de OCU y no de otra fuente), ni hechos sin serie (política, sucesos), ni se contrasta contra otras noticias. Marcadores deportivos y terremotos siguen contrastándose al renderizar (revisión humana), sin reescritura automática. Sin red o sin serie, el flujo sigue como antes.

### Lo que no se puede contrastar se omite

Tras escribir el guion, el sistema **poda las frases con cifras de mercado** (%, precio, puntos) sobre un valor contrastado cuando esa cifra no figura entre las verificadas (confirmadas, datos propios o la cifra real de una corrección) o es justo la desmentida. Se sigue adelante con el resto. Las frases sin cifra de mercado no se tocan. Cada frase omitida deja una nota en «Avisos y datos» («Omitido del guion por no poder contrastarse: …»), y las escenas ancladas a ella se colocan por orden. Si al omitir quedaran menos de 2 frases, no se toca el guion y se pide revisión. En el dossier solo cuentan las cifras calculadas (nunca los extractos de la noticia). Límite: solo poda cifras de mercado sobre valores con serie; otras cifras (p. ej. kilómetros de un carril bici) siguen la comprobación de siempre contra el texto de la fuente.

### El dossier no bloquea

Crear el vídeo desde «Bolsa: analizar tema» siempre te deja continuar si hay algo de lo que partir:
- **Propuesta caducada:** el panel manda también el tema; si el servidor ya no la tiene, la rehace sola y sigue (con un aviso).
- **Sin valores con serie o hechos verificables** (precios caídos, límite de la API…): se crea como **vídeo normal** con las noticias leídas (y el contraste si lo hay), sin gráficos de bolsa. El botón pasa a «Crear vídeo sin gráficos de bolsa».
- **Formato no válido:** los textos y listas se ajustan a los límites y un símbolo raro solo desactiva el refresco de ese valor; si aun así no cumple, se sigue como vídeo normal.
- **Una noticia que miente** (cifras desmentidas) también se puede crear: se cuenta con los datos reales.
- Solo se detiene cuando no hay **ni noticias ni datos** (mensaje: prueba otras palabras o usa «Mi propio texto»).
- El contraste en artículos normales nunca retrasa el guion más de 20 s y las cifras del contraste cuentan como fuente al editar el guion (no salen como «sin respaldo»).

## Búsqueda a partir de un texto («atar cabos»)

La variante «Tema» (y «Bolsa: analizar tema») acepta ahora **un tema o un texto pegado** (hasta 2.000 caracteres), no solo unas palabras:
1. **Plan** (determinista, `planSearch`): saca las entidades (siglas y nombres propios: «IBEX 35», «Indra») y las palabras clave. Lo que va tras «según» (Cinco Días, OCU) es la **fuente**, no el protagonista, y pesa poco. Genera hasta 5 consultas cortas (entidades; entidades + palabras clave; la primera frase sin la atribución; cada entidad con la palabra clave).
2. **Ronda 1**: lanza las consultas en paralelo; una que falla no rompe las demás.
3. **Ronda 2 («atar cabos»)**: los nombres **nuevos** que salen en ≥ 2 titulares o resúmenes (p. ej. «Amazon Web Services») se buscan junto a la entidad principal.
4. Une los resultados sin duplicados y los ordena por relevancia (cuántas entidades del texto nombra cada noticia y en cuántas consultas salió).
5. **Corroboración**: si hay varias fuentes, las cifras en % que solo da una se avisan («solo aparece en 1 de 3 fuentes: sin corroborar»); es informativo, no omite nada por sí solo. Lo contrastable con series reales sigue el flujo de contraste.

El panel muestra, plegado, «Búsquedas realizadas» (con la ronda y cuántas noticias nuevas aportó cada una) y las entidades detectadas, para poder comprobar qué se buscó. El título del tema se resume a partir de las entidades.

Límites: el plan es léxico (no entiende el significado); no usa el modelo. Un tema sin nombres propios cae a su texto. Si quieres, el modelo local podría proponer consultas extra (solo consultas, nunca hechos), pero no está activado.

## Tema → informe con el modelo local → guion (botón «Bolsa: analizar tema»)

Escribe un tema como *«bolsa españa con elecciones 2026 respecto 2023»* y el flujo es:

1. **El modelo local planifica (solo qué buscar).** Ollama devuelve un JSON validado con: consultas de búsqueda, valores a graficar («IBEX 35») y **hechos con fecha cuya fecha hay que buscar** («Elecciones generales 2023», «…2026»). **No escribe cifras ni fechas.** Si Ollama no está o responde algo inválido, se sigue con las reglas (plan léxico) y el panel lo dice.
2. **Se investiga en internet, no solo en Yahoo:** Bing Noticias con las consultas del modelo + las de reglas + la 2.ª ronda («atar cabos»), y **Wikipedia** como fuente de referencia para fechar los hechos.
3. **Las fechas salen de las fuentes, por consenso** (`resolveEventDates`): frases que nombran el hecho y dan una fecha completa del año pedido; Wikipedia pesa doble; una fecha con una sola fuente o discrepante se marca como confianza media con aviso; si no se encuentra, se avisa y no se inventa.
4. **El mercado se mide en la serie real** (`reactionAt`): sesión del hecho (o la siguiente si fue en domingo), a 5 y a 21 sesiones. Yahoo da hasta 5-10 años de histórico, lo que permite comparar con 2023.
5. **Informe (dossier)**: hechos verificados contra series, contraste de cifras de las noticias, avisos, y la **comparativa de hechos** (tarjetas «Así reaccionó el IBEX 35: elecciones 2023 → +0,6 %; 2026 → −3,6 %»). Se revisa en el panel antes de crear.
6. **De vuelta al modelo:** el informe (`dossierFacts`: cifras, fuentes, correcciones y la comparativa) es el texto base con el que el modelo escribe el guion, con el contexto del canal; lo no contrastable se omite del guion.

Límites: depende de que las fuentes den la fecha (Wikipedia suele); solo contrasta con series de precios (no INE/BCE/Fed oficiales); la reacción se mide en un único valor (el primero que propone el modelo, o el más citado); los datos de Twelve Data gratis pueden no llegar a 2023. La calidad de las consultas del modelo depende del modelo que uses.

## Revisión del guion: el guion vuelve al modelo (y lo no contrastable se omite)

Un modelo local pequeño mezcla datos, extrapola o inventa. Por eso, **después de escribir el guion**, el worker lo revisa (`apps/workers/src/script-review.ts`):

1. **Detección determinista** (`scriptProblems`): frases con una cifra desmentida, una cifra de mercado (%, precio, puntos) que **no figura en el informe** o una **fecha que no está en los datos**; y frases que el informe apenas respalda (comprobación léxica). En un guion de dossier, **cualquier** cifra tiene que estar en el informe.
2. **El modelo recibe la lista** («la cifra 6 no figura en los datos verificados: «CaixaBank cayó un 6 %…»») y **reescribe** (hasta 2 rondas; no insiste si devuelve lo mismo). Se le pide usar solo cifras y fechas del informe.
3. **Omisión final**: lo que siga sin poder contrastarse (cifras/fechas) se quita. Si quedaran menos de 2 frases no se toca y se pide revisión.
4. **Avisos recalculados** y notas en «Avisos y datos»: «Guion revisado por el modelo local (N rondas)» y «Omitido del guion por no poder contrastarse: …». Las escenas ancladas a frases que ya no están se colocan por orden.

Nunca bloquea: sin modelo o si falla, solo omite.

**Qué recibe el modelo para escribir.** Un **INFORME VERIFICADO**: reacción del mercado en cada hecho (comparativa), hechos con fecha, contraste de cifras y datos propios; y, aparte, el **CONTEXTO DE LAS NOTICIAS** leídas (extractos) para explicar el porqué con sus palabras. Del contexto no se pueden sacar cifras ni fechas (el prompt lo prohíbe y la revisión lo comprueba).

**Calidad de los hechos del informe** (corregida tras la primera prueba real):
- Una frase sobre elecciones de **otros años** («julio de 2023», «noviembre de 2019») ya no se fecha con el día de la noticia.
- Sin cifra, una mención solo es «hecho» si la frase habla de un movimiento (no «podría pasar factura a Solaria»); el gancho prefiere un hecho que la noticia cuenta con cifra.
- La fecha de unas elecciones con año pedido solo se acepta si la frase **nombra ese año** (el «29 de noviembre» sin año ya no cuenta para 2023).
- Tolerancia estricta al contrastar: 20 % de la cifra (mínimo 0,5 puntos); antes 3 puntos daba por «confirmado» un −1,0 % frente a −1,97 %.
- Objetivos y previsiones («podría llegar a 20.000 puntos») no se «corrigen» como si fueran un precio.

## Plan de clase (JSON) y voz/vídeo en paralelo

- **Plan de clase.** Al escribir un tutorial, cada bloque se pide al modelo como JSON
  `{"frases":[{"rol","texto"}]}` con roles `definicion`, `analogia`, `se_ve`, `se_lee`, `falla`, `regla`.
  El guion es la unión de las frases; el plan (`lesson.parts`) viaja en el análisis. El motor lo usa
  **solo si sus frases coinciden con el guion** (`lessonMatchesScript`): si el guion se edita a mano,
  se ignora y mandan las reglas por palabras. «se_ve» fija cuándo entran las líneas y «se_lee» cuándo
  se marca la señal. Si el modelo no devuelve JSON, se usa texto plano con roles por orden y queda una nota.
- **Voz en partes.** `TTS_PARALLEL` (3 por defecto) sintetiza partes por frases a la vez y las une con ffmpeg;
  si falla, vuelve a una sola petición. `RENDER_CONCURRENCY` (2) limita los renders simultáneos (CPU).
  El vídeo no puede empezar antes de tener las marcas de la voz; lo que sí solapa es la voz del
  siguiente trabajo con el render del anterior. El panel muestra dos barras (Voz / Vídeo).

## Tutoriales: ejemplo real, requisitos previos y curso

- **Ejemplo real (`EJEMPLO_REAL: <id>` en el texto del tutorial):** el worker pide 120 velas diarias con `fetchOhlc` (`@cms/market`): Yahoo Finance para acciones e índices y Binance para cripto, con caché por día. Los indicadores se calculan con **todo el histórico**, igual que en cualquier plataforma de gráficos, y luego se recortan a las 40 últimas velas. La señal (cruce, sobrecompra o pico de volumen) solo se marca si de verdad aparece en el tramo. Si los datos no llegan, se ilustra como siempre y queda un aviso: no se inventa nada. El guion sabe que habrá un ejemplo real, pero no lo describe, porque no ve los datos.
- **Requisitos previos:** el registro de conceptos (`requires`) alimenta `missingPrereqs` y la línea «SE DA POR SABIDO».
- **Plan de curso:** `coursePlan()` es determinista, no usa el modelo. El endpoint es `GET /v1/admin/topic/course`.

## Guion visual por frase y simulación (`npm run tutorial:sim`)

Cada elemento del dibujo de un concepto entra **con la frase que lo nombra**. El momento es el real de la voz (`SpeechTimeline.startOf`), no una fracción del bloque:

- **Tendencia:** la escalera de máximos y mínimos entra con la definición, la recta con «cómo se traza» y los puntos de contacto con «al menos tres mínimos». Cuando la voz vuelve a los toques, los puntos laten otra vez. La ilustración toca la recta en 4 mínimos y ninguna vela la perfora.
- **Patrones de velas:** la vela clave se rodea mientras se **describe** (en la definición). La vela siguiente se rodea con «confírmala». Si la voz nombra «resistencia» o «soporte», el nivel se dibuja en el máximo o el mínimo de la vela clave, con la palabra literal.
- **Indicadores:** las líneas entran con `se_ve` y la señal con `se_lee`.

Espaciado humano (`scheduleSteps`):
- nada entra antes de ver las velas (barrido de 2,2 s + 2,5 s para entender qué son);
- pasan ≥ 1,5 s entre un elemento y el siguiente;
- nada entra en el último segundo y medio de la escena.

**Contexto del guionista.** Cada ficha lleva la línea «En pantalla», con lo que se dibuja y en qué orden (`conceptScreen`). Las frases `se_ve` y `se_lee` deben hablar solo de eso. La definición debe empezar por el nombre del concepto; si ninguna frase lo hace, el bloque se reescribe. Cada bloque tiene 60-85 palabras, para que una escena no pase de ≈ 30 s. Si el cierre no termina con una pregunta, se añade una de plantilla y queda un aviso.

**Simulación.** `npm run tutorial:sim -- --file guion.txt --concepts uptrend,shooting,doji [--snap carpeta]` muestra:
- cuándo dice la voz cada frase;
- qué escena sale y cuándo entra cada elemento;
- los avisos (`lintVisualScript`): escenas largas sin cambios, huecos de más de 14 s, elementos que llegan tarde, explicación que no empieza por el nombre, falta de cierre o vídeo de más de 90 s.

Con `--snap` y el motor compilado guarda los fotogramas de esos instantes. La voz se aproxima a 2,75 palabras por segundo con pausas en la puntuación; el motor es el real.
