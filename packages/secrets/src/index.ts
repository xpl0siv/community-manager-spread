import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = 1;

export function parseKey(base64: string): Buffer {
  const key = Buffer.from(base64, "base64");
  if (key.length !== 32) throw new Error("CREDENTIALS_ENCRYPTION_KEY debe ser 32 bytes en base64");
  return key;
}

export function generateKey(): string {
  return randomBytes(32).toString("base64");
}

/** AES-256-GCM. Formato: [versión(1) | iv(12) | tag(16) | ciphertext]. */
export function encrypt(key: Buffer, plaintext: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ct]);
}

export function decrypt(key: Buffer, data: Buffer): string {
  if (data.length < 30 || data[0] !== VERSION) throw new Error("Formato de credencial no válido");
  const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(1, 13));
  decipher.setAuthTag(data.subarray(13, 29));
  return Buffer.concat([decipher.update(data.subarray(29)), decipher.final()]).toString("utf8");
}

/** Elimina valores secretos de un texto antes de registrarlo. */
export function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s.length >= 4) out = out.split(s).join("***");
  return out;
}
