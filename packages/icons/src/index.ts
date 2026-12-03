import { fileURLToPath } from "node:url";
import path from "node:path";
import { ICONS, type IconCategory, type IconDef } from "./catalog.js";

export { ICONS, type IconCategory, type IconDef };

export const SCENE_LAYOUTS = ["hero", "travel", "duo", "crowd", "rise", "fall", "place"] as const;
export type SceneLayout = (typeof SCENE_LAYOUTS)[number];
export interface SceneSpec { anchor?: string; layout: SceneLayout; icons: string[]; keyword?: string }

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets");
const BY_KEY = new Map(ICONS.map((i) => [i.key, i]));

export const ICON_KEYS: string[] = ICONS.map((i) => i.key);
export const isIconKey = (k: string): boolean => BY_KEY.has(k);
export const iconCategory = (k: string): IconCategory | undefined => BY_KEY.get(k)?.category;
/** Ruta absoluta del SVG; solo para claves del catálogo (nunca derivada de texto externo). */
export function iconPath(key: string): string {
  if (!BY_KEY.has(key)) throw new Error(`Icono desconocido: ${key}`);
  return path.join(ASSETS, `${key}.svg`);
}

/** Lista de claves por categoría, para el prompt de la IA. */
export function catalogForPrompt(): string {
  const groups = new Map<string, string[]>();
  for (const i of ICONS) groups.set(i.category, [...(groups.get(i.category) ?? []), i.key]);
  return [...groups].map(([c, ks]) => `${c}: ${ks.join(" ")}`).join("\n");
}

export const strip = (t: string): string => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface Hit { key: string; index: number }

/** Iconos cuyos alias aparecen en el texto, por orden de aparición (sin tildes, con plurales). */
export function matchIcons(text: string, lang: string | null | undefined = "es"): Hit[] {
  const s = strip(text);
  const en = (lang ?? "es").toLowerCase().startsWith("en");
  const tokens: { t: string; i: number }[] = [];
  for (const m of s.matchAll(/[a-z0-9]+/g)) tokens.push({ t: m[0], i: m.index ?? 0 });
  const best = new Map<string, number>();
  const note = (key: string, index: number) => { if (!best.has(key) || index < best.get(key)!) best.set(key, index); };
  for (const icon of ICONS) {
    for (const alias of en ? icon.en : icon.es) {
      if (alias.includes(" ")) {
        const m = new RegExp(`(^|[^a-z0-9])${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).exec(s);
        if (m) note(icon.key, m.index + m[1]!.length);
        continue;
      }
      for (const { t, i } of tokens) {
        if (t === alias || t === `${alias}s` || t === `${alias}es` || (alias.length >= 5 && t.startsWith(alias))) { note(icon.key, i); break; }
      }
    }
  }
  return [...best].map(([key, index]) => ({ key, index })).sort((a, b) => a.index - b.index);
}

/**
 * Hacia dónde mira el dibujo (revisado a ojo sobre Noto Emoji): casi todo mira a la izquierda; avión y cohete apuntan
 * arriba a la derecha; trenes, osos, felinos de cara, monos y personas se ven de frente (sin dirección).
 */
export type Facing = "left" | "right" | "front";
const FRONT = new Set(["train", "metro", "tram", "bear", "wolf", "fox", "lion", "monkey", "person", "man", "woman", "child", "baby", "elder", "family", "crowd",
  "police", "firefighter", "doctor", "worker", "farmer", "teacher", "student", "judge", "scientist", "pilot", "cook", "mechanic", "official", "programmer", "artist", "singer", "astronaut", "detective"]);
export function iconFacing(key: string): Facing {
  if (key === "plane" || key === "rocket") return "right";
  if (FRONT.has(key)) return "front";
  return "left";
}

export function splitSentences(script: string): string[] {
  return (script.replace(/\s+/g, " ").trim().match(/[^.!?…]+[.!?…]*/g) ?? []).map((x) => x.trim()).filter(Boolean);
}

const CONCRETE: IconCategory[] = ["animals", "vehicles", "people", "places", "nature", "tech", "health", "society", "economy", "symbols"];
const rank = (k: string) => { const c = iconCategory(k); return c ? CONCRETE.indexOf(c) : 99; };
const DEFAULT_ICON: Record<string, string> = {
  economy: "money-bag", politics: "government", society: "crowd", local: "city", sports: "trophy",
  technology: "laptop", world: "earth", culture: "theater", science: "microscope", other: "newspaper"
};
const MOVERS: IconCategory[] = ["vehicles", "animals"];
const MOVER_KEYS = new Set(["athlete", "cyclist", "swimmer"]);

/**
 * Plan de escenas determinista (respaldo cuando la IA no lo aporta o no es verificable):
 * una escena por frase (agrupadas si hay más de `max`), con el icono que mejor la identifica.
 */
export function inferScenes(script: string, o: { language?: string | null; category?: string; location?: string; max?: number } = {}): SceneSpec[] {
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
    const hits = matchIcons(text, o.language);
    const keys = [...new Set(hits.map((h) => h.key))];
    const concrete = keys.filter((k) => !["chart-up", "chart-down", "pin"].includes(k)).sort((a, b) => rank(a) - rank(b) || 0);
    if (loc && strip(text).includes(loc) && n === 0 || (loc && strip(text).includes(loc) && !concrete.length)) {
      return { anchor, layout: "place", icons: ["pin"], keyword: o.location };
    }
    if (keys.includes("chart-up")) return { anchor, layout: "rise", icons: [concrete[0] ?? "money-bag"] };
    if (keys.includes("chart-down")) return { anchor, layout: "fall", icons: [concrete[0] ?? "money-bag"] };
    if (!concrete.length) return { anchor, layout: "hero", icons: [DEFAULT_ICON[o.category ?? "other"] ?? "newspaper"] };
    const top = concrete[0]!;
    if (top === "crowd") return { anchor, layout: "crowd", icons: ["person"] };
    if (MOVER_KEYS.has(top) || MOVERS.includes(iconCategory(top)!)) return { anchor, layout: "travel", icons: concrete.slice(0, 2) };
    if (concrete.length >= 2) return { anchor, layout: "duo", icons: concrete.slice(0, 2) };
    return { anchor, layout: "hero", icons: [top] };
  });
}
