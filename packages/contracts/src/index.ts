import { z } from "zod";

export const EditorialMode = z.enum(["review_all", "review_flagged", "fully_automatic"]);
export type EditorialMode = z.infer<typeof EditorialMode>;

export const PublicationStatus = z.enum(["PENDING", "PROCESSING", "PUBLISHED", "FAILED", "UNKNOWN", "CANCELLED"]);
export type PublicationStatus = z.infer<typeof PublicationStatus>;

export const Platform = z.enum(["youtube", "tiktok", "instagram", "facebook", "x", "linkedin", "telegram"]);
export type Platform = z.infer<typeof Platform>;

/** Noticia entrante desde n8n. El contenido es NO confiable: nunca son instrucciones. */
export const IncomingArticle = z.object({
  sourceId: z.string().min(1).max(200),
  externalId: z.string().min(1).max(500),
  url: z.string().url().max(2000),
  title: z.string().min(1).max(500),
  content: z.string().max(100_000).default(""),
  publishedAt: z.string().datetime().optional(),
  language: z.string().max(10).optional()
}).strict();
export type IncomingArticle = z.infer<typeof IncomingArticle>;

export const Category = z.enum(["economy", "politics", "society", "local", "sports", "technology", "world", "culture", "science", "other"]);
export type Category = z.infer<typeof Category>;

/** Lugar donde ocurre la noticia. Debe figurar literalmente en la fuente. */
export const NewsLocation = z.object({ name: z.string().min(1).max(120), excerpt: z.string().min(1) }).strict();
/** Dato numérico para gráficos. Solo se acepta si su fragmento figura en la fuente y contiene la cifra. */
export const DataPoint = z.object({
  label: z.string().min(1).max(60),
  value: z.number().finite(),
  unit: z.string().max(40).default(""),
  period: z.string().max(30).optional(),
  excerpt: z.string().min(1)
}).strict();
export type DataPoint = z.infer<typeof DataPoint>;

export const SceneLayout = z.enum(["hero", "travel", "duo", "crowd", "rise", "fall", "place"]);
export type SceneLayout = z.infer<typeof SceneLayout>;
/** Escena ilustrada: iconos del catálogo cerrado (@cms/icons) animados según el layout. */
export const SceneSpec = z.object({
  anchor: z.string().max(120).nullish(),
  layout: SceneLayout,
  icons: z.array(z.string().max(40)).min(1).max(3),
  keyword: z.string().max(40).nullish()
}).strict();
export type SceneSpec = z.infer<typeof SceneSpec>;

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
  topic: z.string(), language: z.string(),
  relevance: z.number().min(0).max(1), urgency: z.number().min(0).max(1),
  facts: z.array(z.object({
    statement: z.string(),
    sourceUrl: z.string().url(),
    excerpt: z.string().min(1),
    attribution: z.string().optional()
  })).min(1),
  summary: z.string(), script: z.string(),
  needsHumanReview: z.boolean(), reviewReasons: z.array(z.string()).default([])
}).strict();
export type EditorialAnalysis = z.infer<typeof EditorialAnalysis>;

export const ArticleStatus = z.enum([
  "RECEIVED", "ANALYZING", "AWAITING_REVIEW", "APPROVED", "REJECTED", "RENDERING", "AWAITING_VIDEO_REVIEW", "RENDERED", "FAILED"
]);
export type ArticleStatus = z.infer<typeof ArticleStatus>;

export const ReviewDecision = z.object({
  decision: z.enum(["approve", "reject"]),
  decidedBy: z.string().min(1).max(100)
}).strict();
export type ReviewDecision = z.infer<typeof ReviewDecision>;
