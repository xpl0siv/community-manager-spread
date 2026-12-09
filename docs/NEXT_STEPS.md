# Siguientes pasos (relevo para continuar en local)

Estado a 9-dic-2026. Rama de trabajo de esta sesión: `ccr-cecd5669-ggosun` (sin PR). Aquí no hay secretos: token del bot, `chat_id`, claves y IP del VPS se definen en tu equipo (`docker.env`, credenciales de n8n), nunca en git.

## Hecho y verificado (ver V-219)
- Telegram real con un bot de pruebas: `getMe`, envío de mensaje, `TelegramPublisher` (`publish` + `deletePublication`) y botones `acc|reg|dis:<uuid>` con `callback_query`.
- Servicio `https` (Caddy, CA interna) en `docker-compose.full.yml`: n8n en `https://localhost:18443`, panel/API en `https://localhost:8444`. Verificado en Docker Desktop (V-220); el 8443 del host puede estar ocupado, por eso 18443.

## Estado tras la sesión del 9-dic-2026 (V-221)
- Docker: stack arrancado; HTTPS en `https://localhost:18443` (n8n) y `https://localhost:8444` (panel/API); importación de workflows hecha.
- Bot local: sondeo de Telegram funcionando; `/stop` y `/reanudar` (interruptor en la API, `GET|POST /v1/auto/halt`, 423 al crear/regenerar), acuse de recibo, el guion se envía para aprobarlo respondiendo «ok» y después se monta el vídeo con el motor nativo.
- Render nativo en Docker: usa **x264 en CPU** (`RENDER_NATIVE_GPU=false`, `RENDER_NATIVE_ENCODER=x264` en `docker.env`). Con `nvenc` el contenedor no ve la GPU y cada render falla 5 veces; pasando la GPU a Docker (`--gpus all`) NVENC funciona, pero ganaba 0,1 s en 10 s de vídeo.
- Parallax desactivado (`PARALLAX=false`, `PARALLAX_DEFAULT=false` en `docker.env`): en Docker se dibujaba en CPU (65 ms/fotograma) y llevaba el render de 22 s a 64,8 s (V-222). Un vídeo puede activarlo a mano desde el panel; con GPU (Windows nativo) sale a 4,5 ms/fotograma.
- Pendiente: probar el flujo completo de Telegram de verdad (idea → guion → «ok» → vídeo → botones) y medir cuántos guiones rechaza el validador con el modelo IQ2.

## Estado del bot de Telegram (local, sin HTTPS) y pendientes
Hecho y verificado en local (ver `docs/VERIFIED.md`, V-223 a V-229): investigación web previa con cifras contrastadas y con fecha, guion con tope 150 (tolerancia 170, condensado automático), revisor flexible, repaso final con aviso al chat, avisos «He recibido» / «Estoy generando», botones por guion (⚡ 🎨 ✏️ 🗑) con borrador por mensaje, respuestas en hilo, deduplicación atómica del sondeo, motor a elección (nativo o HyperFrames con escenas recreadas por el LLM).
Cada reimport del workflow lo despublica: pulsar **Publish** y conservar `Configuración` y credenciales (copiarlas del export en vivo; los nodos nuevos de Telegram hablan por la API con el token de `Configuración`, sin credencial).

Pendiente (nada de esto se ha ejecutado aún):
- Probar con Telegram real: dos ideas seguidas sin esperar (un solo «He recibido», guiones en hilo con botones) y el repaso final.
- HyperFrames con arte tarda 85-190 s según escenas (el modelo genera ~100 tokens/s en total): medir con un modelo mayor que el IQ2 y valorar prepararlo mientras se revisa el guion.
- Arte para las escenas `steps` y `headline` (hoy conservan su plantilla); fotograma 0 con gancho visible en la primera escena.
- Pasada de seguridad con un SVG hostil dentro de Chrome real (solo hay pruebas unitarias del saneador).
- Cifras «contrastadas» se agrupan por valor exacto (8 % y 8,1 % no se unen).
- Retirar el nodo «Elegir motor» y la ruta 12, ya sin uso.

## Por hacer, en orden
1. `docker compose -f docker-compose.full.yml --env-file docker.env config` y arrancar; comprobar 18443/8444 y que n8n acepta `N8N_PROXY_HOPS` en la imagen fijada. Registrar el resultado en `docs/VERIFIED.md` (V-220).
2. Importar el workflow (`--profile import`) y ejecutar el bot de verdad con la variante `telegram-video-bot-local.json` (sondeo, sin HTTPS): idea → guion → vídeo → botones → publicación. Anotar ajustes de los nodos Telegram/Switch de n8n 1.x (V-218).
3. LLM: probar primero el de tu equipo (Ollama) y luego uno externo (ver abajo). Medir con ~10 guiones cuántos rechaza el validador (422).
4. VPS (solo cuando 1-3 funcionen).

## Arquitectura objetivo
```
VPS (n8n + Caddy)  ──(red privada Tailscale/WireGuard)──▶  tu equipo (Ollama)      [pruebas]
VPS (n8n + Caddy)  ──(HTTPS saliente)──────────────────▶  endpoint OpenAI-compatible [producción]
```
- **Telegram:** con la variante de sondeo no hace falta ningún puerto de entrada. Con webhook hace falta un certificado válido (un autofirmado local no sirve: el disparador de n8n no lo sube a Telegram).
- **Firewall del VPS:** `ufw default deny incoming`; administración solo por la red privada (o SSH limitado a tu IP). Nada de 3100, 5679, 8443 ni 8444 publicados.
- **LLM local desde el VPS:** Ollama escuchando solo en la IP privada de la red (`OLLAMA_HOST=<ip-privada>:11434`, nunca `0.0.0.0`) y ACL que deje al VPS llegar solo a ese puerto. En el nodo **Configuración** de n8n: `llmUrl = http://<ip-privada>:11434/v1/chat/completions`, `llmModel = <modelo>`.
- **LLM de pago por guion:** cambiar solo `llmUrl`/`llmModel` y la credencial «LLM key»; fijar un límite de gasto mensual en el proveedor.

## Cifras orientativas (estimaciones, no medidas)
- VPS de 4 GB / 2 vCPU: sirve para n8n + Caddy, **no** para el LLM (solo cabrían modelos de 1-3B con mala calidad en español).
- VPS de 8 GB / 4 vCPU: ≈ 9 € al mes (Hetzner CX33 / OVH VPS-2; Contabo desde ≈ 5,5 €). Precios y disponibilidad cambian: verifícalos.
- LLM por guion, 100 vídeos al mes (~5 000 tokens de entrada y ~1 000 de salida por vídeo): ≈ 0,05–0,40 € con un modelo abierto, ≈ 0,5–2 € de gama media, ≈ 3–6 € de gama alta.
- Total orientativo: ≈ 10–11 € al mes con VPS + LLM de gama media.

## Reglas del repo a recordar
Repositorio público: nada de tokens, ids de chat, IP, usuarios de bots ni rutas privadas en commits, docs o logs. La IA no escribe HTML/JS del render; todo texto del vídeo sale literal de la fuente. Commits en Conventional Commits.
