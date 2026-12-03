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

/** Salida estructurada exigida a Ollama. Cada hecho conserva fuente y fragmento. */
export const EditorialAnalysis = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(2000),
  hashtags: z.array(z.string().max(40)).max(10).default([]),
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
  "RECEIVED", "ANALYZING", "AWAITING_REVIEW", "APPROVED", "REJECTED", "RENDERING", "RENDERED", "FAILED"
]);
export type ArticleStatus = z.infer<typeof ArticleStatus>;

export const ReviewDecision = z.object({
  decision: z.enum(["approve", "reject"]),
  decidedBy: z.string().min(1).max(100)
}).strict();
export type ReviewDecision = z.infer<typeof ReviewDecision>;
