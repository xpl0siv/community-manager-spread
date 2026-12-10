import { z } from "zod";
import { EditorialMode } from "@cms/contracts";

const Schema = z
  .object({
    APP_ENV: z.enum(["development", "production", "test"]).default("production"),
    API_HOST: z.string().default("127.0.0.1"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3100),
    API_KEY: z.string().min(32, "API_KEY debe tener al menos 32 caracteres"),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    DATA_ROOT: z.string().min(1),
    OLLAMA_BASE_URL: z.string().url().default("http://127.0.0.1:11434"),
    OLLAMA_MODEL: z.string().default(""),
    /** Ventana de contexto pedida a Ollama (por defecto Ollama usa 4096 y truncaría artículos largos). */
    OLLAMA_NUM_CTX: z.coerce.number().int().min(2048).max(131072).default(12288),
    /** Dialecto del modelo local: ollama (por defecto, /api/chat) u openai (llama-server de llama.cpp, /v1/chat/completions). Con openai, OLLAMA_BASE_URL apunta al llama-server. */
    LLM_API: z.enum(["ollama", "openai"]).default("ollama"),
    /** Clave del endpoint openai (p. ej. la API key del servidor de Strata en el puerto 18500). Vacío = sin cabecera de autorización. */
    LLM_API_KEY: z.string().default(""),
    /** Embeddings (BGE-M3) para relevancia de fuentes, cifras equivalentes y forma/icono por significado. Vacío = desactivado (se usan las heurísticas). */
    EMBED_URL: z.string().default(""),
    EMBED_MODEL: z.string().default("bge-m3"),
    EMBED_API: z.enum(["ollama", "openai"]).default("ollama"),
    /** Ollama: calcular los embeddings en CPU para no quitar GPU al LLM. */
    EMBED_CPU: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Modelos con razonamiento («thinking»): off = envía think:false (recomendado para JSON y guiones cortos), on = lo activa, auto = no toca nada. */
    OLLAMA_THINK: z.enum(["auto", "on", "off"]).default("auto"),
    /** "fast" (por defecto): el modelo solo escribe el guion y el código calcula título, cifras, escenas, etc. (≈ 10× más rápido). "full": el modelo propone también escenas, cifras y dirección de arte. */
    AI_MODE: z.enum(["fast", "full"]).default("fast"),
    /** Permitir un Ollama que no sea local/privado. Requiere consentimiento explícito. */
    ALLOW_REMOTE_OLLAMA: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /** Buscar fotos libres en Openverse (solo se envían palabras clave genéricas, nunca el texto de la noticia). */
    IMAGES_ENABLED: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Licencias aceptadas: cc0, pdm (sin atribución) y/o by (con crédito en pantalla). */
    IMAGE_LICENSES: z
      .string()
      .default("cc0,pdm")
      .transform((v) =>
        v
          .split(",")
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean)
      )
      .pipe(z.array(z.enum(["cc0", "pdm", "by"]))),
    TTS_PROVIDER: z.literal("edge").default("edge"),
    TTS_COMMAND: z.string().default("edge-tts"),
    /** Pedir tiempos por palabra a Edge TTS (subtítulos con palabra activa). Necesita Python con edge_tts; si no, se usan los de frase. */
    TTS_WORDS: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Intérprete de Python con edge_tts (vacío = autodetectar: py -3 / python / python3). */
    TTS_PYTHON: z.string().default(""),
    TTS_VOICE: z.string().default(""),
    /** Velocidad y tono de la voz (Edge TTS): «+5%» / «-3%» y «+2Hz» / «-3Hz». Pruébalos con `npm run cms -- tts:samples`. */
    TTS_RATE: z
      .string()
      .regex(/^[+-]\d{1,2}%$/, "formato +5% o -5%")
      .default("+17%"),
    TTS_PITCH: z
      .string()
      .regex(/^[+-]\d{1,2}Hz$/, "formato +2Hz o -2Hz")
      .default("+0Hz"),
    /** "local" usa la versión fijada de HyperFrames instalada en node_modules. */
    HYPERFRAMES_CLI: z.string().default("local"),
    FFMPEG_PATH: z.string().default("ffmpeg"),
    FFPROBE_PATH: z.string().default("ffprobe"),
    /** Chrome en paralelo dentro de un render ("auto" = según núcleos). */
    RENDER_WORKERS: z
      .string()
      .regex(/^(auto|[1-9]\d?)$/, "auto o un número")
      .default("auto"),
    /** draft = la más rápida (visualmente casi idéntica: SSIM 0,99); looks = más pesada; delivery = máxima. */
    RENDER_QUALITY: z.enum(["draft", "looks", "delivery"]).default("draft"),
    RENDER_FPS: z.coerce.number().int().min(12).max(60).default(24),
    /** Codificación por GPU (NVENC). Experimental. */
    RENDER_GPU: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /** GPU para el propio Chrome: auto (detecta), true o false. */
    RENDER_BROWSER_GPU: z.enum(["auto", "true", "false"]).default("auto"),
    /** Captura rápida experimental de HyperFrames (solo con GPU real; mídelo con render:bench). */
    RENDER_FAST_CAPTURE: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /** auto = motor nativo (Rust) si el binario está disponible y, si falla, HyperFrames; native = solo nativo; hyperframes = solo HyperFrames. */
    RENDER_ENGINE: z.enum(["auto", "native", "hyperframes"]).default("auto"),
    /** HyperFrames con escenas recreadas por el LLM (SVG saneado). Apagado = HyperFrames usa las mismas plantillas que el nativo. */
    HYPERFRAMES_ART: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Escenas que dibuja el LLM por vídeo (cada una es una llamada al modelo). */
    HYPERFRAMES_ART_MAX: z.coerce.number().int().min(1).max(8).default(6),
    /** Codificador de vídeo del motor nativo: x264 (CPU) o nvenc (GPU NVIDIA). */
    RENDER_NATIVE_ENCODER: z.enum(["x264", "nvenc"]).default("x264"),
    /** Aceleración en GPU del motor nativo (hoy: el efecto «parallax»; Vulkan/DirectX 12). Si no hay GPU utilizable se sigue en CPU. Comprueba con `cms-render --gpu-selftest`. */
    RENDER_NATIVE_GPU: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /** GIPHY (guinda opcional): apagado por defecto. Solo con el motor nativo. El vídeo sigue pasando por aprobación humana. */
    /** Idioma de las publicaciones (ISO 639-1). Si la fuente está en otro idioma, Ollama traduce el guion a este. */
    CONTENT_LANGUAGE: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z]{2}$/, "CONTENT_LANGUAGE debe ser un código ISO 639-1 de 2 letras (es, en, ca, fr…)")
      .default("es"),
    /** Búsqueda web del guionista (SearXNG interno). Apagada = el guionista solo usa lo que da la persona. */
    WEB_SEARCH: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    SEARXNG_URL: z.string().default("http://searxng:8080"),
    PIXABAY_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    PIXABAY_API_KEY: z.string().default(""),
    /** Gráficos de precios REALES en los vídeos de bolsa/cripto: el instrumento se infiere de la noticia (catálogo cerrado) y la serie se descarga (Binance sin clave; acciones con TWELVEDATA_API_KEY gratuita). */
    MARKET_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    TWELVEDATA_API_KEY: z.string().default(""),
    /** Marcador real de partidos (TheSportsDB) en noticias deportivas con dos clubes del catálogo. La clave de pruebas «123» sirve; con la tuya (premium) hay más cobertura. */
    SPORTS_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    SPORTSDB_API_KEY: z.string().default("123"),
    /** Barras de indicadores reales (paro, inflación, PIB) del país de la noticia: Eurostat para la UE y Banco Mundial para el resto; sin clave. */
    INDICATORS_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Mapa de terremotos reales (USGS) en noticias de mundo/ciencia sobre un sismo; sin clave. */
    QUAKES_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Mapa de localización cuando la noticia nombra una ciudad, región o país (sin red: contorno Natural Earth incluido). Prioridad más baja entre las escenas de datos. */
    MAP_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /**
     * Lugares FUERA del catálogo localizados con OpenStreetMap (Nominatim): sale a un servicio ajeno, por eso va apagado. Respeta su
     * política (≤ 1 petición/s, caché en disco, máx. 2 nombres por vídeo) y añade «© OpenStreetMap contributors» al mapa.
     */
    MAP_GEOCODE: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /** API compatible con Nominatim (p. ej. una instancia propia). */
    MAP_GEOCODE_URL: z.string().url().default("https://nominatim.openstreetmap.org/search"),
    /** Proxy HTTP de salida (p. ej. el de un contenedor VPN) para TODO lo que se descarga de URLs ajenas: feeds, noticias e imágenes. Vacío = conexión directa. */
    EGRESS_PROXY_URL: z
      .string()
      .default("")
      .refine((v) => v === "" || /^http:\/\/[^\s/]+(:\d+)?\/?$/.test(v), "debe ser http://[usuario:clave@]host:puerto"),
    /** Identificación (User-Agent) para URLs ajenas; vacío = una neutra, sin enlace al repositorio ni a tu usuario. */
    OUTBOUND_USER_AGENT: z.string().max(200).default(""),
    /** Tope de peticiones salientes a URLs ajenas por hora y proceso. */
    EGRESS_MAX_PER_HOUR: z.coerce.number().int().min(10).max(100000).default(1500),
    /** Tope de servidores distintos contactados por hora y proceso. */
    EGRESS_MAX_NEW_HOSTS_PER_HOUR: z.coerce.number().int().min(5).max(100000).default(400),
    /** «Parallax» en las fotos de fondo de TODOS los vídeos nuevos (se puede cambiar por vídeo en el panel). Requiere `npm run parallax:setup`. */
    PARALLAX_DEFAULT: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /** Modelo de profundidad ONNX (Depth Anything V2 Small). Vacío = `<DATA_ROOT>/models/depth-anything-v2-small-q4f16.onnx`. */
    PARALLAX_MODEL: z.string().default(""),
    /** Nombre del canal para el aviso del cierre del formato de bolsa («¿Por Qué Cae? · No es asesoramiento financiero»). Vacío = solo el aviso. */
    CHANNEL_BRAND: z.string().trim().max(60).default(""),
    /** Barra de progreso arriba del vídeo, con el color principal de la paleta. */
    PROGRESS_BAR: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** El camarógrafo: plano, ángulo y movimiento de cámara por escena (solo transformaciones del grupo: ≈ +2 % a +6 % de render según el vídeo). */
    RENDER_CAMERA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Transiciones especiales entre escenas que elige el camarógrafo (mosaico, desenfoque, fundido en negro/blanco, quemar, bandas); necesita RENDER_CAMERA. */
    RENDER_TRANSITIONS: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Apertura «épica»: la miniatura (la elegida en el panel, o una portada compuesta al vuelo) es el primer fotograma y la cámara la atraviesa hacia el titular. Solo motor nativo. */
    RENDER_OPENER: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Grano fino sobre el fondo y las escenas (textura). Cuesta ≈ 1,3 ms por fotograma (≈ +2 %): `false` lo quita. */
    RENDER_GRAIN: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Logotipo pequeño como marca de propiedad en los vídeos y las portadas. `WATERMARK_PATH`: PNG propio con transparencia (por defecto, el logotipo del proyecto). */
    WATERMARK: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    WATERMARK_PATH: z.string().default(""),
    /** Tarjeta del tiempo o de la calidad del aire (Open-Meteo, sin clave) en noticias locales con ciudad conocida. */
    LOCAL_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Tarjeta «dato contrastado» (Wikipedia, sin clave) en noticias de categoría «otras» que nombran una entidad conocida. */
    FACTS_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Ventana de código con un bloque REAL de la documentación oficial (llms.txt) de la herramienta que el guion nombra (Vue, React, Vite, Node.js, Bun). */
    CODE_DOCS: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Ficha de artista (MusicBrainz, sin clave) en noticias de cultura con un artista reconocido. */
    CULTURE_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Ficha de persona (cargo y partido, Wikidata, sin clave) en noticias de política con un político reconocido. */
    POLITICS_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Gráfico de descargas reales (npm, sin clave) en noticias de tecnología sobre un paquete conocido. */
    TECH_DATA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Cada cuántos minutos el worker pide a las redes las métricas de audiencia (vistas, tiempo medio, curva de retención). 0 = nunca. */
    METRICS_INTERVAL_MIN: z.coerce.number().int().min(0).max(10080).default(360),
    /** Clips de vídeo ilustrativos (Pixabay con clave; NASA sin clave para ciencia/espacio) en lugar del icono de una escena «hero». */
    CLIPS_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    GIPHY_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    GIPHY_API_KEY: z.string().default(""),
    GIPHY_KIND: z.enum(["stickers", "gifs"]).default("stickers"),
    GIPHY_RATING: z.enum(["g", "pg"]).default("g"),
    /** Recursos de retención del motor nativo (gancho inicial, zoom punch, efectos de sonido, tarjeta final con pregunta). */
    VIRAL_HOOK: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    VIRAL_PUNCH: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    VIRAL_SFX: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    VIRAL_CTA: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    /** Límite de noticias aceptadas por hora en POST /v1/articles (protege a Ollama y a la cola de un RSS desbocado; 0 = sin límite). */
    INGEST_MAX_PER_HOUR: z.coerce.number().int().min(0).default(120),
    /** Trabajos de render en marcha a la vez: la voz y los recursos del siguiente se preparan mientras se renderiza el anterior (el dibujo y la codificación van de uno en uno). */
    RENDER_CONCURRENCY: z.coerce.number().int().min(1).default(2),
    /** Partes en que se divide la voz para sintetizarlas a la vez (1 = una sola petición). Solo guiones largos (≥ 110 palabras con 2 partes). */
    TTS_PARALLEL: z.coerce.number().int().min(1).max(6).default(3),
    EDITORIAL_MODE: EditorialMode.default("review_all"),
    STORAGE_PROVIDER: z.literal("local").default("local"),
    CREDENTIALS_ENCRYPTION_KEY: z.string().default(""),
    /** Base de la URL de redirección OAuth («Conectar con…»). Vacío = http://127.0.0.1:API_PORT. Debe ser la que registras en la consola de cada red. */
    OAUTH_REDIRECT_BASE: z.string().default(""),
    /** Página https estática que reenvía el código a la API local (para redes que no aceptan http://127.0.0.1, p. ej. TikTok Web). */
    OAUTH_RELAY_URL: z.string().default(""),
    OAUTH_RELAY_PLATFORMS: z.string().default("tiktok"),
    /** Tipo de app en la consola de TikTok: «web» (Redirect URI https → relé) o «desktop» (acepta http://127.0.0.1:PUERTO/…, sin relé). Solo cambia los avisos del panel. */
    TIKTOK_APP_TYPE: z.enum(["web", "desktop"]).default("web"),
    /** Permisos (scopes) que se piden a TikTok, separados por coma. TikTok responde «scope» si la app no tiene habilitado alguno (p. ej. video.publish sin el producto Content Posting API). */
    TIKTOK_SCOPES: z
      .string()
      .default("user.info.basic,video.publish")
      .refine(
        (v) => /^[a-z][a-z.]*(,[a-z][a-z.]*)*$/.test(v),
        "lista de scopes separados por coma, p. ej. user.info.basic,video.publish"
      ),
    /** Almacén S3/R2 opcional: solo para plataformas que exigen una URL pública del vídeo (Instagram). El vídeo se borra tras publicar. */
    S3_ENDPOINT: z.string().default(""),
    S3_REGION: z.string().default("auto"),
    S3_BUCKET: z.string().default(""),
    S3_ACCESS_KEY_ID: z.string().default(""),
    S3_SECRET_ACCESS_KEY: z.string().default(""),
    S3_VIRTUAL_HOST: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true")
  })
  .transform((c) => ({
    ...c,
    // Los .env vacíos (p. ej. FFMPEG_PATH=) deben caer en el valor por defecto.
    FFMPEG_PATH: c.FFMPEG_PATH || "ffmpeg",
    FFPROBE_PATH: c.FFPROBE_PATH || "ffprobe"
  }));
export type Config = z.infer<typeof Schema>;

/** Trata las cadenas vacías como "no definido" para que apliquen los valores por defecto. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (v !== undefined && v !== "") clean[k] = v;
  const r = Schema.safeParse(clean);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Configuración inválida: ${msg}`);
  }
  return r.data;
}

/** Carga `.env` (si existe) sin sobrescribir variables ya definidas en el entorno. */
export function loadDotEnv(file = ".env"): void {
  try {
    process.loadEnvFile(file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
}
