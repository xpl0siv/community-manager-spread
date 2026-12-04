import { redact } from "@cms/secrets";

export interface Fetcher {
  fetch?: typeof fetch;
  timeoutMs?: number;
}
/** Para proveedores cuyo refresh token rota en cada uso (X, TikTok): hay que guardar el nuevo o la cuenta deja de funcionar. */
export interface Rotating extends Fetcher {
  onRotate?: (patch: Record<string, string>) => void | Promise<void>;
  sleep?: (ms: number) => Promise<void>;
}
export const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** El fetch falló (red, DNS, timeout) o la respuesta no llegó: no se sabe si la petición se procesó. */
export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NetworkError";
  }
}

/** Códigos para los que no se puede afirmar que la petición NO se procesó. */
export const isAmbiguous = (status: number): boolean => status >= 500 || status === 408;

export interface Reply {
  status: number;
  ok: boolean;
  headers: Headers;
  json: unknown;
  text: string;
}

/** Una petición con tiempo límite. Cualquier fallo de transporte se convierte en NetworkError (sin secretos en el mensaje). */
export async function send(
  f: Fetcher,
  url: string | URL,
  init: RequestInit = {},
  secrets: string[] = []
): Promise<Reply> {
  let res: Response;
  try {
    res = await (f.fetch ?? fetch)(url, { ...init, signal: AbortSignal.timeout(f.timeoutMs ?? 120_000) });
  } catch (e) {
    throw new NetworkError(redact((e as Error).message, secrets));
  }
  let text = "";
  try {
    text = await res.text();
  } catch (e) {
    throw new NetworkError(redact((e as Error).message, secrets));
  }
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: res.status, ok: res.ok, headers: res.headers, json, text };
}

/** Extrae un mensaje legible (y sin secretos) del cuerpo de error de una API. */
export function apiMessage(r: Reply, secrets: string[] = []): string {
  const j = r.json as Record<string, any> | undefined;
  const raw =
    j?.error?.message ??
    j?.error?.errors?.[0]?.message ??
    j?.error_description ??
    j?.message ??
    j?.detail ??
    j?.error?.code ??
    (typeof j?.error === "string" ? j.error : undefined) ??
    r.text.slice(0, 200);
  return redact(`HTTP ${r.status}: ${String(raw ?? "sin detalle")}`, secrets);
}

export interface OAuthTokens {
  accessToken: string;
  expiresIn?: number;
  refreshToken?: string;
}

/** Renueva un token OAuth 2 (refresh_token). */
export async function refreshOAuth(
  f: Fetcher,
  o: { tokenUrl: string; params: Record<string, string>; basic?: { id: string; secret: string } },
  secrets: string[]
): Promise<OAuthTokens> {
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
    accept: "application/json"
  };
  if (o.basic) headers.authorization = `Basic ${Buffer.from(`${o.basic.id}:${o.basic.secret}`).toString("base64")}`;
  const r = await send(
    f,
    o.tokenUrl,
    { method: "POST", headers, body: new URLSearchParams(o.params).toString() },
    secrets
  );
  const j = r.json as { access_token?: string; expires_in?: number; refresh_token?: string } | undefined;
  if (!r.ok || !j?.access_token) throw new Error(`No se pudo renovar el token (${apiMessage(r, secrets)})`);
  return { accessToken: j.access_token, expiresIn: j.expires_in, refreshToken: j.refresh_token };
}

/** Lee un trozo del archivo sin cargarlo entero. */
export async function readChunk(file: string, start: number, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const { open } = await import("node:fs/promises");
  const h = await open(file, "r");
  try {
    const buf = new Uint8Array(new ArrayBuffer(length));
    const { bytesRead } = await h.read(buf, 0, length, start);
    return buf.subarray(0, bytesRead) as Uint8Array<ArrayBuffer>;
  } finally {
    await h.close();
  }
}
