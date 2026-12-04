# Catálogo de feeds RSS

`packages/media-search/data/feeds.json` cataloga **834 feeds** (256 de prensa generalista de 25 países y 578 de 41 temas), deduplicados y clasificados.
Procede de [plenaryapp/awesome-rss-feeds](https://github.com/plenaryapp/awesome-rss-feeds), publicado bajo **CC0 1.0** (dominio público).

| Campo | Significado |
|---|---|
| `kind` | `country` (prensa de un país) o `topic` (lista temática) |
| `groups` | países/temas a los que pertenece (un feed puede estar en varios) |
| `category` | categoría del proyecto: `economy`, `technology`, `sports`, `science`, `culture`, `world`, `other` o `general` (prensa generalista) |
| `lang`, `country` | idioma y país (solo en los feeds de países; los temáticos se tratan como inglés) |
| `newsy` | `false` = tema poco apto para noticias (memes, belleza, moda, DIY, comida, decoración, fotografía, juegos): catalogado, oculto por defecto (`--all` lo muestra) |

## Uso

```powershell
npm run cms -- feeds:groups                                  # países y temas con su nº de feeds
npm run cms -- feeds:list --group Spain                      # un país o tema
npm run cms -- feeds:list --category economy --lang es       # por categoría e idioma
npm run cms -- feeds:list --q "el pais"                      # búsqueda (sin tildes ni mayúsculas)
npm run cms -- feeds:check --group Spain --limit 40          # ¿cuáles responden hoy? ¿cuáles traen texto completo?
npm run cms -- feeds:export --lang es --out es.opml          # OPML para n8n u otro lector RSS
.\scripts\dev.ps1   →  n  →  f                               # navegar el catálogo, elegir feed y noticia
```

## Suscribirse (lo que sondea n8n)

```powershell
npm run cms -- feeds:subscribe --group Spain --limit 10 --max-items 2    # elige feeds por filtros (o por id)
npm run cms -- feeds:subscriptions                                       # ver las suscripciones
npm run cms -- feeds:unsubscribe <id…>                                   # o --all
```

Se guardan en la base de datos (máx. 200; 1-20 noticias nuevas por feed y ejecución). Antes de suscribirte comprueba qué responde con `feeds:check`. Ver [n8n.md](n8n.md).

## Atlas Feed (opcional, 8 892 feeds más)

[Atlas Feed](https://atlasfeed.saynete.com) es un directorio de feeds por tema y región (edición inglesa: ≈ 8 900 feeds, con categoría, subcategoría y, en la mitad, país). Cotejado con nuestro catálogo: solo 82 URL idénticas (el resto son otros feeds, aunque 3 372 comparten dominio) y poca cobertura en español (≈ 130, 21 de España). **No declara licencia de reutilización**, así que sus datos no se incluyen en el repositorio: se descargan a tu carpeta de datos, para uso personal, con 3 peticiones espaciadas.

```powershell
npm run cms -- feeds:import-atlas        # descarga y fusiona (--dry-run para ver solo el resumen)
npm run cms -- feeds:sources             # catálogos cargados y sus licencias
```

Los feeds importados llevan `source: atlas`; si una URL ya está en el catálogo base se fusionan sus grupos y etiquetas. Si lo usas de forma intensiva, pide permiso al mantenedor.

## Cosas que conviene saber

- **No están verificados uno a uno**: los feeds cambian y mueren. Ejecuta `feeds:check` en tu equipo (desde el sandbox no hay salida a Internet) y quédate con los que respondan.
- 145 URL están en `http`; nuestras descargas exigen https, así que se prueba la versión https (`httpsUrl`). Si el medio no la sirve, fallará y se verá en `feeds:check`.
- Muchos feeds dan solo titular + resumen: en ese caso la noticia es una **fuente limitada** (aviso y revisión humana obligatoria). Los que incluyen `content:encoded` se marcan `[texto completo]` al elegir noticia.
- Antes de reutilizar contenido de un medio, comprueba sus condiciones de uso. El vídeo cita la fuente en el pie.
- Para automatizar con n8n: `feeds:export` genera un OPML; el nodo RSS de n8n envía cada entrada a `POST /v1/articles` (ver [n8n.md](n8n.md)).

## Regenerar el catálogo

```bash
git clone --depth 1 https://github.com/plenaryapp/awesome-rss-feeds /ruta/al/clon
node --import tsx tools/build-feed-catalog.ts /ruta/al/clon
```

## Validar todo el catálogo (qué feeds sirven de verdad)

Lo que responde hoy cambia con el tiempo (feeds movidos, 403, sin entradas). Valídalos desde TU equipo (necesita Internet; son GET públicos, 6 en paralelo, y tarda unos minutos):

```powershell
npm run cms -- feeds:check --limit all --out feeds-report.json
```

Cada feed recibe una nota: **A** texto completo en la mayoría de entradas y activo (≤ 30 días) · **B** activo (≤ 90 días) con ≥ 5 entradas (basta el resumen del RSS o se lee la web) · **C** responde pero con pocas entradas o desactualizado · **X** no responde. Por defecto solo se comprueban los de noticias; `--all` incluye los temáticos poco aptos. Suscribe solo los buenos:

```powershell
npm run cms -- feeds:subscribe --report feeds-report.json --grade B --group Spain --limit 20
```
(`--grade A` es más estricto; sin `--group`/filtros se toman todos los que pasen la nota, hasta `--limit`.) Que un feed responda no garantiza que se pueda reutilizar su contenido: revisa la licencia de cada medio.

### Resultado de la validación real (4-dic-2026, red del mantenedor en Windows)

722 feeds de noticias comprobados: **A 109 · B 309 · C 80 · X 224**. Quedan incluidos en el catálogo (`packages/media-search/data/feeds-health.json`), así que **no tienes que validar para empezar**:

```powershell
npm run cms -- feeds:subscribe --grade B --group Spain --limit 20     # usa la validación incluida
npm run cms -- feeds:list --group Spain                               # la 2.ª columna es la nota (? = sin validar)
```
`dev` ordena la tabla de feeds por nota (los mejores primero). Fallos más comunes entre los X: 403 (38) y 404 (34, feed movido o bloqueo), 429 (32, límite de peticiones: ahora se espacian y se reintenta), «página demasiado grande» (27: ahora se leen parcialmente) y respuestas HTML (22, típico de protección anti-bot; el mensaje ahora lo indica). Es una foto de ese día: vuelve a validar de vez en cuando con `feeds:check`.

### El catálogo se queda solo con los feeds buenos

Tras cada `feeds:check`, el resultado se guarda en tu carpeta de catálogos (`feeds-health.local.json`, tu validación manda sobre la incluida) y **desde ese momento `feeds:list`, `feeds:subscribe` y la tabla de `dev` solo ofrecen los feeds con nota A o B**. Los C, los X y los que aún no se han validado quedan ocultos (no se borra nada del catálogo):

```powershell
npm run cms -- feeds:check --limit all --deep        # --deep: además lee la noticia más reciente de cada feed
npm run cms -- feeds:list --all-grades               # ver también C/X
npm run cms -- feeds:list --unchecked                # incluir los sin validar (p. ej. Atlas recién importado)
```
Con `--deep`, un feed cuyo texto no se puede tratar (la web bloquea la lectura y el RSS solo trae un resumen corto o nada) baja a **C** y se oculta; así queda lo que da texto utilizable: el propio feed trae el artículo completo, o la web se puede leer. Sin `--deep` solo se mide que responda, tenga entradas y esté activo. Los feeds de Atlas recién importados no aparecen hasta que los valides.

### En `dev.ps1`

La tabla del catálogo (`f`) solo muestra los feeds A/B validados, con los **suscritos primero y marcados con ★**; la opción `m` («Mis feeds») lista solo los que tienes suscritos para n8n y permite elegir un titular y crear el vídeo desde ahí. Si acabas de suscribir feeds, aparecen sin reiniciar `dev`.

### Tu propio texto en `dev.ps1`

La opción `t` («Mi propio texto») no consulta ninguna web: pides un título, pegas o escribes el texto (los saltos de línea se conservan; termina con una línea que sea solo un punto `.` y Enter) y eliges el idioma (Enter = el de `CONTENT_LANGUAGE`; si es otro, Ollama lo traduce). El vídeo usa solo ese texto y el pie no cita ninguna fuente web. Para textos de más de ~280 palabras, ten en cuenta que el modelo resume (el guion dura unos 55-90 palabras). El catálogo (`f`) arranca con una tabla de países y temas (nº de feeds validados y cuántos traen texto completo, columna A); elige un número o escribe una palabra para buscar.

### Gestor de feeds en `/admin`

La pestaña **Feeds** de `/admin` es un gestor de contenido para todo el catálogo: tabla con **búsqueda** instantánea (título, URL, país, tema; atajo `/`), **filtros** por nota (A/B/C/X/sin validar/utilizables), país o tema, idioma, categoría y suscripción, **ordenación** por cualquier columna, paginación y selección múltiple. Cada fila abre un panel con los datos de la validación (entradas, texto completo, última entrada) y acciones. En bloque puedes **suscribir o quitar** feeds para n8n (tope de 200), ajustar cuántas noticias por feed y ejecución, y **validar** una selección (hasta 25 a la vez, con lectura del texto). Todo pasa por la API key y las mismas protecciones SSRF que el resto.


## Importar tu propia lista (OPML o URLs)

En `/admin → Feeds → ⬆ Importar lista` puedes traer los feeds que ya usas en otro lector (un archivo **OPML**, el formato estándar de Feedly, Inoreader, NetNewsWire…; extensión `.opml`) o pegar **una URL por línea**.
Nada se guarda hasta que se comprueba la calidad:

1. **Vista previa (sin ninguna petición):** qué es nuevo, qué ya está en el catálogo, qué está repetido y qué URL **no se acepta** (red interna, `localhost`, IP literales, puertos raros o con usuario y clave).
   Las carpetas del OPML se convierten en categorías (Economía → `economy`, Tecnología → `technology`…).
2. **Comprobación en el servidor**, de 20 en 20, con las mismas protecciones que la lectura de feeds: DNS que debe resolver a una dirección pública, redirecciones revisadas una a una, tamaño y tiempo
   máximos, un solo acceso a la vez por dominio y `https` primero. Cada feed recibe nota **A** (texto completo y activo), **B** (resumen, activo), **C** (flojo o desactualizado) o **X** (no responde o no es un feed).
   «Lectura profunda» además lee la noticia más reciente para ver si su texto se puede extraer. Puedes parar cuando quieras.
3. **Guardar:** por defecto se marcan las notas A y B; puedes añadir las C; las X no se pueden importar. La nota **la decide el servidor** (el navegador no puede inventarla) y la comprobación caduca a los 30 minutos.
   Opcionalmente se **suscriben a n8n** (máx. 200). Se guardan en `CMS_CATALOG_DIR/importados.local.json` (grupo «Importados») y la nota en `feeds-health.local.json`.

Límites: 1 MB y 300 feeds por importación; solo `http`/`https`. El OPML se lee como texto: no se resuelven entidades externas (XXE) ni se ejecuta nada.

## Escudo SSRF: open redirect y DNS rebinding

**Amenaza.** Una URL que parece pública (un RSS importado, una noticia) puede **redirigir** (open redirect) o cambiar su DNS («rebinding») hacia la red interna: `169.254.169.254` (metadatos de la nube), `localhost`, la red de Docker, la base de datos… y hacer que el servidor lea y devuelva lo que no debe.

**Capas** (`packages/media-search/src/shield.ts`, usadas por la lectura de feeds, de noticias y de imágenes, incluidos escudos y fondos):

1. **Direcciones no públicas, completo.** IPv4 (privadas, CGNAT, enlace local, metadatos, documentación, multicast) e **IPv6 expandido**: `::1`, únicas locales, enlace local, **IPv4 mapeada en hexadecimal** (`::ffff:7f00:1`), `::a.b.c.d`, **NAT64**, **6to4** y **Teredo**. El código anterior dejaba pasar `::ffff:7f00:1`, `::ffff:a9fe:a9fe`, `64:ff9b::7f00:1`, `2002:7f00:1::1` y `::127.0.0.1`.
2. **Validación al conectar (anti-rebinding).** La conexión usa un `lookup` propio que resuelve y valida en el momento de abrir el socket: la IP comprobada es la IP a la que se conecta. Si **una sola** de las respuestas DNS es privada (mezcla pública + privada) se rechaza el nombre entero.
3. **Redirecciones una a una**, cada salto con la misma validación que la primera URL: solo **https**, solo **puerto 443**, sin credenciales, sin bucles, **máximo 4 saltos**; una redirección a IP, a `http://`, a `file://` o a la red interna falla con un mensaje claro.
4. **Aviso de salto a otro sitio.** Se registra el recorrido; si el feed acaba en otro dominio (señal típica de open redirect) la comprobación lo anota (`⚠ redirige a …`). Nuestras descargas lo siguen con las capas anteriores, pero **n8n sigue redirecciones sin validarlas**: por eso un feed importado que salta a otro sitio **se guarda pero no se suscribe solo** a n8n (puedes revisarlo y suscribirlo a mano).
5. Ya existentes: tamaño máximo con lectura en streaming, tipos permitidos, tiempo máximo, cuerpo nunca devuelto al cliente y `isSafeFeedUrl` (sin IP literales, `localhost`, `.local`, `.internal`…) antes de guardar o suscribir.

**Límites.** El cliente de conexión propio (`node:https`) no usa `HTTPS_PROXY`; para salir por un proxy usa `EGRESS_PROXY_URL` (siguiente sección). Los feeds **ya suscritos** del catálogo no se vuelven a comprobar contra redirecciones al suscribir: se validaron al importarlos o con `feeds:check`.

## Proteger tu IP al comprobar y leer URLs ajenas

Cada servidor al que se le pide un feed, una noticia o una imagen registra **la IP desde la que sale tu servidor** (en casa, la de tu conexión). Medidas, todas en `packages/media-search/src/egress.ts` y `shield.ts`:

| Qué | Cómo se configura | Para qué |
|---|---|---|
| **Proxy de salida con la IP fijada** | `EGRESS_PROXY_URL=http://[usuario:clave@]host:puerto` | Todo lo descargado de URLs ajenas sale por ese proxy (el de tu VPN, p. ej.). La aplicación **resuelve y valida la IP ella misma** (anti-SSRF) y pide al proxy un túnel `CONNECT` hacia **esa IP**, no hacia el nombre: el proxy no puede ser engañado por un rebinding. El certificado se verifica contra el nombre original. **Si el proxy está definido y falla, no hay conexión directa de reserva.** |
| **`User-Agent` neutro** | `OUTBOUND_USER_AGENT` (vacío = `Mozilla/5.0 (compatible; FeedReader/1.0)`) | Ya no se envía el enlace al repositorio ni a tu usuario a servidores ajenos. Las APIs públicas con política de contacto (Wikidata, Wikipedia, MusicBrainz) **conservan** su identificación: la piden y sin ella limitan o bloquean. Algún sitio puede bloquear un UA genérico; no se simula un navegador. |
| **Tope por hora** | `EGRESS_MAX_PER_HOUR` (1500) | Un OPML o un bucle no pueden convertir tu servidor en un escáner. |
| **Hosts distintos por hora** | `EGRESS_MAX_NEW_HOSTS_PER_HOUR` (400) | Limita cuántos servidores nuevos se contactan (importar 300 feeds cabe). |
| **Pausa por rechazos** | automático | Un servidor que responde 403/429 **dos veces seguidas** queda en pausa 10 min (20, 40… hasta 6 h); el primero se tolera porque la lectura reintenta una vez. Un éxito lo perdona. |
| Ya existente | — | ≥ 700 ms entre peticiones al mismo servidor, lotes de 20, tope de 300 URLs por importación, la comprobación profunda lee solo el HTML de una noticia (ni imágenes ni scripts de terceros), nada de cookies ni `Referer`. |

**VPN en Docker (ejemplo sin probar):** `docker-compose.vpn.example.yml` añade un contenedor [gluetun](https://github.com/qdm12/gluetun) con su proxy HTTP interno y apunta la API y los workers a él. Solo sale por la VPN ese tráfico; Ollama, PostgreSQL, Redis y las redes sociales siguen igual. Si la VPN cae, esas descargas fallan en vez de salir por tu IP.

**Lo que NO cubre (sé consciente):**
- Las **APIs fijas** (Wikidata, Wikipedia, MusicBrainz, Open-Meteo, USGS, npm, TheSportsDB, Twelve Data, Hacker News, Eurostat/Banco Mundial) se llaman directamente: su operador ve tu IP, y las que piden contacto reciben el `User-Agent` del proyecto.
- **n8n** lee los feeds suscritos con su propio cliente: no usa `EGRESS_PROXY_URL`. Para que también salga por la VPN define `HTTPS_PROXY`/`NO_PROXY` en su contenedor (sin probar) o no lo expongas a feeds no confiables.
- Con el proxy, el **DNS** se resuelve en local (hace falta para validar la IP): tu proveedor de DNS ve los nombres consultados. Si importa, usa un resolvedor de confianza en la red.
- Los contadores están **en memoria y por proceso** (API y workers llevan los suyos; se reinician con el servicio).
- No se publican puertos del proxy; protege `VPN_PROXY_PASSWORD` como cualquier secreto.

### Activar la salida por VPN en Docker (paso a paso, sin probar)

```powershell
.\scripts\sync-env.ps1                                  # añade a docker.env las variables nuevas (EGRESS_*)
$g = { $b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString("x2") }) -join "" }
Add-Content docker.env "VPN_SERVICE_PROVIDER=mullvad`nVPN_TYPE=wireguard`nWIREGUARD_PRIVATE_KEY=PEGA_AQUI`nWIREGUARD_ADDRESSES=10.64.0.2/32`nVPN_PROXY_USER=cms`nVPN_PROXY_PASSWORD=$(& $g)"
notepad docker.env                                       # cambia el proveedor y pega la clave y la dirección de tu VPN
docker compose -f docker-compose.full.yml -f docker-compose.vpn.example.yml --env-file docker.env up -d --build
```

Comprobar que sale por la VPN y que no hay reserva directa:

```powershell
docker compose -f docker-compose.full.yml -f docker-compose.vpn.example.yml --env-file docker.env exec vpn wget -qO- https://ipinfo.io/ip   # la IP de la VPN
(Invoke-RestMethod https://ipinfo.io/ip)                                                                                                # la tuya: debe ser distinta
docker compose -f docker-compose.full.yml -f docker-compose.vpn.example.yml --env-file docker.env stop vpn                              # ahora, en /admin → Feeds → Importar, la comprobación debe FALLAR con «No se pudo usar el proxy de salida»
docker compose -f docker-compose.full.yml -f docker-compose.vpn.example.yml --env-file docker.env start vpn
```
