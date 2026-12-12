/** Texto de ayuda de `cms help` (y de un comando desconocido). */
export const HELP = `cms <comando>
  setup:tts [--yes]                  Instala Edge TTS (pip --user) y lo registra en .env
  init [--data-root RUTA] [--force]  Crea .env con secretos generados (no sobrescribe si existe)
  migrate                            Aplica migraciones pendientes
  doctor                             Diagnóstico completo (solo lectura)
  accounts:add-telegram --label L --chat-id ID [--skip-verify]
                                     Token por TELEGRAM_BOT_TOKEN o prompt (nunca por argumento)
  accounts:add <plataforma> --label L [--<campo> V ...]
                                     youtube|facebook|instagram|tiktok|linkedin|x|telegram. Los secretos se piden por
                                     prompt (o variable CMS_<CAMPO>, p. ej. CMS_REFRESHTOKEN); la cuenta nace DESACTIVADA
  accounts:verify <id>               Comprueba la cuenta (solo lectura, no publica nada)
  accounts:enable <id> | accounts:disable <id>
  publications:reconcile <id>        Reconcilia un trabajo UNKNOWN con la pista guardada (lo ejecuta el worker)
  accounts:list                      Lista cuentas (sin credenciales)
  demo:article                       Inserta una noticia de ejemplo
  review:list                        Noticias pendientes de aprobación
  review:approve <id> | review:reject <id>   Aprobar/rechazar el GUION (antes de generar el vídeo)
  video:list                         Vídeos generados pendientes de aprobación (antes de publicar)
  video:approve <id> | video:reject <id>   Aprobar el VÍDEO (encola la publicación) o rechazarlo
  render:bench                       Prueba varias configuraciones de render en este equipo y recomienda la más rápida
  dev [--demo] [--verbose]           Todo en UNA pantalla fija: API + workers + flujo SPREAD (n noticia real, f catálogo, d demo)
  article:add <url> | --title T --text "..." [--url U] | --file ruta.txt [--title T]
                                     Añade una noticia real (descarga y lee la URL, o usa tu texto)
  news:search "tema" | news:feed <url-rss>   Lista titulares (con resumen) de un tema o de un feed RSS/Atom
  feeds:groups | feeds:list [--group Spain|Science] [--category economy] [--lang es] [--q texto] [--all]
                                     Catálogo de ≈ 830 feeds RSS (awesome-rss-feeds, CC0) por país, tema, categoría e idioma
  n8n:init                           Crea n8n/.env con una clave de cifrado generada para el n8n propio (Docker) de Media Factory
  feeds:import-atlas [--dry-run] | feeds:sources   Importa (opcional, uso personal) el directorio Atlas Feed y muestra los catálogos cargados
  feeds:subscribe [filtros] [--report informe.json --grade A|B|C] [--limit 50] [--max-items 3] [--replace] | feeds:subscribe <id…> | feeds:subscriptions | feeds:unsubscribe <id…>|--all
                                     Elige qué feeds sondea el workflow de n8n (se guardan en la base de datos)
  feeds:check [mismos filtros] [--limit 40|all] [--deep] [--out informe.json]   Comprueba cuáles responden hoy, cuántos traen texto completo y cuán recientes son (nota A/B/C/X)
  feeds:export [mismos filtros] [--out feeds.opml]   Exporta la selección como OPML (n8n, lectores RSS…)
  ai:test | tts:test | render:test   Prueba cada pieza por separado (Ollama real / Edge TTS real / HyperFrames+FFmpeg), sin BD
  tts:samples [voz…] [--rate +5%] [--pitch -2Hz]   Genera un mp3 con cada voz (por defecto, las de España) en DATA_ROOT/tts-samples para escucharlas y elegir TTS_VOICE, TTS_RATE y TTS_PITCH
  giphy:test ["<palabra>"]            Comprueba GIPHY_API_KEY (una llamada; límite 100/hora) y descarga un sticker de prueba
  images:test "<búsqueda>"           Comprueba la búsqueda de fotos libres (licencias de IMAGE_LICENSES)`;
