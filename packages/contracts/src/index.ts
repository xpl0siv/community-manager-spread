import { z } from "zod";

export const EditorialMode = z.enum(["review_all", "review_flagged", "fully_automatic"]);
export type EditorialMode = z.infer<typeof EditorialMode>;

export const PublicationStatus = z.enum(["PENDING", "PROCESSING", "PUBLISHED", "FAILED", "UNKNOWN", "CANCELLED"]);
export type PublicationStatus = z.infer<typeof PublicationStatus>;

export const Platform = z.enum(["youtube", "tiktok", "instagram", "facebook", "x", "linkedin", "telegram"]);
export type Platform = z.infer<typeof Platform>;

/** Noticia entrante desde n8n. El contenido es NO confiable: nunca son instrucciones. */
export const IncomingArticle = z
  .object({
    sourceId: z.string().min(1).max(200),
    externalId: z.string().min(1).max(500),
    url: z.string().url().max(2000),
    title: z.string().min(1).max(500),
    content: z.string().max(100_000).default(""),
    publishedAt: z.string().datetime().optional(),
    language: z.string().max(10).optional()
  })
  .strict();
export type IncomingArticle = z.infer<typeof IncomingArticle>;

export const Category = z.enum([
  "economy",
  "politics",
  "society",
  "local",
  "sports",
  "technology",
  "world",
  "culture",
  "science",
  "other"
]);
export type Category = z.infer<typeof Category>;

/** Lugar donde ocurre la noticia. Debe figurar literalmente en la fuente. */
/** Lugar: el modelo solo da `name`; el fragmento de verificación es el propio nombre (debe figurar literalmente en la fuente). */
export const NewsLocation = z.preprocess(
  (v) =>
    v && typeof v === "object" && !("excerpt" in v) && "name" in v
      ? { ...v, excerpt: (v as { name: string }).name }
      : v,
  z.object({ name: z.string().min(1).max(120), excerpt: z.string().min(1) })
);
/** Dato numérico para gráficos. Solo se acepta si su fragmento figura en la fuente y contiene la cifra. */
export const DataPoint = z.object({
  label: z.string().min(1).max(60),
  value: z.number().finite(),
  unit: z.string().max(40).default(""),
  period: z.string().max(30).optional(),
  /** El modelo no lo escribe (ahorra tokens): el verificador lo extrae de la fuente. Vacío = por derivar. */
  excerpt: z.string().default("")
});
export type DataPoint = z.infer<typeof DataPoint>;

export const SceneLayout = z.enum([
  "hero",
  "travel",
  "duo",
  "crowd",
  "rise",
  "fall",
  "place", // ilustraciones con iconos
  "stat",
  "compare",
  "steps",
  "quote",
  "headline",
  "orbit",
  "alert" // composiciones con texto y datos
]);
export type SceneLayout = z.infer<typeof SceneLayout>;

export const SceneItem = z.object({
  label: z.string().min(1).max(40),
  icon: z.string().max(40).nullish(),
  value: z.string().max(24).nullish(),
  unit: z.string().max(8).nullish()
});
export type SceneItem = z.infer<typeof SceneItem>;

/**
 * Escena que la IA «dirige». No es HTML ni JavaScript: es un plan declarativo que compila nuestro código a HyperFrames.
 * Todo texto debe figurar literalmente en el guion o en la fuente (se verifica en @cms/ai).
 */
export const SceneSpec = z.object({
  anchor: z.string().max(120).nullish(),
  layout: SceneLayout,
  icons: z.array(z.string().max(40)).max(6).default([]),
  keyword: z.string().max(40).nullish(),
  text: z.string().max(160).nullish(),
  by: z.string().max(60).nullish(),
  value: z.number().finite().nullish(),
  unit: z.string().max(24).nullish(),
  label: z.string().max(60).nullish(),
  /** Equivalente absoluto entendible de una cifra (p. ej. «≈ 27 M de personas» cuando el guion dice «56 % de los españoles»). */
  context: z.string().max(90).nullish(),
  items: z.array(SceneItem).max(4).nullish()
});
export type SceneSpec = z.infer<typeof SceneSpec>;

/** Dirección de arte del vídeo. «auto» deja que decida la plantilla según la categoría y la urgencia. */
export const Palette = z.enum([
  "auto",
  "teal",
  "amber",
  "crimson",
  "azure",
  "violet",
  "emerald",
  "slate",
  "gold",
  "pantone",
  "angular",
  "typescript"
]);
export const Mood = z.enum(["auto", "serious", "urgent", "calm", "energetic", "positive", "somber"]);
export const Backdrop = z.enum(["auto", "aurora", "grid", "rays", "dots", "waves", "spotlight"]);
export const Transition = z.enum(["auto", "fade", "push", "zoom", "wipe"]);
export const Direction = z.object({
  palette: Palette.default("auto"),
  mood: Mood.default("auto"),
  background: Backdrop.default("auto"),
  transition: Transition.default("auto")
});
export type Direction = z.infer<typeof Direction>;

/**
 * Dirección que un LLM propone para un guion que ya existe (Telegram/n8n): imágenes a buscar, escenas y arte. Es un plan declarativo:
 * nuestro código lo valida (anclas literales en el guion, iconos del catálogo) y lo compila; nunca es HTML ni JavaScript.
 * Cada parte es opcional: lo que falte lo decide el análisis determinista de siempre.
 */
export const DirectorBrief = z.object({
  imageQueries: z.array(z.string().min(2).max(60)).max(3).optional(),
  scenes: z.array(SceneSpec).max(6).optional(),
  direction: Direction.partial().optional()
});
export type DirectorBrief = z.infer<typeof DirectorBrief>;

/** Fondo elegido a mano en el panel (se descarga con las protecciones SSRF al renderizar; la licencia y el autor se conservan para el crédito). */
/** Nombre de un archivo subido desde el panel (hash del contenido + extensión): nunca una ruta. */
export const UploadName = z.string().regex(/^[0-9a-f]{16}\.(jpg|png|webp)$/);
export const PinnedImage = z
  .object({
    /** URL https de un servicio (se descarga al renderizar) o, si es una imagen propia, `file`. */
    url: z.string().url().startsWith("https://").max(1000).optional(),
    file: UploadName.optional(),
    provider: z.string().max(40).optional(),
    landingUrl: z.string().url().max(1000).optional(),
    license: z.string().max(40),
    licenseVersion: z.string().max(20).optional(),
    creator: z.string().max(80).optional(),
    title: z.string().max(120).optional(),
    thumbUrl: z.string().url().startsWith("https://").max(1000).optional()
  })
  .refine((v) => !!v.url !== !!v.file, { message: "url o file (uno solo)" });
export type PinnedImage = z.infer<typeof PinnedImage>;

/** Imagen propia superpuesta («quemada») en el vídeo, p. ej. un logotipo o una marca de agua. Solo motor nativo. */
export const Overlay = z.object({
  file: UploadName,
  position: z.enum(["tl", "tr", "center"]),
  size: z.enum(["s", "m", "l"]),
  opacity: z.number().min(0.2).max(1).default(1)
});
export type Overlay = z.infer<typeof Overlay>;

/** Dossier de bolsa («porquecae»): hechos con fecha verificados contra series reales. Lo construye el código (@cms/dossier), nunca el modelo. */
/** SVG de logotipo con EXACTAMENTE la forma que produce el saneado (solo `<path d>` con relleno): nada más puede llegar al render. */
export const LOGO_SVG_RE =
  /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+">(?:<path d="[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s-]+" fill="#[0-9a-fA-F]{3,8}"(?: fill-rule="evenodd")?\/>)+<\/svg>$/;
export const DossierData = z
  .object({
    logo: z
      .object({
        svg: z.string().max(120_000).regex(LOGO_SVG_RE),
        aspect: z.number().positive().max(20),
        source: z.string().max(100)
      })
      .optional(),
    topic: z.string().max(200),
    kicker: z.string().max(60),
    headline: z.string().max(80),
    hook: z.object({ value: z.string().max(12), text: z.string().max(80), tone: z.enum(["up", "down"]) }),
    tickers: z
      .array(
        z.object({
          id: z.string().max(20),
          ticker: z.string().max(20),
          name: z.string().max(60),
          currency: z.string().max(8),
          kind: z.string().max(12),
          proxy: z.string().max(60).optional(),
          symbol: z
            .string()
            .regex(/^[A-Z0-9^][A-Z0-9.\-=/^]{0,15}$/)
            .optional(),
          provider: z.enum(["twelvedata", "binance", "yahoo"]).optional(),
          source: z.string().max(40),
          dates: z.array(z.string().max(10)).max(400),
          points: z.array(z.number()).max(400),
          last: z.number(),
          asOf: z.string().max(10),
          events: z
            .array(
              z.object({
                date: z.string().max(10),
                excerpt: z.string().max(300),
                source: z.string().max(120),
                url: z.string().max(500),
                statedPct: z.number().optional(),
                dayMovePct: z.number(),
                label: z.string().max(40),
                verified: z.boolean(),
                note: z.string().max(200).optional()
              })
            )
            .max(6),
          sincePct: z.number(),
          fromPeakPct: z.number()
        })
      )
      .max(4),
    comparison: z
      .object({
        title: z.string().max(80),
        ticker: z.string().max(20),
        name: z.string().max(60),
        currency: z.string().max(8),
        kind: z.string().max(12),
        summary: z.string().max(400),
        rows: z
          .array(
            z.object({
              label: z.string().max(80),
              date: z.string().max(10),
              sessionDate: z.string().max(10),
              dayPct: z.number(),
              weekPct: z.number().optional(),
              monthPct: z.number().optional(),
              confidence: z.enum(["alta", "media"]),
              source: z.string().max(120),
              url: z.string().max(500),
              excerpt: z.string().max(300)
            })
          )
          .min(1)
          .max(4)
      })
      .optional(),
    checks: z
      .array(
        z.object({
          kind: z.enum(["day", "since", "price"]),
          ticker: z.string().max(20),
          name: z.string().max(60),
          excerpt: z.string().max(400),
          source: z.string().max(120),
          url: z.string().max(500),
          said: z.string().max(40),
          real: z.string().max(200),
          verdict: z.enum(["ok", "wrong"]),
          date: z.string().max(10).optional()
        })
      )
      .max(12)
      .default([]),
    own: z.array(z.string().max(300)).max(6).default([]),
    balance: z
      .array(
        z.object({
          kind: z.enum(["ticker", "news"]),
          label: z.string().max(80),
          text: z.string().max(300),
          tone: z.enum(["up", "down", "news"]),
          source: z.string().max(120).optional()
        })
      )
      .max(6),
    verdict: z.object({ text: z.string().max(300) }),
    ranking: z
      .object({
        title: z.string().max(80),
        period: z.string().max(60),
        up: z.array(z.object({ ticker: z.string(), name: z.string(), pct: z.number() })).max(3),
        down: z.array(z.object({ ticker: z.string(), name: z.string(), pct: z.number() })).max(3),
        all: z.array(z.object({ ticker: z.string(), name: z.string(), pct: z.number() })).max(24)
      })
      .optional(),
    sources: z
      .array(
        z.object({
          title: z.string().max(300),
          url: z.string().max(500),
          source: z.string().max(120),
          published: z.string().max(10)
        })
      )
      .max(12),
    asOf: z.string().max(10),
    warnings: z.array(z.string().max(300)).max(20)
  })
  .strict();
export type DossierData = z.infer<typeof DossierData>;

/**
 * PLAN DE CLASE (tutoriales): el guion dividido en partes con el PAPEL de cada frase (definición, analogía, cómo se ve, cómo se lee, cuándo falla…).
 * Lo produce el guionista (JSON por bloque) y lo usan el director, el camarógrafo y el motor de render para saber QUÉ poner en escena y CUÁNDO
 * (p. ej. las líneas del gráfico entran con la frase «se_ve» y la señal con «se_lee»). El texto de las frases ES el guion: si el guion se edita a mano
 * y deja de coincidir, el plan se ignora y se usan las reglas de siempre.
 */
export const LessonRole = z.enum([
  "gancho",
  "definicion",
  "analogia",
  "se_ve",
  "se_lee",
  "falla",
  "regla",
  "puente",
  "cierre"
]);
export const Lesson = z.object({
  parts: z
    .array(
      z.object({
        kind: z.enum(["hook", "block", "outro"]),
        /** Id del registro de conceptos (solo en los bloques). */
        concept: z.string().max(40).optional(),
        label: z.string().max(60).optional(),
        sentences: z
          .array(z.object({ role: LessonRole, text: z.string().min(1).max(700) }))
          .min(1)
          .max(14)
      })
    )
    .min(1)
    .max(8)
});
export type Lesson = z.infer<typeof Lesson>;

/** Salida estructurada exigida a Ollama. Cada hecho conserva fuente y fragmento. */
export const EditorialAnalysis = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(2000),
  hashtags: z.array(z.string().max(40)).max(10).default([]),
  category: Category.default("other"),
  location: NewsLocation.nullable().optional(),
  dataPoints: z.array(DataPoint).max(6).default([]),
  imageQueries: z.array(z.string().min(2).max(60)).max(3).default([]),
  scenes: z.array(SceneSpec).max(8).default([]),
  direction: Direction.default({ palette: "auto", mood: "auto", background: "auto", transition: "auto" }),
  /** topic, language y relevance son opcionales: ahorran tokens y no se usan para decidir nada (el idioma cae al del artículo). */
  topic: z.string().optional(),
  language: z.string().optional(),
  relevance: z.number().min(0).max(1).optional(),
  urgency: z.number().min(0).max(1),
  /** El modelo puede dar solo el fragmento literal (string): se convierte en {statement, excerpt}. */
  facts: z
    .array(
      z.preprocess(
        (v) => (typeof v === "string" ? { statement: v, excerpt: v } : v),
        z.object({
          statement: z.string(),
          /** Opcional en la salida del modelo (ahorra tokens): se completa con la URL del artículo. */
          sourceUrl: z.string().url().optional(),
          excerpt: z.string().min(1),
          attribution: z.string().optional()
        })
      )
    )
    .min(1),
  summary: z.string().default(""),
  script: z.string(),
  needsHumanReview: z.boolean(),
  reviewReasons: z.array(z.string()).default([]),
  /** Avisos NO bloqueantes (contexto que la fuente no da, una frase dudosa…): se muestran, pero no frenan la publicación. */
  notes: z.array(z.string()).default([]),
  /** Fondos: automático (consultas), sin fotos, o los elegidos a mano. Los edita el panel; el modelo no los produce. */
  imagesMode: z.enum(["auto", "none", "pinned"]).optional(),
  /** Formato de bolsa: datos verificados del tema (se adjunta al crear el vídeo desde un tema; el modelo no lo produce). */
  dossier: DossierData.optional(),
  /** Efecto «parallax» en las fotos de fondo (profundidad estimada + luz en movimiento; solo motor nativo). Lo activa el panel; el modelo no lo produce. */
  parallax: z.boolean().optional(),
  pinnedImages: z.array(PinnedImage).max(3).optional(),
  overlay: Overlay.optional(),
  /** Plan de clase de un tutorial (papel de cada frase): lo escribe el guionista por bloques; ver `Lesson`. */
  lesson: Lesson.optional()
}); // claves desconocidas del modelo se descartan (antes provocaban un reintento completo y duplicaban el tiempo)
export type EditorialAnalysis = z.infer<typeof EditorialAnalysis>;

export const ArticleStatus = z.enum([
  "RECEIVED",
  "ANALYZING",
  "AWAITING_REVIEW",
  "APPROVED",
  "REJECTED",
  "RENDERING",
  "AWAITING_VIDEO_REVIEW",
  "RENDERED",
  "FAILED"
]);
export type ArticleStatus = z.infer<typeof ArticleStatus>;

export const ReviewDecision = z
  .object({
    decision: z.enum(["approve", "reject"]),
    decidedBy: z.string().min(1).max(100),
    /** Solo en la aprobación del vídeo: cuentas en las que publicar (el resto de envíos pendientes se cancelan). Sin él, todas. */
    accountIds: z.array(z.string().uuid()).max(30).optional(),
    /** Solo al aprobar el vídeo con TikTok entre las cuentas: ajustes elegidos a mano (por cuenta) y consentimiento expreso. */
    options: z.record(z.string(), z.unknown()).optional(),
    consent: z.boolean().optional(),
    /** Voz elegida al aprobar el guion (revisión editorial); se usa al sintetizar la narración. Sin él, la de configuración. */
    voice: z.enum(["elvira", "alvaro", "duo"]).optional()
  })
  .strict();
export type ReviewDecision = z.infer<typeof ReviewDecision>;
