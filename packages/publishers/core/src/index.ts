import type { Platform, PublicationStatus } from "@cms/contracts";

export interface PublishInput {
  videoPath: string;
  title: string;
  description: string;
  hashtags: string[];
  idempotencyKey: string;
  sourceUrl?: string;
  /** URL HTTPS pública del vídeo, solo para plataformas que la exigen (Instagram). */
  publicUrl?: string;
  /** Miniatura (JPEG) elegida en el panel; solo la usan las plataformas que permiten subirla (YouTube). */
  thumbnailPath?: string;
  /** Ajustes elegidos en el panel para esta cuenta (TikTok: privacidad, interacciones, contenido comercial). Cada publicador valida los suyos. */
  platformOptions?: Record<string, unknown>;
}

/**
 * - PUBLISHED: la red confirmó la publicación.
 * - FAILED: la red rechazó la petición de forma definitiva (no se publicó nada). Seguro reintentar.
 * - UNKNOWN: respuesta ambigua (timeout, 5xx, corte). NO reintentar sin reconciliar.
 */
export type PublishResult =
  | {
      status: "PUBLISHED";
      remoteId: string;
      remoteUrl?: string;
      /** aviso no bloqueante (p. ej. la miniatura no se pudo poner) */ note?: string;
    }
  | { status: "FAILED"; error: string }
  /** `hint`: dato que permite comprobar después si llegó a publicarse (URL de sesión de subida, publish_id…). */
  | { status: "UNKNOWN"; error: string; hint?: string };

/** Métricas de una publicación tal como las da la red (nada estimado). Lo que la red no ofrece va en `unavailable`. */
export interface PublicationMetrics {
  views?: number;
  /** Tiempo medio visto por reproducción, en segundos. */
  avgViewSec?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  reach?: number;
  /** Curva de retención: `at` = fracción del vídeo (0..1), `ratio` = fracción de la audiencia que sigue viendo (> 1 si se revisiona). */
  retention?: { at: number; ratio: number }[];
  unavailable: string[];
}

/** Número finito o undefined (las redes devuelven cadenas, nulos o nada cuando aún no hay datos). */
export const metricNum = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};

/** Una curva con valores en porcentaje (0-100) o en fracción (0-1), como `{ "0": 100, "1": 93 }` o `[100, 93]`, a `{at, ratio}` en tramos iguales. */
export function curveFromBuckets(v: unknown): { at: number; ratio: number }[] | undefined {
  const vals = Array.isArray(v)
    ? v.map(metricNum)
    : v && typeof v === "object"
      ? Object.entries(v as Record<string, unknown>)
          .sort((a, b) => Number(a[0]) - Number(b[0]))
          .map(([, x]) => metricNum(x))
      : [];
  const nums = vals.filter((x): x is number => x !== undefined);
  if (nums.length < 2 || nums.length !== vals.length) return undefined;
  const pct = Math.max(...nums) > 1.5;
  return nums.map((x, k) => ({ at: k / nums.length, ratio: pct ? x / 100 : x }));
}

export interface AccountInfo {
  id: string;
  name: string;
}

export interface Publisher {
  readonly platform: Platform;
  validate(): Promise<{ ok: boolean; problems: string[] }>;
  connect(): Promise<void>;
  getAccountInfo(): Promise<AccountInfo>;
  publish(input: PublishInput): Promise<PublishResult>;
  /** Devuelve UNKNOWN cuando la plataforma no permite consultar el estado. */
  getPublicationStatus(remoteId: string): Promise<PublicationStatus>;
  deletePublication?(remoteId: string): Promise<boolean>;
  /** La plataforma necesita una URL pública del vídeo (hay que subirlo antes a S3/R2). */
  readonly needsPublicUrl?: boolean;
  /**
   * Resuelve un UNKNOWN a partir de su `hint`. Devuelve PUBLISHED si se publicó, FAILED si se puede afirmar que NO
   * se publicó (seguro reintentar) y UNKNOWN si sigue sin poder saberse.
   */
  reconcile?(hint: string): Promise<PublishResult>;
  /** Métricas de audiencia (requiere permisos de lectura de estadísticas en la cuenta). `publishedAt` acota el rango de fechas. */
  getMetrics?(remoteId: string, publishedAt?: Date): Promise<PublicationMetrics>;
}

export * from "./http.js";

/** Título + descripción + etiquetas, y siempre la fuente al final (el texto se recorta, la fuente no). */
export function buildCaption(
  input: Pick<PublishInput, "title" | "description" | "hashtags"> & { sourceUrl?: string },
  max: number
): string {
  const tags = input.hashtags
    .map((t) => "#" + t.replace(/[^\p{L}\p{N}_]/gu, ""))
    .filter((t) => t.length > 1)
    .join(" ");
  const source = input.sourceUrl ? `Fuente: ${input.sourceUrl}` : "";
  const reserve = source ? source.length + 2 : 0;
  const body = [input.title, input.description, tags].filter(Boolean).join("\n\n");
  const room = Math.max(0, max - reserve);
  const text = body.length <= room ? body : body.slice(0, Math.max(0, room - 1)) + "…";
  return [text, source].filter(Boolean).join("\n\n");
}

/**
 * Texto para posicionar el vídeo: descripción + hashtags, en TOTAL ≤ `max` caracteres (por defecto 100, el límite del título de YouTube;
 * se cuentan caracteres reales, un emoji es uno). Los hashtags van en una línea aparte, normalizados y sin repetir: como mucho 3 (los que
 * YouTube destaca) y siempre dejando ≥ 55 % a la descripción, que se corta en una frase o una palabra completa (nunca a mitad de palabra).
 */
export function seoText(i: { title: string; description?: string; hashtags?: string[] }, max = 100): string {
  const len = (s: string) => [...s].length;
  const clean = (s: string) =>
    s
      .replace(/#[\p{L}\p{N}_]+/gu, "")
      .replace(/\s+/g, " ")
      .trim();
  const seen = new Set<string>();
  const tags = (i.hashtags ?? [])
    .map((t) => "#" + t.replace(/[^\p{L}\p{N}_]/gu, ""))
    .filter((t) => t.length > 2 && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
  let tagLine = "";
  const minDesc = Math.ceil(max * 0.55);
  for (const t of tags.slice(0, 3)) {
    const next = tagLine ? `${tagLine} ${t}` : t;
    if (len(next) > max - minDesc - 1) break;
    tagLine = next;
  }
  const room = max - (tagLine ? len(tagLine) + 1 : 0);
  let desc = clean(i.description || "") || clean(i.title);
  if (len(desc) > room) {
    const cut = [...desc].slice(0, room - 1).join("");
    const sentence = cut.match(/^[\s\S]*[.!?…](?=\s|$)/)?.[0];
    desc =
      sentence && len(sentence) >= room * 0.5 ? sentence : `${cut.replace(/\s+\S*$/, "").replace(/[\s,;:.-]+$/, "")}…`;
  }
  return tagLine ? `${desc}\n${tagLine}` : desc;
}
