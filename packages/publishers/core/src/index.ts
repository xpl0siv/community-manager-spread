import type { Platform, PublicationStatus } from "@cms/contracts";

export interface PublishInput {
  videoPath: string; title: string; description: string; hashtags: string[]; idempotencyKey: string;
}

/**
 * - PUBLISHED: la red confirmó la publicación.
 * - FAILED: la red rechazó la petición de forma definitiva (no se publicó nada). Seguro reintentar.
 * - UNKNOWN: respuesta ambigua (timeout, 5xx, corte). NO reintentar sin reconciliar.
 */
export type PublishResult =
  | { status: "PUBLISHED"; remoteId: string; remoteUrl?: string }
  | { status: "FAILED"; error: string }
  | { status: "UNKNOWN"; error: string };

export interface AccountInfo { id: string; name: string }

export interface Publisher {
  readonly platform: Platform;
  validate(): Promise<{ ok: boolean; problems: string[] }>;
  connect(): Promise<void>;
  getAccountInfo(): Promise<AccountInfo>;
  publish(input: PublishInput): Promise<PublishResult>;
  /** Devuelve UNKNOWN cuando la plataforma no permite consultar el estado. */
  getPublicationStatus(remoteId: string): Promise<PublicationStatus>;
  deletePublication?(remoteId: string): Promise<boolean>;
}

export function buildCaption(input: Pick<PublishInput, "title" | "description" | "hashtags">, max: number): string {
  const tags = input.hashtags.map((t) => "#" + t.replace(/[^\p{L}\p{N}_]/gu, "")).filter((t) => t.length > 1).join(" ");
  const full = [input.title, input.description, tags].filter(Boolean).join("\n\n");
  return full.length <= max ? full : full.slice(0, max - 1) + "…";
}
