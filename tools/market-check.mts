// Comprueba, instrumento a instrumento, si se pueden descargar las series (sin caché). Uso: npm run market:check [-- ID ...]
import { existsSync } from "node:fs";
import { INSTRUMENTS, fetchSeries } from "../packages/market/src/index.js";

if (existsSync(".env")) process.loadEnvFile(".env"); // misma clave que usa la aplicación
const want = process.argv.slice(2).map((s) => s.toUpperCase());
const list = INSTRUMENTS.filter(
  (i) => !want.length || want.includes(i.id.toUpperCase()) || want.includes(i.ticker.toUpperCase())
);
let ok = 0;
for (const i of list) {
  try {
    const s = await fetchSeries(i, 90, { twelveDataKey: process.env.TWELVEDATA_API_KEY || undefined });
    ok++;
    console.log(`OK   ${i.ticker.padEnd(6)} ${s.source} ${s.closes.length} cierres hasta ${s.asOf}`);
  } catch (e) {
    console.log(`FALLA ${i.ticker.padEnd(6)} ${(e as Error).message}`);
  }
  await new Promise((r) => setTimeout(r, i.provider === "twelvedata" ? 8000 : 400)); // Twelve Data gratuito: ~8 peticiones/min
}
console.log(`\n${ok}/${list.length} correctos`);
process.exit(ok === list.length ? 0 : 1);
