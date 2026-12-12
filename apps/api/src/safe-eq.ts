import { timingSafeEqual } from "node:crypto";

/** Comparación de secretos en tiempo constante (clave de la API, firmas de enlaces). Un único sitio: es código de seguridad. */
export function safeEq(a: string, b: string): boolean {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
