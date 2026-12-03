import { createHash } from "node:crypto";
import type { Platform, PublicationStatus } from "@cms/contracts";

const TRANSITIONS: Record<PublicationStatus, readonly PublicationStatus[]> = {
  PENDING: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["PUBLISHED", "FAILED", "UNKNOWN", "CANCELLED"],
  // UNKNOWN solo se resuelve reconciliando; nunca se reintenta directamente.
  UNKNOWN: ["PUBLISHED", "FAILED"],
  FAILED: ["PENDING"],
  PUBLISHED: [],
  CANCELLED: []
};

export function canTransition(from: PublicationStatus, to: PublicationStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: PublicationStatus, to: PublicationStatus): void {
  if (!canTransition(from, to)) throw new Error(`Invalid publication transition ${from} -> ${to}`);
}

/** Se puede reintentar la publicación solo si el estado está resuelto como FAILED. */
export function canRetry(status: PublicationStatus): boolean {
  return status === "FAILED";
}

/** Clave de idempotencia estable por (vídeo, plataforma, cuenta). */
export function idempotencyKey(mediaAssetId: string, platform: Platform, accountId: string): string {
  return createHash("sha256").update(`${mediaAssetId}\u0000${platform}\u0000${accountId}`).digest("hex");
}
