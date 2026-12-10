// Precalienta los datos de clubes: guarda el índice (id, liga, región, URL del escudo, color) y descarga los escudos del catálogo en
// <DATA_ROOT>/badges, para que un marcador o una tabla no tengan que buscarlos en la API. Los escudos NO se suben al repositorio (marcas
// de los clubes). Uso: npm run sports:warm [-- es en it de fr ...]  (regiones; por defecto todas). Se puede repetir: lo ya guardado se salta.
import { existsSync } from "node:fs";
import path from "node:path";
import { buildClubIndex, fetchBadge, loadClubIndex } from "../packages/sports/src/index.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const dir = path.join(process.env.DATA_ROOT || "data", "badges");
const regions = process.argv.slice(2);
const r = await buildClubIndex(dir, { apiKey: process.env.SPORTSDB_API_KEY || undefined, log: (m) => console.log(m) });
console.log(`Índice: ${r.total} clubes (${r.added} nuevos); sin datos: ${r.missing.join(", ") || "ninguno"}`);
const idx = await loadClubIndex(dir);
let ok = 0,
  total = 0;
for (const e of idx.values()) {
  if (regions.length && !regions.includes(e.region)) continue;
  total++;
  if (await fetchBadge(e.strBadge, e.name, dir, { log: (m) => console.log(m) })) ok++;
}
console.log(`Escudos: ${ok}/${total} en ${dir}`);
process.exit(ok === total && !r.missing.length ? 0 : 1);
