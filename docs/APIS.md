# APIs de confianza: contraste de datos y visuales por categoría

Qué fuente **real** puede contrastar cada tipo de noticia y qué **visual** podemos dibujar en el vídeo con sus datos (igual que el gráfico de
bolsa: los números los pone la API, nunca un modelo, y se cita la fuente en pantalla). Sondeadas el **4-dic-2026** desde el sandbox con `curl`;
la columna «Estado» dice lo que **se vio funcionar** y lo que no se pudo comprobar. Nada de esto, salvo bolsa/cripto, está implementado todavía.

Leyenda: ✅ respondió con datos reales · ⚠️ responde pero con límite o clave propia · ❓ no se pudo comprobar desde el sandbox.

| Categoría | API de contraste (qué se verifica) | Estado | Visual propuesto en el vídeo |
|---|---|---|---|
| **economía** | **Twelve Data** (acciones, ETF, EUR/USD) y **Binance** (cripto): precio y variación de un instrumento | ✅ (Twelve Data: clave gratuita propia; Binance sin clave) | **Hecho:** línea animada con precio, variación, máx/mín y fuente |
| | **Frankfurter** (cambios del BCE, sin clave): tipo de cambio de una divisa | ✅ | Línea de cambio EUR/USD, EUR/GBP… |
| | **Eurostat** y **Banco Mundial**: paro, inflación, PIB por país | ✅ ambas, sin clave | **Hecho:** barras animadas «país vs. media UE» ([MARKET.md](MARKET.md#barras-de-indicadores-paro-inflación-y-pib-eurostat--banco-mundial)) |
| **política** | **Wikidata** + **Wikipedia (REST)**: quién ocupa un cargo, partido, fechas; resumen de una persona/organización | ✅ | Tarjeta de persona/cargo (nombre, cargo, partido) con la fuente |
| | Resultados electorales: no hay API gratuita universal (cada país tiene la suya) | ❓ | Hemiciclo de escaños con las cifras **literales** del artículo (no necesita API) |
| **sociedad** | **INE** (IPC, paro, población de España; sin clave), **Eurostat**, **Banco Mundial** | ✅ | Serie o barras del indicador con la fecha del dato y la fuente |
| **local** | **Open-Meteo**: geocodificación de la ciudad, previsión y calidad del aire (sin clave, uso no comercial) | ✅ geocodificación y aire · ⚠️ la previsión devolvió «límite diario» (IP compartida del sandbox) | Tarjeta del tiempo o del aire de la ciudad de la noticia (temperatura, índice, mínimas/máximas) |
| **deportes** | **TheSportsDB** (clave de pruebas `123`, resultados y clasificaciones) | ✅ resultados recientes y tabla de La Liga | **Hecho: marcador animado con escudos** ([MARKET.md](MARKET.md#marcador-de-deportes-thesportsdb)); **clasificación hecha** ([MARKET.md](MARKET.md#clasificación-de-la-liga-thesportsdb)) |
| | football-data.org / API-Football: más cobertura | ❓ exigen clave | — |
| **tecnología** | **npm** (descargas diarias), **Hacker News** (ranking), **GitHub** (estrellas, versiones) | ✅ npm y Hacker News · ❓ GitHub (el sandbox lo bloquea; la API pública existe: 60 peticiones/h sin token) | Línea de descargas/estrellas y contador de la última versión |
| **mundo** | **USGS** (terremotos del mundo, GeoJSON sin clave) | ✅ | **Hecho:** mapa del epicentro con ondas, magnitud y sismos recientes ([MARKET.md](MARKET.md#mapa-de-terremotos-usgs)) |
| | **REST Countries** (bandera, capital, población) | ❓ no respondió; alternativa ya verificada: API de países del Banco Mundial | Tarjeta de país |
| **cultura** | **MusicBrainz** (artistas, discos, fechas; sin clave, 1 petición/s) | ✅ | Ficha de artista/disco con el año |
| | **Open Library** (libros) y **TMDB** (cine, clave gratuita) | ❓ | Ficha con portada y año (cuidado con las licencias de las imágenes) |
| **ciencia** | **USGS** (sismos), **NASA** (asteroides cercanos, imagen del día) | ✅ USGS · ⚠️ NASA con `DEMO_KEY` dio «límite» (hace falta clave propia gratuita de api.nasa.gov) | Distancia de un asteroide a la Tierra, serie de sismos, imagen NASA con crédito |
| **otras** | **Wikipedia / Wikidata** para contrastar entidades y fechas; **GDELT** para ver cuántos medios cubren el tema | ✅ Wikipedia/Wikidata · ⚠️ GDELT limita a 1 petición cada 5 s | Tarjeta «dato contrastado» con la fuente |

## Cómo encajaría en el flujo

1. Igual que con bolsa: un **catálogo cerrado** por categoría (qué indicadores, ligas, ciudades o países se reconocen por alias literal en la noticia).
2. El worker descarga la serie con caché y la **valida**; si algo falla, el vídeo sale igual sin el visual.
3. Una escena nueva por tipo (barras de indicador, tarjeta del tiempo, clasificación, mapa de sismos…) en el motor nativo, con la **fuente y la fecha en pantalla**.
4. En la revisión, el aviso «contraste»: si la noticia cita una cifra y la API dice otra, se marca para revisión humana (nunca se corrige sola).

## Reglas y límites

- Respeta los términos de cada API (atribución, límites, uso no comercial en Open-Meteo, licencia de imágenes en TheSportsDB/NASA/Open Library).
- Los datos pueden ir con retraso y **no son asesoramiento** (financiero, médico ni de ningún tipo).
- Las claves se guardan en `.env`/`docker.env`, nunca en el repositorio.
- Descartada: **Stooq** (bloquea clientes automáticos con un reto de JavaScript).

## Siguientes categorías (orden propuesto)

| # | Categoría | Visual | Fuente (estado) | Por qué ahora |
|---|---|---|---|---|
| 1 | **local** ✅ hecho ([MARKET.md](MARKET.md#tarjeta-local-tiempo-y-calidad-del-aire-open-meteo)) | Tarjeta del tiempo o de la calidad del aire de la ciudad de la noticia (temperatura, índice, icono) | Open-Meteo: geocodificación y aire ✅; previsión ⚠️ (límite del sandbox, la API existe) | Tema de uso diario y datos fáciles de contrastar («récord de calor», «mala calidad del aire») |
| 2 | **tecnología** ✅ npm y Hacker News hechos ([MARKET.md](MARKET.md#gráfico-de-tecnología-descargas-de-npm)) | Línea de descargas (npm) o ranking de Hacker News con contador | npm ✅, Hacker News ✅; GitHub ❓ (bloqueado en el sandbox) | Datos limpios, sin clave y de cambio rápido |
| 3 | **política** ✅ hecho ([MARKET.md](MARKET.md#ficha-de-persona-política-wikidata)) | Tarjeta de persona y cargo (nombre, cargo, partido, desde cuándo) | Wikidata ⚠️ (en el sandbox dio 429; la API existe) | Contrasta quién ocupa qué cargo, un error muy frecuente |
| 4 | **cultura** ✅ hecho ([MARKET.md](MARKET.md#ficha-de-artista-cultura-musicbrainz)) | Ficha de artista o disco (año, tipo, país) | MusicBrainz ⚠️ (en el sandbox responde «busy»; 1 petición/s); portadas con licencia a revisar | Catálogo cerrado de artistas y álbumes |
| 5 | **ciencia** | Distancia de un asteroide a la Tierra / imagen NASA con crédito | USGS ✅; NASA ⚠️ (clave propia gratuita) | Depende de que el usuario saque una clave |
| 6 | **otras** ✅ hecho ([MARKET.md](MARKET.md#dato-contrastado-otras-wikipedia)) | Tarjeta «dato contrastado» con la fuente | Wikipedia ✅ / Wikidata ✅ | Genérica: la última, cuando las demás estén |
