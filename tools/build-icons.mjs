// Genera packages/icons/assets/pro/*.svg y packages/icons/src/catalog-pro.ts a partir de los conjuntos
// Phosphor (MIT) y Material Design Icons (Apache-2.0) de Iconify.
//
//   npm i --no-save @iconify-json/ph@1.2.2 @iconify-json/mdi@1.2.3
//   npx tsx tools/build-icons.mjs
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ICONS as EMOJI } from "../packages/icons/src/emoji-catalog.ts";
import { CONCEPT_MAP, EXTRA_EN, EXTRA_ES, LONG_TAIL } from "./icon-manifest.mjs";

const require = createRequire(import.meta.url);
const dir = process.env.ICON_SETS_DIR ?? "node_modules";
const SETS = { ph: require(`${dir}/@iconify-json/ph/icons.json`), mdi: require(`${dir}/@iconify-json/mdi/icons.json`) };
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../packages/icons");
const strip = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const emojiByKey = new Map(EMOJI.map((e) => [e.key, e]));

function svgOf(src) {
  const [set, name] = src.split(":");
  const ic = set === "ph" ? SETS.ph.icons[`${name}-duotone`] : SETS.mdi.icons[name];
  if (!ic) throw new Error(`No existe ${src}`);
  const vb = set === "ph" ? "0 0 256 256" : "0 0 24 24";
  const body = ic.body.trim();
  if (/<script|onload=|href="https?:|<foreignObject|<image/i.test(body)) throw new Error(`Cuerpo no seguro en ${src}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" fill="currentColor">${body}</svg>\n`;
}

const entries = [];
const used = new Set();
const keys = new Set();
// Un alias solo pertenece al primer icono que lo reclama (los conceptos principales van antes que la cola larga).
const claimed = { es: new Set(), en: new Set() };
const take = (list, bag) => [...new Set(list.map(strip))].filter((a) => a && !bag.has(a) && (bag.add(a), true));
const add = (key, src, category, es, en) => {
  if (keys.has(key) || used.has(src)) return false;
  keys.add(key);
  used.add(src);
  entries.push({ key, src, category, es: take(es, claimed.es), en: take(en, claimed.en) });
  return true;
};

// 1) conceptos (heredan categoría y alias de su emoji)
for (const [key, src] of Object.entries(CONCEPT_MAP)) {
  const e = emojiByKey.get(key);
  if (!e) throw new Error(`Concepto sin emoji: ${key}`);
  if (src)
    add(
      key,
      src,
      e.category,
      [...e.es, ...(EXTRA_ES[key] ? EXTRA_ES[key].split(",") : [])],
      [...e.en, ...(EXTRA_EN[key] ? EXTRA_EN[key].split(",") : []), key.replace(/-/g, " ")]
    );
}
// 2) cola larga
const words = (n) => n.replace(/-/g, " ");
for (const [category, g] of Object.entries(LONG_TAIL)) {
  for (const [set, list] of Object.entries(g)) {
    for (const name of list.split(/\s+/).filter(Boolean)) {
      const src = `${set}:${name}`;
      add(name, src, category === "arrows" ? "symbols" : category, EXTRA_ES[name] ? EXTRA_ES[name].split(",") : [], [
        words(name)
      ]);
    }
  }
}

rmSync(path.join(OUT, "assets/pro"), { recursive: true, force: true });
mkdirSync(path.join(OUT, "assets/pro"), { recursive: true });
for (const e of entries) writeFileSync(path.join(OUT, "assets/pro", `${e.key}.svg`), svgOf(e.src));

const lines = [
  "// Generado por tools/build-icons.mjs a partir de Phosphor Icons (MIT) y Material Design Icons (Apache-2.0) vía Iconify.",
  "// No editar a mano: cambia tools/icon-manifest.mjs y regenera.",
  'import type { IconCategory } from "./emoji-catalog.js";',
  "export interface ProIconDef { key: string; src: string; category: IconCategory; es: string[]; en: string[] }",
  "export const PRO_ICONS: ProIconDef[] = ["
];
for (const e of entries) lines.push(`  ${JSON.stringify(e)},`);
lines.push("];", "");
writeFileSync(path.join(OUT, "src/catalog-pro.ts"), lines.join("\n"));

const byCat = {};
for (const e of entries) byCat[e.category] = (byCat[e.category] ?? 0) + 1;
const withEs = entries.filter((e) => e.es.length).length;
console.log(
  `iconos profesionales: ${entries.length} (ph ${entries.filter((e) => e.src.startsWith("ph:")).length}, mdi ${entries.filter((e) => e.src.startsWith("mdi:")).length}); con alias en español: ${withEs}`
);
console.log(JSON.stringify(byCat));
