/** Validación de la edición del vídeo y de las subidas. */
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Category, UploadName } from "@cms/contracts";

/**
 * Editor de vídeos de /admin: ver (y cambiar) título, texto, categoría, iconos de cada escena y fondos; guardar y mandar a regenerar.
 * Todo lo que se guarda pasa por el esquema EditorialAnalysis; los fondos se eligen por token (nunca por URL libre) y se descargan
 * en el worker con las protecciones SSRF. Las vistas previas externas se sirven desde NUESTRO servidor (la CSP no permite hotlinking).
 */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const TOKEN = /^[0-9a-f]{32}$/;

/** Escenas cuyos iconos se pueden cambiar (las de cifra, cita o comparación no llevan iconos). */
export const ICON_LAYOUTS = new Set([
  "hero",
  "rise",
  "fall",
  "crowd",
  "travel",
  "duo",
  "place",
  "orbit",
  "steps",
  "alert"
]);

export const Patch = z
  .object({
    title: z.string().trim().min(1).max(100).optional(),
    script: z.string().trim().min(20).max(2500).optional(),
    category: Category.optional(),
    description: z.string().trim().min(1).max(500).optional(),
    hashtags: z
      .array(
        z
          .string()
          .trim()
          .regex(/^[\p{L}\p{N}_]{1,40}$/u)
      )
      .max(10)
      .optional(),
    scenes: z
      .array(
        z.object({
          index: z.number().int().min(0).max(7),
          icons: z.array(z.string().max(40)).max(5).optional(),
          /** Equivalente absoluto de la cifra de la escena (p. ej. «≈ 27 M de personas»). */
          context: z.string().trim().max(90).optional(),
          items: z
            .array(z.object({ index: z.number().int().min(0).max(1), unit: z.string().trim().max(8).optional() }))
            .max(2)
            .optional()
        })
      )
      .max(8)
      .optional(),
    /** Etiquetas/unidades/valores de los puntos de datos (los alimenta el gráfico DATOS y las escenas compare/stat). */
    dataPoints: z
      .array(
        z.object({
          index: z.number().int().min(0).max(5),
          label: z.string().trim().min(1).max(60).optional(),
          unit: z.string().trim().max(40).optional(),
          value: z.number().finite().optional()
        })
      )
      .max(6)
      .optional(),
    imageQueries: z.array(z.string().trim().min(2).max(60)).max(3).optional(),
    /** Efecto «parallax» en las fotos de fondo (profundidad + luz en movimiento, solo motor nativo). */
    parallax: z.boolean().optional(),
    images: z
      .object({
        mode: z.enum(["auto", "none", "pinned"]),
        pinned: z
          .array(
            z.union([
              z.object({ token: z.string().regex(TOKEN) }),
              z.object({ keep: z.number().int().min(0).max(2) }),
              z.object({ file: UploadName }),
              z.object({ visual: z.number().int().min(0).max(2) })
            ])
          )
          .max(3)
          .optional()
      })
      .optional(),
    /** Imagen propia superpuesta (logotipo/marca); `null` la quita. */
    overlay: z
      .union([
        z.null(),
        z.object({
          file: UploadName,
          position: z.enum(["tl", "tr", "center"]),
          size: z.enum(["s", "m", "l"]),
          opacity: z.number().min(0.2).max(1).optional()
        })
      ])
      .optional()
  })
  .strict();

export const MAX_UPLOAD = 8 * 1024 * 1024,
  MAX_UPLOADS_PER_ARTICLE = 12;

export const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Tipo real de una imagen por sus primeros bytes (no se confía en la cabecera ni en la extensión). SVG y demás: rechazados. */
export function sniffImage(b: Buffer): { ext: "jpg" | "png" | "webp"; mime: string } | undefined {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { ext: "png", mime: "image/png" };
  if (
    b.length > 12 &&
    b.subarray(0, 4).toString("latin1") === "RIFF" &&
    b.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return { ext: "webp", mime: "image/webp" };
  return undefined;
}
