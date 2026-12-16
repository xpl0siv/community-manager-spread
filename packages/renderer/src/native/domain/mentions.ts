/**
 * Escenas propias de lo que MENCIONA un texto de contexto, en el orden en que se dice: la fuente citada (publicación), pedir un
 * comentario (conversación), una fecha (calendario), un porcentaje (medidor), el riesgo (aguja en rojo), los mercados emergentes
 * (globo con brotes) o una moneda (dinero). Como mucho dos por texto (un tramo no da para más). Ver context-mention.ts.
 */
import type { PlannedScene } from "../../scenes.js";
import { dateMention } from "./date-mention.js";
import {
  commentMention,
  currencyMention,
  emergingMention,
  percentMention,
  riskMention,
  sourceMention
} from "./context-mention.js";

type Scene = Omit<PlannedScene, "start" | "end">;
export interface Mention {
  /** Fracción del texto (0..1) donde se dice: sirve para repartir el tiempo del tramo entre dos escenas. */
  at: number;
  scene: Scene;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Detectores: dónde se menciona (expresión) y qué escena le toca (undefined si al mirarlo bien no procede). */
const DETECTORS: [RegExp, (text: string, ref: string) => Scene | undefined][] = [
  [
    /segun|de acuerdo con/i,
    (t) => {
      const source = sourceMention(t);
      return source && { layout: "source", icons: [], source };
    }
  ],
  [/coment|opina|cuentamelo|cuentanoslo/i, (t) => (commentMention(t) ? { layout: "comment", icons: [] } : undefined)],
  [
    /\d{1,2}\s+de\s+[a-z]/i,
    (t, ref) => {
      const date = dateMention(t, ref);
      return date ? { layout: "date", icons: [], date } : undefined;
    }
  ],
  [
    /\d[\d.,]*\s*(?:%|por\s*ciento)/i,
    (t) => {
      const p = percentMention(t);
      return p && { layout: "percent", icons: [], percent: { value: p.value, dec: p.dec } };
    }
  ],
  [
    /riesgo|peligro|amenaza|incertidumbre|volatilidad|turbulencia/i,
    (t) => (riskMention(t) ? { layout: "risk", icons: [] } : undefined)
  ],
  [/emergentes/i, (t) => (emergingMention(t) ? { layout: "emerging", icons: [] } : undefined)],
  [
    /dolar|euro|libra|yen|bolivar|real(?:es)? brasilen|peso/i,
    (t) => {
      const money = currencyMention(t);
      return money ? { layout: "money", icons: [], money } : undefined;
    }
  ]
];

/** Escenas que solo ilustran con iconos: son las que ceden el sitio a la escena de lo que se menciona. */
const ILLUSTRATIVE = new Set(["hero", "duo", "crowd", "orbit", "travel", "place", "rise", "fall"]);

/**
 * REGLA GENERAL (todos los formatos): si mientras se ve una escena de iconos la voz dice una fecha, una fuente, una moneda, un
 * porcentaje, un riesgo, «déjame un comentario» o «mercados emergentes», esa escena pasa a ser la del catálogo (calendario, periódico,
 * billetes, medidor…). Las escenas de datos, de conceptos, con clip o dibujadas por el modelo no se tocan; tampoco la primera (portada).
 * `spoken`: inicio de cada cláusula hablada y su texto.
 */
export function mentionPass<T extends PlannedScene>(
  planned: T[],
  spoken: { t: number; text: string }[],
  ref: string
): T[] {
  // cifras que ya tienen escena propia (stat, comparación, medidor): su medidor no se repite en la escena de al lado («50 %» dos veces seguidas)
  const shown = new Set(
    planned.flatMap((x) => [
      ...(x.layout === "stat" && x.value !== undefined ? [x.value] : []),
      ...(x.percent ? [x.percent.value] : []),
      ...(x.items ?? []).map((it) =>
        Number(
          String(it.value ?? "")
            .replace(/\./g, "")
            .replace(",", ".")
        )
      )
    ])
  );
  return planned.map((s, k) => {
    if (k === 0 || !ILLUSTRATIVE.has(s.layout) || s.end - s.start < 2.5 || s.clip || s.art) return s;
    const said = spoken
      .filter((c) => c.t >= s.start - 0.2 && c.t < s.end - 1)
      .map((c) => c.text)
      .join(" ");
    const m = said
      ? mentionScenes(said, ref).find((x) => !(x.scene.percent && shown.has(x.scene.percent.value)))
      : undefined;
    return m ? ({ ...m.scene, start: s.start, end: s.end } as T) : s;
  });
}

/** Menciones del texto con escena propia, por orden de aparición (máximo 2, sin repetir tipo). `ref`: fecha de referencia (ISO). */
export function mentionScenes(text: string, ref: string): Mention[] {
  const flat = fold(text);
  const out: Mention[] = [];
  for (const [rx, make] of DETECTORS) {
    const k = flat.search(rx);
    const scene = k >= 0 ? make(text, ref) : undefined;
    if (scene) out.push({ at: k / Math.max(1, flat.length), scene });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 2);
}
