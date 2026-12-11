import { createHash, createHmac } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";

/** Almacén compatible con S3 (AWS S3, Cloudflare R2, MinIO). Solo para entregar vídeos a plataformas que exigen URL pública. */
export interface S3Options {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** `host/bucket/key` (por defecto, válido en R2/MinIO) o `bucket.host/key` (AWS). */
  virtualHost?: boolean;
  fetch?: typeof fetch;
  now?: () => Date;
}

const hmac = (k: Buffer | string, d: string) => createHmac("sha256", k).update(d).digest();
const hex = (s: string) => createHash("sha256").update(s).digest("hex");
const enc = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

/** URL prefirmada SigV4 (payload sin firmar). Caduca en `expires` segundos. */
export function presign(o: S3Options, method: "GET" | "PUT" | "DELETE", key: string, expires: number): string {
  if (!Number.isInteger(expires) || expires < 1 || expires > 604800) throw new Error("expires fuera de rango");
  const u = new URL(o.endpoint);
  if (u.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(u.hostname))
    throw new Error("El almacén debe usar HTTPS");
  const host = o.virtualHost ? `${o.bucket}.${u.host}` : u.host;
  const path = (o.virtualHost ? "" : `/${enc(o.bucket)}`) + "/" + key.split("/").map(enc).join("/");
  const d = (o.now?.() ?? new Date()).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = d.slice(0, 8);
  const scope = `${day}/${o.region}/s3/aws4_request`;
  const q: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${o.accessKeyId}/${scope}`,
    "X-Amz-Date": d,
    "X-Amz-Expires": String(expires),
    "X-Amz-SignedHeaders": "host"
  };
  const query = Object.keys(q)
    .sort()
    .map((k) => `${enc(k)}=${enc(q[k]!)}`)
    .join("&");
  const canonical = [method, path, query, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const sts = ["AWS4-HMAC-SHA256", d, scope, hex(canonical)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac("AWS4" + o.secretAccessKey, day), o.region), "s3"), "aws4_request");
  const sig = createHmac("sha256", kSigning).update(sts).digest("hex");
  return `${u.protocol}//${host}${path}?${query}&X-Amz-Signature=${sig}`;
}

/** Sube el vídeo y devuelve una URL GET prefirmada temporal (el bucket puede seguir siendo privado) y el modo de borrarlo. */
export async function uploadForPublicUrl(
  o: S3Options,
  file: string,
  key: string,
  ttl = 3600
): Promise<{ url: string; remove: () => Promise<void> }> {
  const f = o.fetch ?? fetch;
  const size = (await stat(file)).size;
  const body = Readable.toWeb(createReadStream(file)) as unknown as BodyInit;
  const res = await f(presign(o, "PUT", key, 900), {
    method: "PUT",
    headers: { "content-type": "video/mp4", "content-length": String(size) },
    body,
    duplex: "half"
  } as RequestInit);
  if (!res.ok) throw new Error(`No se pudo subir el vídeo al almacén (HTTP ${res.status})`);
  return {
    url: presign(o, "GET", key, ttl),
    remove: async () => {
      await f(presign(o, "DELETE", key, 300), { method: "DELETE" }).catch(() => undefined);
    }
  };
}

/** Borra un objeto (p. ej. el vídeo temporal de una publicación que quedó UNKNOWN y ya se reconcilió). Un 404 no es error. */
export async function deleteObject(o: S3Options, key: string): Promise<void> {
  const f = o.fetch ?? fetch;
  const res = await f(presign(o, "DELETE", key, 300), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`No se pudo borrar ${key} del almacén (HTTP ${res.status})`);
}
