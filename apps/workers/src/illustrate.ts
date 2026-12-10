/**
 * ILUSTRADOR (solo HyperFrames): el LLM recrea cada escena del guion como un SVG animado. Cada dibujo pasa por `sanitizeArt` (lista cerrada de
 * etiquetas, texto literal del guion, movimientos predefinidos) y, si el modelo se equivoca, se le devuelven los motivos para que lo corrija una vez.
 * Una escena que no sale bien conserva su plantilla de siempre: el vídeo nunca se queda sin escena.
 */
import { chat } from "@cms/ai";
import { SHAPE_GLOSS, SHAPE_HELP, sanitizeArt, type ShapeKind } from "@cms/renderer";
import { nearest, type Embedder } from "@cms/ai";

export interface IllustrateScene {
  anchor?: string | null;
  layout: string;
  icons?: string[];
}
export interface IllustrateOptions {
  baseUrl: string;
  model: string;
  api?: "ollama" | "openai";
  title: string;
  script: string;
  scenes: IllustrateScene[];
  mood?: string;
  /** Máximo de escenas a dibujar (las demás siguen con su plantilla). */
  max?: number;
  /** Peticiones en paralelo al modelo. */
  parallel?: number;
  /** Embeddings (BGE-M3): sugiere al modelo las formas del kit más cercanas por significado. */
  embed?: Embedder;
  /** Solo pruebas: sustituye la llamada al modelo. */
  ask?: (messages: { role: string; content: string }[]) => Promise<string>;
  log?: (m: string) => void;
}

/** Layouts que llevan solo iconos y dirección (los de datos, texto literal o mapas conservan su plantilla verificada). */
export const ART_LAYOUTS = new Set([
  "hero",
  "travel",
  "duo",
  "crowd",
  "rise",
  "fall",
  "place",
  "orbit",
  "alert",
  "steps",
  "headline"
]);

const SYSTEM = `Eres el ILUSTRADOR-ANIMADOR de vídeos verticales cortos «faceless» (TikTok, Shorts, Reels). Dibujas UNA ESCENA COMPLETA, CUADRADA (lienzo 400×400, que se ve entera y centrada), que RECREA lo que cuenta ese tramo del guion y la animas AL RITMO DE LA VOZ. Ha de entenderse sin leer nada: quien la vea debe saber DÓNDE ocurre, QUIÉN/QUÉ actúa y QUÉ pasa. Sin personas reales ni caras: personajes como siluetas simples.

FORMATO: responde SOLO con el SVG (<svg viewBox="0 0 400 400"> … </svg>), sin texto fuera.

COMPOSICIÓN POR CAPAS (toda la escena ocupa los 400×400, sin huecos vacíos):
1) CIELO/FONDO a sangre: <rect x="0" y="0" width="400" height="400" fill="url(#cielo)"/> con <linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"> en <defs>. Añade ambiente propio del lugar y la hora (sol, luna, estrellas, nubes, niebla, lluvia, humo…).
2) PLANO MEDIO: el entorno que sitúa la acción (ciudad, montañas, mar, campo, fábrica, interior…) como siluetas más oscuras que el sujeto, en y 150-300, ocupando todo el ancho.
3) SUELO/PRIMER PLANO: banda o relieve en y 280-400 (tierra, agua, calle, suelo) que ancla la escena.
4) SUJETO: lo que cuenta el tramo, GRANDE (ocupa 40-60 % del ancho) hacia (200, 200), reconocible y con la acción visible (algo cae, sube, gira, llega, se enfrenta, se acumula).
5) DETALLES: 3-5 elementos pequeños que cuentan el porqué (flechas, rayos, gotas, monedas, gente en silueta, señales).
DIBUJA LIBREMENTE con las etiquetas permitidas (rect, circle, ellipse, line, polyline, polygon, path, g, text, linearGradient, radialGradient, stop). Para piezas comunes puedes usar el KIT de formas ya dibujadas: <shape kind="…" x="…" y="…" size="…" fill="…" fill2="…" rotate="…" flip="x" data-anim="…" data-at="…"/> con (x, y) = CENTRO y size = ancho (40-260); kind: ${SHAPE_HELP}. Combina kit para lo genérico y trazos propios para lo específico del tema; no hace falta usar el kit.
Colores: accent, accent2, good, bad, dim, light, dark (paleta del vídeo) o #hex coherentes entre sí (paleta de 4-6 colores, contraste entre sujeto y fondo). Entre 14 y 28 elementos en total, <3200 caracteres.

MOVIMIENTO (data-anim en cada elemento relevante, hasta 2 valores: ENTRADA + CONTINUO):
· ENTRADA: rise, pop, fade, draw, slide-l, slide-r, grow. CONTINUO: float, sway, drift, wave, twinkle, blink, orbit, spin, shake, zoom, pulse.
· Orden de aparición como una pequeña historia: fondo (fade) → plano medio (rise/slide) → sujeto (pop/grow) → detalles (pop). Movimiento propio de cada cosa: nubes/humo «fade drift», estrellas «pop twinkle», agua «rise wave», árboles/hierba «grow sway», ruedas/hélices/engranajes «pop spin», rayos/alertas «pop blink|shake», cosas que caen «slide-… » o «rise». El suelo no se mueve.
· SIGUE A LA VOZ: data-at="palabra" (palabra del tramo tal cual está escrita en el guion, minúsculas, ≥ 3 letras): el elemento entra justo cuando se dice. Ponlo en el sujeto y en cada detalle, una palabra distinta en cada uno.
TEXTO: casi ninguno; si pones una palabra (<text>), ha de estar LITERALMENTE en el guion (máx. 3 palabras).

EJEMPLO (tramo: «El vapor mueve una turbina y esa energía llega a tu casa»):
<svg viewBox="0 0 400 400"><defs><linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14304f"/><stop offset="1" stop-color="#27506e"/></linearGradient></defs><rect x="0" y="0" width="400" height="400" fill="url(#cielo)" data-anim="fade"/><circle cx="330" cy="70" r="26" fill="accent2" data-anim="pop pulse"/><polygon points="0 300 60 230 120 280 190 210 260 285 330 235 400 290 400 400 0 400" fill="#1a3347" data-anim="rise"/><rect x="0" y="320" width="400" height="80" fill="#0a1620"/><shape kind="cloud" x="90" y="90" size="120" data-anim="fade drift" data-at="vapor"/><rect x="60" y="250" width="70" height="80" fill="dim" data-anim="rise"/><rect x="95" y="190" width="14" height="62" fill="dim" data-anim="rise"/><shape kind="gear" x="215" y="215" size="170" fill="accent" data-anim="pop spin" data-at="turbina"/><shape kind="bolt" x="320" y="150" size="80" data-anim="pop blink" data-at="energía"/><polyline points="260 235 300 235 300 300" fill="none" stroke="accent2" stroke-width="4" data-anim="draw"/><shape kind="house" x="330" y="300" size="110" data-anim="pop" data-at="casa"/></svg>`;

const sentenceOf = (script: string, anchor: string | null | undefined): string => {
  const sents = script.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const f = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const a = anchor ? f(anchor) : "";
  const hit = a ? sents.findIndex((s) => f(s).includes(a)) : -1;
  return hit >= 0 ? sents[hit]! : (anchor ?? "");
};

/** Extrae el SVG de la respuesta (el modelo a veces lo envuelve en ``` o añade texto alrededor). */
export function extractSvg(txt: string): string {
  const t = String(txt).replace(/<think>[\s\S]*?<\/think>/g, "");
  const i = t.search(/<svg\b/i);
  const j = t.toLowerCase().lastIndexOf("</svg>");
  return i >= 0 && j > i ? t.slice(i, j + 6) : "";
}

/** Devuelve, para cada escena, el SVG validado (cadena) o `undefined` si esa escena debe seguir con su plantilla. */
export async function illustrateScenes(o: IllustrateOptions): Promise<(string | undefined)[]> {
  const out: (string | undefined)[] = o.scenes.map(() => undefined);
  const todo = o.scenes
    .map((s, k) => ({ s, k }))
    .filter(({ s }) => ART_LAYOUTS.has(s.layout))
    .slice(0, o.max ?? 6);
  const ask =
    o.ask ??
    (async (messages) =>
      (
        await chat({
          baseUrl: o.baseUrl,
          model: o.model,
          messages,
          maxTokens: 1900,
          temperature: 0.6,
          api: o.api ?? "openai",
          timeoutMs: 150_000
        })
      ).content);
  const one = async ({ s, k }: { s: IllustrateScene; k: number }) => {
    const prev = o.scenes[k - 1]?.anchor
      ? `Escena anterior: «${sentenceOf(o.script, o.scenes[k - 1]!.anchor)}».\n`
      : "";
    const next = o.scenes[k + 1]?.anchor
      ? `Escena siguiente: «${sentenceOf(o.script, o.scenes[k + 1]!.anchor)}».\n`
      : "";
    // BGE-M3: las formas del kit más cercanas por significado a este tramo (si no hay embeddings, el modelo elige solo)
    const near = await nearest(
      o.embed,
      sentenceOf(o.script, s.anchor),
      (Object.keys(SHAPE_GLOSS) as ShapeKind[]).map((kind) => ({ item: kind, text: SHAPE_GLOSS[kind] })),
      6,
      0.3
    ).catch(() => undefined);
    const user =
      `TÍTULO DEL VÍDEO: ${o.title}\nTONO: ${o.mood ?? "serio"}\nGUION COMPLETO (para el contexto):\n${o.script}\n\n${prev}${next}` +
      `ESCENA ${k + 1} de ${o.scenes.length} — dibuja ESTE tramo: «${sentenceOf(o.script, s.anchor)}»` +
      (near?.length
        ? `\nFormas del kit más cercanas por significado a este tramo (úsalas si encajan): ${near.map((x) => x.item).join(", ")}.`
        : "") +
      (s.icons?.length
        ? `\nIdeas de sujeto del director (puedes ignorarlas si hay algo mejor): ${s.icons.join(", ")}.`
        : "");
    const messages: { role: string; content: string }[] = [
      { role: "system", content: SYSTEM },
      { role: "user", content: user }
    ];
    let problems: string[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      let svg = "";
      try {
        svg = extractSvg(await ask(messages));
      } catch (e) {
        o.log?.(`ilustrador: escena ${k + 1} sin respuesta (${e instanceof Error ? e.message : e})`);
        return;
      }
      const r = sanitizeArt(svg, o.script);
      if (r.ok) {
        out[k] = svg;
        return;
      }
      problems = r.problems;
      messages.push(
        { role: "assistant", content: svg || "(sin SVG)" },
        { role: "user", content: `No vale: ${problems.join("; ")}. Corrígelo y responde SOLO con el SVG completo.` }
      );
    }
    o.log?.(`ilustrador: escena ${k + 1} descartada (${problems.join("; ").slice(0, 160)}); sigue con su plantilla`);
  };
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(o.parallel ?? 3, todo.length || 1)) }, async () => {
      for (let w = queue.shift(); w; w = queue.shift()) await one(w);
    })
  );
  return out;
}
