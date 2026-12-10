/**
 * Dirección que un LLM propone para un guion (imágenes, escenas, arte). Es un plan declarativo, nunca código: aquí se valida parte por
 * parte contra el contrato y contra el propio guion (anclas literales, iconos del catálogo) y se dice qué no cumple, para que el
 * modelo lo rehaga. Lo que no valga se descarta y lo demás se aprovecha.
 */
import { Direction, SceneSpec, type EditorialAnalysis } from "@cms/contracts";
import { resolveIcon } from "@cms/icons";

export interface Brief {
  imageQueries?: string[];
  scenes?: EditorialAnalysis["scenes"];
  direction?: Partial<EditorialAnalysis["direction"]>;
}

/** Layouts que se dibujan con iconos: sin ninguno que exista en el catálogo no hay qué mostrar. */
const NEEDS_ICON = new Set(["hero", "travel", "duo", "crowd", "rise", "fall", "orbit"]);
/** Las cifras (stat/compare) las crea el sistema desde los números del guion: el director no las inventa. */
const SYSTEM_MADE = new Set(["stat", "compare"]);
const flat = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Validación estructural (contrato), sin mirar el guion. */
export function parseBrief(raw: unknown): Brief {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: Brief = {};
  if (Array.isArray(r.imageQueries)) {
    const q = r.imageQueries
      .filter((x): x is string => typeof x === "string")
      .map((x) =>
        x
          .replace(/[^\p{L}\p{N} -]/gu, " ")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase()
      )
      .filter((x) => x.length >= 2 && x.length <= 60);
    if (q.length) out.imageQueries = [...new Set(q)].slice(0, 3);
  }
  if (Array.isArray(r.scenes)) {
    const sc = r.scenes.flatMap((x) => {
      const p = SceneSpec.safeParse(x);
      return p.success ? [p.data] : [];
    });
    if (sc.length) out.scenes = sc.slice(0, 6);
  }
  if (r.direction && typeof r.direction === "object") {
    const d: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r.direction as Record<string, unknown>)) {
      if (k === "palette" && v === "gold") continue; // la paleta dorada es del formato de bolsa, no de un guion libre
      const p = Direction.shape[k as keyof typeof Direction.shape]?.safeParse(v);
      if (p?.success) d[k] = p.data;
    }
    if (Object.keys(d).length) out.direction = d as Brief["direction"];
  }
  return out;
}

/**
 * Valida la dirección contra el guion: devuelve la parte aprovechable y los problemas concretos (para reintentar).
 * Escenas: ancla literal del guion y en orden, iconos que existan, layouts variados, la primera sobre el gancho.
 */
export function checkBrief(raw: unknown, script: string): { brief: Brief; problems: string[] } {
  const b = parseBrief(raw);
  const problems: string[] = [];
  const text = flat(script);
  const first = flat(script.split(/(?<=[.!?…])\s+/)[0] ?? "");
  const scenes: NonNullable<Brief["scenes"]> = [];
  let last = -1;
  const atList: number[] = [];
  (b.scenes ?? []).forEach((sc, k) => {
    const tag = `escena ${k + 1} (${sc.layout})`;
    if (SYSTEM_MADE.has(sc.layout)) {
      problems.push(`${tag}: stat y compare los crea el sistema desde las cifras del guion; no las pidas`);
      return;
    }
    const at = sc.anchor ? text.indexOf(flat(sc.anchor)) : -1;
    if (!sc.anchor || at < 0) {
      problems.push(`${tag}: el ancla «${sc.anchor ?? ""}» no es una frase literal del guion`);
      return;
    }
    if (at <= last) {
      problems.push(`${tag}: el ancla va antes o en el mismo sitio que la escena anterior (deben ir en orden)`);
      return;
    }
    const icons = [...new Set(sc.icons.flatMap((i) => (resolveIcon(i) ? [i] : [])))];
    if (NEEDS_ICON.has(sc.layout) && !icons.length) {
      problems.push(
        `${tag}: ningún icono existe en el catálogo (${sc.icons.join(", ") || "sin iconos"}); usa sustantivos sencillos en inglés (bicycle, city hall, doctor)`
      );
      return;
    }
    // las mismas exigencias que `verifyScenes`: lo que no cumpla se descartaría en silencio, mejor avisar al director
    if (sc.layout === "orbit" && icons.length < 3) {
      problems.push(`${tag}: orbit necesita de 3 a 5 iconos (hay ${icons.length}); con menos usa duo (2) o hero (1)`);
      return;
    }
    if (sc.layout === "duo" && icons.length < 2) {
      problems.push(`${tag}: duo necesita 2 iconos (hay ${icons.length}); con 1 usa hero`);
      return;
    }
    if (sc.layout === "place" && !(sc.keyword && text.includes(flat(sc.keyword)))) {
      problems.push(
        `${tag}: place solo para un lugar nombrado en el guion: pon en «keyword» ese nombre literal (si no hay lugar, usa otro layout)`
      );
      return;
    }
    let items = sc.items ?? undefined;
    if (sc.layout === "steps") {
      items = (sc.items ?? []).filter((it) => text.includes(flat(it.label))).slice(0, 4);
      if (items.length < 2) {
        problems.push(
          `${tag}: steps necesita 2-4 items cuyo «label» sea una frase literal del guion (lo que no figura se descarta)`
        );
        return;
      }
    }
    if (sc.layout === "headline" && !(sc.text && sc.text.length <= 60 && text.includes(flat(sc.text)))) {
      problems.push(`${tag}: headline necesita «text» literal del guion de 60 caracteres como máximo`);
      return;
    }
    last = at;
    atList.push(at);
    scenes.push({ ...sc, icons, ...(items ? { items } : {}) });
  });
  for (let i = 1; i < scenes.length; i++)
    if (scenes[i]!.layout === scenes[i - 1]!.layout)
      problems.push(`escenas ${i} y ${i + 1}: mismo layout (${scenes[i]!.layout}) seguido; varía`);
  if (
    scenes.length &&
    !(first && flat(scenes[0]!.anchor ?? "").length && first.includes(flat(scenes[0]!.anchor ?? "").split(" ")[0]!))
  )
    problems.push("la primera escena no está sobre la primera frase (el gancho): empieza ahí");
  // reparto: ningún tramo largo (más de ≈ 17 s de voz, unas 45 palabras) sin cambiar de escena; el montaje avisa de «escena de 33 s» si no
  const wordsBetween = (from: number, to: number) => text.slice(from, to).split(" ").filter(Boolean).length;
  const bounds = [...atList, text.length];
  for (let k = 0; k < atList.length; k++) {
    const gap = wordsBetween(atList[k]!, bounds[k + 1]!);
    if (gap > 45)
      problems.push(
        `la escena ${k + 1} (${scenes[k]!.layout}) dura unas ${gap} palabras (≈ ${Math.round(gap / 2.7)} s) sin cambiar: añade otra escena con ancla literal a mitad de ese tramo (máximo ≈ 40 palabras por escena)`
      );
  }
  if (scenes.length < 3) problems.push(`solo hay ${scenes.length} escena(s) válidas; hacen falta de 3 a 6`);
  if (!b.imageQueries?.length) problems.push("faltan imageQueries (3 búsquedas concretas de fotos)");
  else if (b.imageQueries.length < 2) problems.push("hacen falta 3 imageQueries distintas");
  return { brief: { ...b, scenes: scenes.length ? scenes : undefined }, problems };
}
