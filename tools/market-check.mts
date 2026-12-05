// Comprueba, instrumento a instrumento, si se pueden descargar las series (sin caché). Uso: npm run market:check [-- ID ...]
import { INSTRUMENTS, fetchSeries } from "../packages/market/src/index.js";

const want = process.argv.slice(2).map((s) => s.toUpperCase());
const list = INSTRUMENTS.filter(
  (i) => !want.length || want.includes(i.id.toUpperCase()) || want.includes(i.ticker.toUpperCase())
);
let ok = 0;
for (const i of list) {
  try {
    const s = await fetchSeries(i, 90, { twelveDataKey: process.env.TWELVE_DATA_API_KEY });
    ok++;
    console.log(`OK   ${i.ticker.padEnd(6)} ${s.source} ${s.closes.length} cierres hasta ${s.asOf}`);
  } catch (e) {
    console.log(`FALLA ${i.ticker.padEnd(6)} ${(e as Error).message}`);
  }
  await new Promise((r) => setTimeout(r, 400));
}
console.log(`\n${ok}/${list.length} correctos`);
process.exit(ok === list.length ? 0 : 1);
