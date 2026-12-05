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
