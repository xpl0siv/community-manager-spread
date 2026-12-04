import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { CONCEPT_MAP, LONG_TAIL } from "./icon-manifest.mjs";
const require = createRequire(import.meta.url);
const dir = process.env.ICON_SETS_DIR ?? "node_modules";
const sets = { ph: require(`${dir}/@iconify-json/ph/icons.json`), mdi: require(`${dir}/@iconify-json/mdi/icons.json`) };
const has = (set, name) => (set === "ph" ? !!sets.ph.icons[`${name}-duotone`] : !!sets.mdi.icons[name]);
const missing = [];
for (const [k, v] of Object.entries(CONCEPT_MAP))
  if (v) {
    const [s, n] = v.split(":");
    if (!has(s, n)) missing.push(`concept ${k} → ${v}`);
  }
let tail = 0;
for (const [cat, g] of Object.entries(LONG_TAIL))
  for (const [s, list] of Object.entries(g))
    for (const n of list.split(/\s+/).filter(Boolean)) {
      tail++;
      if (!has(s, n)) missing.push(`tail ${cat} ${s}:${n}`);
    }
console.log(
  "conceptos",
  Object.keys(CONCEPT_MAP).length,
  "(con icono pro:",
  Object.values(CONCEPT_MAP).filter(Boolean).length + ")",
  "cola larga (con repeticiones)",
  tail
);
console.log("INEXISTENTES:", missing.length);
console.log(missing.join("\n"));
