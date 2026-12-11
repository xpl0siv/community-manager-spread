/** Escenas base: normalización y reparto en el tiempo. */
import { resolveIcon } from "@cms/icons";
import type { Layout, PlannedItem, PlannedScene } from "../scenes.js";
import type { SceneInput } from "./types.js";
import { r3 } from "./hyperframes.js";

/** Escena normalizada: layout válido, iconos del catálogo (vía el resolutor) y los campos que su layout exige. */
export type SceneBase = Omit<PlannedScene, "start" | "end"> & { anchor?: string };

const LAYOUTS = new Set<string>([
  "hero",
  "travel",
  "duo",
  "crowd",
  "rise",
  "fall",
  "place",
  "stat",
  "compare",
  "steps",
  "quote",
  "headline",
  "orbit",
  "alert"
]);

export function normalizeScene(x: SceneInput): SceneBase | undefined {
  if (!LAYOUTS.has(x.layout)) return undefined;
  let layout = x.layout as Layout;
  const icons = [
    ...new Set(
      (x.icons ?? []).flatMap((n) => {
        const k = resolveIcon(n);
        return k ? [k] : [];
      })
    )
  ];
  const items: PlannedItem[] | undefined = x.items
    ?.map((it) => ({
      label: it.label,
      value: it.value ?? undefined,
      icon: it.icon ? resolveIcon(it.icon) : undefined,
      unit: it.unit ?? undefined
    }))
    .filter((it) => it.label);
  const base = { anchor: x.anchor ?? undefined, keyword: x.keyword ?? undefined };
  switch (layout) {
    case "hero":
    case "rise":
    case "fall":
    case "crowd":
      return icons.length ? { layout, icons: icons.slice(0, 1), ...base } : undefined;
    case "travel":
      return icons.length ? { layout, icons: icons.slice(0, 2), ...base } : undefined;
    case "duo":
      if (icons.length >= 2) return { layout, icons: icons.slice(0, 2), ...base };
      return icons.length ? { layout: "hero", icons: icons.slice(0, 1), ...base } : undefined;
    case "place":
      return { layout, icons: ["pin", ...icons.filter((k) => k !== "pin").slice(0, 1)], ...base };
    case "orbit":
      if (icons.length >= 3) return { layout, icons: icons.slice(0, 5), ...base };
      layout = icons.length >= 2 ? "duo" : "hero";
      return icons.length ? { layout, icons: icons.slice(0, layout === "duo" ? 2 : 1), ...base } : undefined;
    case "alert":
      return { layout, icons: icons.length ? icons.slice(0, 1) : ["siren"], text: x.text ?? undefined, ...base };
    case "stat":
      return typeof x.value === "number" && Number.isFinite(x.value)
        ? {
            layout,
            icons: icons.slice(0, 1),
            value: x.value,
            unit: x.unit ?? undefined,
            label: x.label ?? undefined,
            context: x.context ?? undefined,
            ...base
          }
        : undefined;
    case "compare":
      return items && items.length >= 2
        ? { layout, icons: [], items: items.slice(0, 2), context: x.context ?? undefined, ...base }
        : undefined;
    case "steps":
      return items && items.length >= 2 ? { layout, icons: [], items: items.slice(0, 4), ...base } : undefined;
    case "quote":
      return x.text ? { layout, icons: [], text: x.text, by: x.by ?? undefined, ...base } : undefined;
    case "headline":
      return x.text ? { layout, icons: [], text: x.text, ...base } : undefined;
  }
  return undefined;
}

/** Reparte las escenas en el tiempo: cada una empieza cuando se pronuncia su frase ancla (si existe) y dura hasta la siguiente. */
export function planScenes(
  specs: SceneBase[],
  timeline: { find(n: string[]): number | undefined },
  audioSec: number,
  totalSec: number
): PlannedScene[] {
  const n = specs.length;
  if (!n) return [];
  const starts: number[] = [];
  specs.forEach((sp, k) => {
    const anchored = sp.anchor ? timeline.find([sp.anchor]) : undefined;
    let t = anchored !== undefined ? Math.max(0, anchored - 0.3) : (k / n) * audioSec;
    if (k === 0) t = 0.5;
    if (k > 0) t = Math.max(t, starts[k - 1]! + 1.8);
    starts.push(t);
  });
  const out: PlannedScene[] = [];
  specs.forEach((sp, k) => {
    if (starts[k]! > totalSec - 1.4) return;
    const { anchor: _anchor, ...rest } = sp;
    out.push({ ...rest, start: r3(starts[k]!), end: 0 });
  });
  out.forEach((sc, k) => {
    // tras un concepto el fundido es lento (clase): se solapa ≈ 0,9 s con la siguiente escena en vez de 0,25 s
    const lap = sc.layout === "concept" ? 0.9 : 0.25;
    sc.end = r3(k < out.length - 1 ? out[k + 1]!.start + lap : totalSec);
  });
  return out;
}
