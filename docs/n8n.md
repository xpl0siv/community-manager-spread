# n8n + feeds RSS → vídeos

```
catálogo de feeds ──(feeds:subscribe)──▶ suscripciones (PostgreSQL)
                                              │ GET /v1/feeds/subscriptions
n8n (Docker propio) ── cada 15 min ──▶ lee cada RSS ──▶ normaliza y limita ──▶ POST /v1/articles ──▶ Media Factory
                                                                                    │ Ollama (modo rápido) → voz → cms-render (Rust) → aprobación → redes
```

n8n **solo orquesta metadatos** (título, enlace, texto del feed). El vídeo nunca pasa por n8n: el render (`cms-render`), Ollama y la voz corren en tu equipo.

## Dos formas de usarlo

**A) n8n propio de Media Factory en Docker (recomendado)** — aislado de cualquier n8n que ya tengas (otro puerto, volumen y clave):

```powershell
npm run cms -- n8n:init                       # crea n8n/.env con una clave de cifrado generada
cd n8n ; docker compose up -d
docker compose run --rm n8n import:workflow --input=/import/media-factory-feeds.json
# abre http://127.0.0.1:5679 → crea el usuario propietario
#   Credentials → Header Auth llamada «Media Factory API key» (Name: x-api-key, Value: tu API_KEY del .env)
npm run cms -- feeds:subscribe --group Spain --limit 10 --max-items 2    # qué feeds sondea el workflow
# en n8n: abre el workflow → «Disparo manual» para probarlo → actívalo
```

**B) Tu n8n existente** (no se modifica ni se reinstala): importa `n8n/workflows/media-factory-feeds.json` (o la plantilla de un solo feed `rss-to-media-factory.json`), crea la credencial igual y, en el nodo *Configuración*, pon la URL de Media Factory (`http://host.docker.internal:3100` desde Docker, `http://127.0.0.1:3100` si n8n corre en el equipo).

## Qué hace el workflow

1. **Cada 15 minutos** (o a mano con *Disparo manual*) lee `GET /v1/feeds/subscriptions` (los feeds que elegiste con `feeds:subscribe`).
2. Un elemento por feed → nodo **RSS**. Si un feed falla, sigue con los demás (`continueRegularOutput`).
3. **Normalizar y limitar**: usa el texto completo del feed si lo trae (`content:encoded`), el idioma del feed, solo entradas de las últimas 72 h, descarta las que no tienen material (< 40 caracteres) y se queda con las `maxItems` más recientes por feed (así la primera ejecución no importa el histórico).
4. **POST /v1/articles**: la API quita el HTML, deduplica por `(feed, guid/enlace)` y aplica el límite `INGEST_MAX_PER_HOUR` (429 si se supera; n8n reintenta).
5. **Resumen** de la ejecución (aceptadas, duplicadas, rechazadas).

Con `EDITORIAL_MODE=review_all` cada noticia espera tu aprobación del guion y del vídeo (panel `/admin` o `dev.ps1`).

## Elegir los feeds

El catálogo (≈ 830 feeds, CC0, más Atlas Feed si lo importas) se explora con `feeds:groups`, `feeds:list`, `feeds:check` y `feeds:subscribe` (ver [FEEDS.md](FEEDS.md)). Las suscripciones viven en la base de datos y la API (`GET/PUT /v1/feeds/subscriptions`, `GET /v1/feeds/catalog`) las expone; cambiarlas no obliga a tocar el workflow.

## Seguridad (léelo)

- La API **escucha solo en 127.0.0.1**. Para que un contenedor llegue a ella en Windows hace falta `API_HOST=0.0.0.0` en el `.env`; hazlo **solo** si n8n corre en Docker y limita el puerto 3100 a la red de Docker con una regla de Windows Defender Firewall (entrante, TCP 3100, ámbito remoto: la subred de Docker Desktop, p. ej. `172.16.0.0/12` y `192.168.65.0/24`, perfil Privado). Cada petición exige `x-api-key`.
- La clave de la API vive en una **credencial de n8n** (cifrada con `N8N_ENCRYPTION_KEY`), nunca en el JSON del workflow. `n8n/.env` está en `.gitignore`.
- El contenedor: solo `127.0.0.1:5679`, `no-new-privileges`, telemetría apagada, **sin nodos de ejecutar comandos, SSH ni ficheros** (`NODES_EXCLUDE`), historial de ejecuciones limitado a 7 días.
- Las URL de los feeds se validan (nada de IP, `localhost`, `*.internal`, credenciales ni puertos raros) al suscribirse y al importar catálogos de terceros, para que n8n no pueda usarse para llegar a tu red interna.
- El contenido de los feeds es **dato no confiable**: se convierte a texto plano y el pipeline nunca lo trata como instrucciones; todo lo que sale en el vídeo debe figurar literalmente en la fuente.
- Usa solo fuentes cuyo contenido puedas reutilizar y respeta su `robots`/términos; muchos feeds solo dan titular + resumen (fuente limitada → revisión humana obligatoria).

## Estado

El workflow, el Docker y los endpoints están probados con simulaciones (estructura del JSON, el código de *Normalizar y limitar* ejecutado con entradas simuladas, la API con PostgreSQL real). **No se ha ejecutado contra un n8n real ni se ha levantado el contenedor** (ver V-078 en [VERIFIED.md](VERIFIED.md)); los tipos y versiones de los nodos son los de n8n 1.x y pueden requerir ajustes menores al importarlo.

## Todo en 1 (un solo `docker compose`)

`docker-compose.full.yml` levanta PostgreSQL, Redis, la API (`/admin`), los workers (cms-render nativo, FFmpeg, Edge TTS) y n8n con el workflow ya importado:

```powershell
# 1) crea docker.env con API_KEY, POSTGRES_PASSWORD, N8N_ENCRYPTION_KEY (64 hex) y CREDENTIALS_ENCRYPTION_KEY (32 bytes en base64)
$g={ $b=New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b|%{$_.ToString("x2")}) -join "" }; $c={ $b=New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b) }; (Get-Content docker.env.example) -replace "^API_KEY=.*","API_KEY=$(& $g)" -replace "^POSTGRES_PASSWORD=.*","POSTGRES_PASSWORD=$(& $g)" -replace "^N8N_ENCRYPTION_KEY=.*","N8N_ENCRYPTION_KEY=$(& $g)" -replace "^CREDENTIALS_ENCRYPTION_KEY=.*","CREDENTIALS_ENCRYPTION_KEY=$(& $c)" | Set-Content docker.env -Encoding ASCII
# 2) levanta todo
docker compose -f docker-compose.full.yml --env-file docker.env up -d --build
docker compose -f docker-compose.full.yml --env-file docker.env --profile import run --rm n8n-import
```

- **Ejecuta el paso 1 solo una vez**: regenerar `docker.env` cambia `POSTGRES_PASSWORD` y `N8N_ENCRYPTION_KEY`, y con los volúmenes ya creados Postgres no aceptaría la nueva clave ni n8n podría leer sus datos cifrados. La `API_KEY` es la que pide `/admin` (`Select-String '^API_KEY=' docker.env`). Opcional: edita `docker.env` para el modelo, `CONTENT_LANGUAGE` o las claves de Pixabay/GIPHY.
- **Si ya tenías `docker.env`** (de antes de «Conectar cuentas»): el compose ahora EXIGE `CREDENTIALS_ENCRYPTION_KEY` (cifra los tokens de las redes). Añádela sin tocar lo demás, una sola vez: `$b=New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Add-Content docker.env "CREDENTIALS_ENCRYPTION_KEY=$([Convert]::ToBase64String($b))"`. Guarda una copia: si la pierdes, hay que reconectar las cuentas. Opcional: `OAUTH_REDIRECT_BASE` (por defecto `http://127.0.0.1:3100`).
- Ollama sigue en tu equipo (usa tu GPU): `OLLAMA_BASE_URL=http://host.docker.internal:11434`. Con `--profile ollama` se añade uno en Docker.
- Solo `127.0.0.1:3100` (panel/API) y `127.0.0.1:5679` (n8n) quedan publicados; contenedores sin privilegios (`cap_drop ALL`, `no-new-privileges`, sistema de ficheros de solo lectura).
- El workflow se importa apuntando a `http://api:3100` (red interna). Crea en n8n la credencial «Media Factory API key» como en la opción A.
- **Estado: NO ejecutado** (ver V-085 en [VERIFIED.md](VERIFIED.md)): este entorno no tiene Docker.

## Solución de problemas: «InvalidCredentialError: Node "Leer suscripciones" uses invalid credential»

El workflow se entrega **sin** credencial asignada (la clave nunca va en el JSON) y n8n no la enlaza solo al importar. Dos formas de arreglarlo:

- **A mano (cualquier n8n):** *Credentials → Create* → tipo **Header Auth**, nombre «Media Factory API key», *Name* `x-api-key`, *Value* tu `API_KEY`. Abre el workflow, haz doble clic en los nodos **Leer suscripciones** y **Enviar a Media Factory**, elige esa credencial en *Credential for Header Auth* y guarda (Ctrl+S). Después, *Disparo manual*.
- **Automático (todo en 1):** `docker compose -f docker-compose.full.yml --env-file docker.env --profile import run --rm n8n-import` crea la credencial con tu `API_KEY` y enlaza los dos nodos. Si ya habías importado el workflow, **bórralo en n8n antes** (si no, quedaría duplicado) y vuelve a lanzar ese comando. Estado: NO probado en un n8n real (V-096).

## «unauthorized» y «no trae mis suscripciones» (n8n o el puerto 3100)

- **`{"error":"unauthorized"}` al abrir `http://127.0.0.1:3100/v1/...` en el navegador es normal**: el navegador no envía la cabecera `x-api-key`. Las páginas (`/admin`) sí funcionan, porque piden la clave al entrar. Para comprobar la API:
  ```powershell
  $k = (Select-String '^API_KEY=' docker.env).Line.Split('=',2)[1]          # con .env: usa .env
  Invoke-RestMethod http://127.0.0.1:3100/v1/feeds/subscriptions -Headers @{ 'x-api-key' = $k }
  ```
  Si **esto** da 401, la clave no coincide: la API del contenedor usa la de `docker.env`; `dev.ps1` y la CLI usan la de `.env`. Dentro de n8n el 401 significa que la credencial «Media Factory API key» tiene otro valor.
- **Las suscripciones viven en la base de datos de cada API.** Si las creaste con `feeds:subscribe` (o desde `dev`) en tu equipo, están en la base de datos de `.env`; la API del contenedor tiene la suya, **vacía**. Suscribe en la que use n8n: en `/admin → Feeds` del contenedor (puerto 3100, clave de `docker.env`), o con
  `docker compose -f docker-compose.full.yml --env-file docker.env run --rm api node --import tsx apps/cli/src/main.ts feeds:subscribe --grade B --group Spain --limit 20`.

## Actualizar el stack Docker tras un `git pull`

El panel `/admin`, la API y los workers van **dentro de la imagen**: si haces `git pull` pero no reconstruyes, el contenedor sigue con la versión antigua. Para actualizar (los datos se conservan):

```powershell
git pull
docker compose -f docker-compose.full.yml --env-file docker.env up -d --build
```
Para comprobar qué versión sirve cada servidor, mira la **huella del panel** en la cabecera de `/admin` («panel a1b2c3d»): si no cambia tras reconstruir, estás viendo otro servidor (p. ej. el de `dev.ps1` en el mismo puerto). Con la última versión, la primera pestaña es **Revisión**: una cola inmersiva donde apruebas guiones (→ render) y vídeos (→ publicación en las redes que marques), con atajos de teclado.

## Bot de Telegram: autonomía con aprobación humana (`telegram-video-bot.json`)

```
Telegram (tú) ── idea o guion ──┐
n8n · cada día 08:41 ── 3 noticias de tus feeds ─┤─▶ LLM del VPS (guion con las reglas del proyecto) ─▶ POST /v1/auto/videos
                                                 │      (un guion completo tuyo se usa TAL CUAL, sin LLM)
                                                 └─▶ Media Factory: análisis literal → voz → cms-render → revisión del montaje
n8n · cada minuto ── GET /v1/auto/pending ──▶ Telegram: el vídeo + [✅ Aceptar y publicar] [🔁 Cambiar] [🗑 Descartar]
   ✅ → publica en tus cuentas vinculadas (las activadas) · 🗑 → descartado
   🔁 → responde al vídeo con el cambio («más corto», «empieza por la cifra») → el LLM lo reescribe → se analiza y monta de nuevo
```

- **Quién escribe el guion:** el LLM de n8n (más limitado, en un VPS; cualquier API compatible con OpenAI: Ollama, vLLM, OpenRouter…). Las **reglas** del guionista (longitud, gancho, frases cortas, nada de datos inventados, nunca «compra/vende», pregunta final) viven en el proyecto: n8n las pide a `GET /v1/auto/prompt?kind=idea|news|rewrite|fix`, así que mejoran sin tocar el workflow. Si escribes tú el guion completo (≥ 40 palabras con frases), va directo.
- **Revisión del guion antes del vídeo:** `POST /v1/auto/videos` limpia lo típico de un LLM (etiquetas «Guion:», markdown) y rechaza con 422 lo grave (vacío, demasiado largo, recomendaciones de compra/venta, enlaces); el workflow pide **una** corrección al LLM con los motivos y reenvía. Lo leve (sin pregunta final, frases largas) vuelve como aviso en Telegram.
- **Aprobación:** el guion se aprueba solo (lo escribió el LLM de n8n o tú); la aprobación humana es la del **vídeo**, en Telegram. En el mensaje van el guion y los avisos de la revisión del montaje (`lintVideo`: escenas que no se leen, tramos sin cambios, subtítulos rápidos…).
- **Cambiar** con un guion nuevo **rehace el análisis** desde cero (cifras, escenas, lugar): nada del guion anterior puede quedarse en pantalla.
- **Propuestas diarias:** `GET /v1/auto/ideas?n=3` da noticias recientes (36 h) de tus feeds, una por dominio y sin repetir las ya usadas; el LLM escribe el guion de cada una con sus cifras exactas.

### Puesta en marcha

1. Importa `n8n/workflows/telegram-video-bot.json` (con el «todo en 1», el perfil `import` ya lo importa y enlaza la credencial de la API).
2. Credenciales en n8n: **Media Factory API key** (Header Auth `x-api-key`), **LLM key** (Header Auth `Authorization` = `Bearer <clave>`; con Ollama sin clave pon cualquier valor) y **Telegram bot** (token de @BotFather).
3. Nodo **Configuración**: `apiBase` (URL de la API vista desde n8n), `llmUrl` (p. ej. `http://127.0.0.1:11434/v1/chat/completions`), `llmModel`, `dailyCount` y **`ownerChat`**: el id de TU chat con el bot. **Vacío = el bot no atiende a nadie**; cualquier otro chat se ignora.
4. Activa el workflow. El disparador de Telegram necesita que n8n sea accesible por **HTTPS** (webhook): en un VPS, detrás de un proxy con certificado.

### Seguridad

- Solo el chat del propietario manda: ideas, cambios y botones de otros chats se ignoran. Los botones solo aceptan `acc|reg|dis:<uuid>`.
- El texto que mandas y las noticias son **datos** para el LLM (los prompts lo dicen); el cambio pedido viaja marcado como dato, no como órdenes.
- Las claves (API, LLM, bot) viven en credenciales cifradas de n8n, nunca en el JSON. El vídeo se descarga con una URL firmada que caduca a los 10 minutos.
- Si n8n está en un VPS y la API en tu equipo: no abras el puerto 3100 a Internet; usa un túnel privado (WireGuard/Tailscale) o pon todo en el VPS.

### Estado

Probado con simulaciones: la API con PostgreSQL real (creación literal, aprobación automática del guion, pendientes con URL firmada, decisiones y regeneración con guion nuevo), el worker de extremo a extremo y el **código real** de los nodos del workflow con entradas simuladas de Telegram y del LLM (formatos OpenAI y Ollama). **No se ha ejecutado contra un n8n real ni un bot de Telegram real** (V-218): los parámetros de los nodos de Telegram y Switch son los de n8n 1.x y pueden requerir algún ajuste menor al importarlo.

### HTTPS local autofirmado

`docker-compose.full.yml` incluye el servicio `https` (Caddy, CA interna): n8n en `https://localhost:18443` y el panel/API en `https://localhost:8444`, solo en loopback. El navegador avisará hasta que confíes en la CA (`docker compose -f docker-compose.full.yml cp https:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt` y la instalas en tu equipo). Los puertos http 3100 y 5679 siguen funcionando.

**Límite:** Telegram solo llama a webhooks cuyo certificado conozca (uno público o uno autofirmado **subido** con `setWebhook`), y el disparador de n8n no lo sube. Un HTTPS autofirmado local protege el acceso a n8n/panel, pero para Telegram en local usa la variante de sondeo (abajo); con webhook, usa un túnel o un VPS con certificado válido.

Para continuar desde otro equipo: [NEXT_STEPS.md](NEXT_STEPS.md).

### Probar en local sin HTTPS (variante `telegram-video-bot-local.json`)

El disparador de Telegram recibe los mensajes por **webhook** y Telegram solo llama a URLs `https`. En un Docker local no hay HTTPS, así que hay una variante que **consulta a Telegram cada 3 s** (`getUpdates`, solo conexiones salientes). Es idéntica al bot normal salvo el disparador. Importa **esta** en local y la normal en el VPS; no actives las dos a la vez con el mismo bot.

- Pon el token del bot en el campo `botToken` del nodo **Configuración** (además de la credencial «Telegram bot», que usan los nodos que envían). Ese campo queda guardado en el workflow dentro de n8n, sin cifrar; en producción usa la variante con webhook.
- Si el bot ya tuvo un webhook configurado, bórralo una vez: `https://api.telegram.org/bot<TOKEN>/deleteWebhook`.
- Alternativa: un túnel HTTPS (`cloudflared tunnel --url http://localhost:5679`) y `WEBHOOK_URL=<esa URL>` en n8n.

### `ownerChat`: tu id de chat

Es el **número** de tu chat con el bot (p. ej. `123456789`), no tu nombre. Con `ownerChat` vacío, escríbele cualquier cosa al bot: te responde con tu id y se lo pones. También acepta `@tu_usuario`, pero un usuario puede cambiar de nombre; el id es más seguro.
