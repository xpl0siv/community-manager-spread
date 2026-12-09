# Siguientes pasos (relevo para continuar en local)

Estado a 9-dic-2026. Rama de trabajo de esta sesión: `ccr-cecd5669-ggosun` (sin PR). Aquí no hay secretos: token del bot, `chat_id`, claves y IP del VPS se definen en tu equipo (`docker.env`, credenciales de n8n), nunca en git.

## Hecho y verificado (ver V-219)
- Telegram real con un bot de pruebas: `getMe`, envío de mensaje, `TelegramPublisher` (`publish` + `deletePublication`) y botones `acc|reg|dis:<uuid>` con `callback_query`.
- Servicio `https` (Caddy, CA interna) en `docker-compose.full.yml`: n8n en `https://localhost:8443`, panel/API en `https://localhost:8444`. **NOT_RUN** (V-220): sin Docker en el sandbox.

## Por hacer, en orden
1. `docker compose -f docker-compose.full.yml --env-file docker.env config` y arrancar; comprobar 8443/8444 y que n8n acepta `N8N_PROXY_HOPS` en la imagen fijada. Registrar el resultado en `docs/VERIFIED.md` (V-220).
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
