import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRO_ICONS, type ProIconDef } from "./catalog-pro.js";
import { ICONS as EMOJI_ICONS, type IconCategory, type IconDef } from "./emoji-catalog.js";

export { EMOJI_ICONS, PRO_ICONS, type IconCategory, type IconDef, type ProIconDef };

export const SCENE_LAYOUTS = ["hero", "travel", "duo", "crowd", "rise", "fall", "place"] as const;
export type SceneLayout = (typeof SCENE_LAYOUTS)[number];
export interface SceneSpec {
  anchor?: string;
  layout: SceneLayout;
  icons: string[];
  keyword?: string;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PRO_DIR = path.resolve(HERE, "../assets/pro");
const NOTO_DIR = path.resolve(HERE, "../assets/noto");

/**
 * Dos estilos de icono:
 *  - "pro": vectoriales de un color (Phosphor duotono + Material Design), que heredan el color por CSS. Son el estilo por defecto.
 *  - "emoji": ilustraciones a color de Noto Emoji, solo como toque puntual (`emoji:<clave>`) o cuando un concepto no tiene icono pro.
 * Clave canónica: `bicycle` (pro, o emoji si el concepto solo existe como emoji) o `emoji:bicycle` (emoji forzado).
 */
export type IconStyle = "pro" | "emoji";

const PRO_BY_KEY = new Map(PRO_ICONS.map((i) => [i.key, i]));
const EMOJI_BY_KEY = new Map(EMOJI_ICONS.map((i) => [i.key, i]));

export const PRO_KEYS: string[] = PRO_ICONS.map((i) => i.key);
export const EMOJI_KEYS: string[] = EMOJI_ICONS.map((i) => i.key);
/** Claves elegibles sin prefijo: todas las pro y los conceptos que solo existen como emoji. */
export const ICON_KEYS: string[] = [...PRO_KEYS, ...EMOJI_KEYS.filter((k) => !PRO_BY_KEY.has(k))];

export function isIconKey(k: string): boolean {
  return k.startsWith("emoji:") ? EMOJI_BY_KEY.has(k.slice(6)) : PRO_BY_KEY.has(k) || EMOJI_BY_KEY.has(k);
}
export function iconStyle(k: string): IconStyle | undefined {
  if (k.startsWith("emoji:")) return EMOJI_BY_KEY.has(k.slice(6)) ? "emoji" : undefined;
  if (PRO_BY_KEY.has(k)) return "pro";
  return EMOJI_BY_KEY.has(k) ? "emoji" : undefined;
}
export function iconCategory(k: string): IconCategory | undefined {
  const base = k.startsWith("emoji:") ? k.slice(6) : k;
  return (PRO_BY_KEY.get(base) ?? EMOJI_BY_KEY.get(base))?.category;
}

export type IconAsset =
  | { style: "pro"; key: string; viewBox: string; body: string }
  | { style: "emoji"; key: string; file: string };

const proCache = new Map<string, IconAsset>();
/** Datos para dibujar el icono. Solo para claves del catálogo (nunca derivado de texto externo). */
export function iconAsset(k: string): IconAsset {
  const st = iconStyle(k);
  if (!st) throw new Error(`Icono desconocido: ${k}`);
  const key = k.startsWith("emoji:") ? k.slice(6) : k;
  if (st === "emoji") return { style: "emoji", key, file: path.join(NOTO_DIR, `${key}.svg`) };
  let a = proCache.get(key);
  if (!a) {
    const svg = readFileSync(path.join(PRO_DIR, `${key}.svg`), "utf8");
    const m = svg.match(/<svg[^>]*viewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>/);
    if (!m) throw new Error(`SVG no válido: ${key}`);
    a = { style: "pro", key, viewBox: m[1]!, body: m[2]!.trim() };
    proCache.set(key, a);
  }
  return a;
}

// ---------- normalización y resolución de nombres libres ----------
export const strip = (t: string): string => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const norm = (t: string): string =>
  strip(t)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** Formas posibles de una palabra ante plurales sencillos: «bicycles» → bicycle, «boxes» → box, «cities» → city. */
const forms = (w: string): string[] => {
  const out = new Set([w]);
  if (w.length > 3 && w.endsWith("ies")) out.add(`${w.slice(0, -3)}y`);
  if (w.length > 3 && w.endsWith("es")) out.add(w.slice(0, -2));
  if (w.length > 2 && w.endsWith("s") && !w.endsWith("ss")) out.add(w.slice(0, -1));
  return [...out];
};

interface Cand {
  key: string;
  text: string;
  tokens: Set<string>;
  words: number;
  weight: number;
}
const candidates: Cand[] = [];
const exact = new Map<string, string>();

(function buildIndex() {
  const push = (key: string, texts: string[], weight: number) => {
    for (const raw of texts) {
      const text = norm(raw);
      if (!text) continue;
      const ws = text.split(" ");
      candidates.push({ key, text, tokens: new Set(ws.flatMap(forms)), words: ws.length, weight });
      if (!exact.has(text)) exact.set(text, key);
    }
  };
  for (const i of PRO_ICONS) push(i.key, [i.key], 1);
  for (const i of EMOJI_ICONS) if (!PRO_BY_KEY.has(i.key)) push(i.key, [i.key], 1);
  for (const i of PRO_ICONS) push(i.key, i.en, 0.97);
  for (const i of EMOJI_ICONS) if (!PRO_BY_KEY.has(i.key)) push(i.key, i.en, 0.97);
  for (const i of PRO_ICONS) push(i.key, i.es, 0.95);
  for (const i of EMOJI_ICONS) if (!PRO_BY_KEY.has(i.key)) push(i.key, i.es, 0.95);
})();

/**
 * Convierte un nombre libre («bicycle», «city hall», «aerogenerador», «emoji:dog») en una clave canónica del catálogo,
 * o undefined si nada se parece lo bastante. La IA solo puede producir claves a través de esta función.
 */
export function resolveIcon(term: string): string | undefined {
  const raw = term.trim().toLowerCase();
  if (raw.startsWith("emoji:")) {
    const k = norm(raw.slice(6)).replace(/ /g, "-");
    return EMOJI_BY_KEY.has(k) ? `emoji:${k}` : undefined;
  }
  const t = norm(raw);
  if (!t || t.length > 60) return undefined;
  const qw = t.split(" ");
  const direct =
    exact.get(t) ??
    (qw.length === 1
      ? forms(t)
          .map((f) => exact.get(f))
          .find(Boolean)
      : undefined);
  if (direct) return direct;
  let best: { key: string; score: number } | undefined;
  for (const c of candidates) {
    let inter = 0;
    for (const w of qw) if (forms(w).some((f) => c.tokens.has(f))) inter++;
    if (!inter) continue;
    const score = (inter / Math.max(qw.length, c.words)) * c.weight;
    if (!best || score > best.score) best = { key: c.key, score };
  }
  if (best && best.score >= 0.6) return best.key;
  // «bicycle lane» → «bicycle»: el sustantivo principal suele ser la última palabra reconocible
  const parts = t.split(" ");
  for (let i = parts.length - 1; i >= 0; i--) {
    const hit = forms(parts[i]!)
      .map((f) => exact.get(f))
      .find(Boolean);
    if (hit && parts[i]!.length > 2) return hit;
  }
  return undefined;
}

/** Todas las claves del catálogo con un texto que las describe (clave + nombres en inglés y español): para elegir icono por significado (embeddings). */
export function iconGlossary(): { key: string; text: string }[] {
  const seen = new Set<string>();
  const out: { key: string; text: string }[] = [];
  for (const i of [...PRO_ICONS, ...EMOJI_ICONS]) {
    if (seen.has(i.key)) continue;
    seen.add(i.key);
    out.push({ key: i.key, text: [i.key.replace(/[-_]/g, " "), ...i.en.slice(0, 2), ...i.es.slice(0, 2)].join(", ") });
  }
  return out;
}

/** Lista corta de claves habituales por categoría, para orientar a la IA (acepta cualquier sustantivo en inglés). */
export function catalogForPrompt(perCategory = 16): string {
  const groups = new Map<string, string[]>();
  for (const i of PRO_ICONS.filter((x) => EMOJI_BY_KEY.has(x.key))) {
    const g = groups.get(i.category) ?? [];
    if (g.length < perCategory) g.push(i.key);
    groups.set(i.category, g);
  }
  return [...groups].map(([c, ks]) => `${c}: ${ks.join(", ")}`).join("\n");
}

// ---------- orientación (hacia dónde mira el dibujo) ----------
export type Facing = "left" | "right" | "front";
// Noto Emoji (revisado a ojo): casi todo mira a la izquierda; avión y cohete a la derecha; trenes, osos, felinos de cara y personas, de frente.
const NOTO_FRONT = new Set([
  "train",
  "metro",
  "tram",
  "bear",
  "wolf",
  "fox",
  "lion",
  "monkey",
  "person",
  "man",
  "woman",
  "child",
  "baby",
  "elder",
  "family",
  "crowd",
  "police",
  "firefighter",
  "doctor",
  "worker",
  "farmer",
  "teacher",
  "student",
  "judge",
  "scientist",
  "pilot",
  "cook",
  "mechanic",
  "official",
  "programmer",
  "artist",
  "singer",
  "astronaut",
  "detective"
]);
// Iconos pro (revisión visual en V-023): los vehículos de Phosphor en vista lateral miran a la derecha; las cabezas de frente
// (perro, gato, vaca…) y los iconos simétricos o ambiguos no se desplazan: se «acercan» (front).
const PRO_FACING: Record<string, Facing> = {
  ...Object.fromEntries(
    "bicycle truck tractor motorcycle scooter ambulance fire-engine moped truck-trailer van bulldozer bus-articulated-front bus-school car-sports dump-truck forklift tank truck-delivery truck-fast truck-flatbed van-utility airplane-takeoff airplane-landing airplane-in-flight elephant bird fish shark dolphin mouse kangaroo donkey snail"
      .split(" ")
      .map((k) => [k, "right" as Facing])
  ),
  ...Object.fromEntries("helicopter excavator horse".split(" ").map((k) => [k, "left" as Facing]))
};

export function iconFacing(k: string): Facing {
  if (k.startsWith("emoji:") || iconStyle(k) === "emoji") {
    const key = k.startsWith("emoji:") ? k.slice(6) : k;
    if (key === "plane" || key === "rocket") return "right";
    return NOTO_FRONT.has(key) ? "front" : "left";
  }
  return PRO_FACING[k] ?? "front";
}

// ---------- coincidencias por palabras clave (respaldo determinista) ----------
interface Hit {
  key: string;
  index: number;
}
interface Entry {
  key: string;
  es: string[];
  en: string[];
}
const ENTRIES: Entry[] = [...PRO_ICONS, ...EMOJI_ICONS.filter((i) => !PRO_BY_KEY.has(i.key))];

/** Iconos cuyos alias aparecen en el texto, por orden de aparición (sin tildes, con plurales). */
export function matchIcons(text: string, lang: string | null | undefined = "es"): Hit[] {
  const s = strip(text);
  const en = (lang ?? "es").toLowerCase().startsWith("en");
  const tokens: { t: string; i: number }[] = [];
  for (const m of s.matchAll(/[a-z0-9]+/g)) tokens.push({ t: m[0], i: m.index ?? 0 });
  const best = new Map<string, number>();
  const note = (key: string, index: number) => {
    if (!best.has(key) || index < best.get(key)!) best.set(key, index);
  };
  for (const icon of ENTRIES) {
    for (const alias of en ? icon.en : icon.es) {
      if (alias.includes(" ")) {
        const m = new RegExp(`(^|[^a-z0-9])${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).exec(s);
        if (m) note(icon.key, m.index + m[1]!.length);
        continue;
      }
      for (const { t, i } of tokens) {
        if (t === alias || t === `${alias}s` || t === `${alias}es` || (alias.length >= 5 && t.startsWith(alias))) {
          note(icon.key, i);
          break;
        }
      }
    }
  }
  return [...best].map(([key, index]) => ({ key, index })).sort((a, b) => a.index - b.index);
}

export function splitSentences(script: string): string[] {
  return (
    (
      script
        .replace(/\s+/g, " ")
        .trim()
        // un punto entre dos cifras («11.9», «3.000») no cierra la frase
        .match(/(?:[^.!?…]|(?<=\d)\.(?=\d))+[.!?…]*/g) ?? []
    )
      .map((x) => x.trim())
      .filter(Boolean)
  );
}

const CONCRETE: IconCategory[] = [
  "animals",
  "vehicles",
  "people",
  "places",
  "nature",
  "tech",
  "health",
  "society",
  "economy",
  "symbols"
];
const rank = (k: string) => {
  const c = iconCategory(k);
  return c ? CONCRETE.indexOf(c) : 99;
};
const DEFAULT_ICON: Record<string, string> = {
  economy: "money-bag",
  politics: "government",
  society: "crowd",
  local: "city",
  sports: "trophy",
  technology: "laptop",
  world: "earth",
  culture: "theater",
  science: "microscope",
  other: "newspaper"
};
const MOVER_KEYS = new Set(["athlete", "cyclist", "swimmer"]);

/**
 * Plan de escenas determinista (respaldo cuando la IA no lo aporta o no es verificable):
 * una escena por frase (agrupadas si hay más de `max`), con el icono que mejor la identifica.
 */
const ECON_CATS = new Set(["economy", "business", "finance", "markets"]);
const ECON_WORDS =
  /\b(precio|precios|coste|costes|bolsa|accion|acciones|euro|euros|dolar|dolares|inflacion|ventas|paro|empleo|salario|salarios|sueldo|sueldos|tipos|interes|mercado|mercados|pib|deuda|beneficio|beneficios|ingresos|factura|tarifa|alquiler|hipoteca|impuesto|impuestos|ibex|indice|cotizacion|valor|petroleo|gasolina|luz)\b/;

export function inferScenes(
  script: string,
  o: { language?: string | null; category?: string; location?: string; max?: number } = {}
): SceneSpec[] {
  const sentences = splitSentences(script);
  if (!sentences.length) return [];
  const max = o.max ?? 6;
  const groups: string[][] = [];
  const per = Math.ceil(sentences.length / Math.min(max, sentences.length));
  for (let i = 0; i < sentences.length; i += per) groups.push(sentences.slice(i, i + per));
  const loc = o.location ? strip(o.location) : "";
  return groups.map((g, n): SceneSpec => {
    const text = g.join(" ");
    const anchor = text.split(" ").slice(0, 4).join(" ");
    const keys = [...new Set(matchIcons(text, o.language).map((h) => h.key))];
    const concrete = keys
      .filter((k) => !["chart-up", "chart-down", "pin", "trend-up", "trend-down"].includes(k))
      .sort((a, b) => rank(a) - rank(b) || Number(EMOJI_BY_KEY.has(b)) - Number(EMOJI_BY_KEY.has(a)));
    if ((loc && strip(text).includes(loc) && n === 0) || (loc && strip(text).includes(loc) && !concrete.length)) {
      return { anchor, layout: "place", icons: ["pin"], keyword: o.location };
    }
    // «sube/crece/cae» solo es una gráfica (flecha de bolsa) si hay una cifra o se habla de dinero: «la tormenta hace crecer el río» no es una tendencia
    const trend =
      /\d/.test(text) || ECON_CATS.has(o.category ?? "") || ECON_WORDS.test(strip(text)) || !concrete.length;
    if (trend && (keys.includes("chart-up") || keys.includes("trend-up")))
      return { anchor, layout: "rise", icons: [concrete[0] ?? "money-bag"] };
    if (trend && (keys.includes("chart-down") || keys.includes("trend-down")))
      return { anchor, layout: "fall", icons: [concrete[0] ?? "money-bag"] };
    if (!concrete.length)
      return { anchor, layout: "hero", icons: [DEFAULT_ICON[o.category ?? "other"] ?? "newspaper"] };
    const top = concrete[0]!;
    if (top === "crowd") return { anchor, layout: "crowd", icons: ["person"] };
    const cat = iconCategory(top);
    if (MOVER_KEYS.has(top) || cat === "vehicles" || cat === "animals")
      return { anchor, layout: "travel", icons: concrete.slice(0, 2) };
    if (concrete.length >= 2) return { anchor, layout: "duo", icons: concrete.slice(0, 2) };
    return { anchor, layout: "hero", icons: [top] };
  });
}
