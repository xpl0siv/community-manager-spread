import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  checkFeeds,
  feedGroups,
  feedHealth,
  importAtlas,
  listFeeds,
  loadCatalog,
  reloadCatalog,
  saveHealth,
  toOpml
} from "@cms/media-search";
import type { ConfigContext, Flags } from "./types.js";

/** Clave comparable de una URL de feed (sin esquema, `www.` ni barra final) para detectar duplicados. */
const urlKey = (u: string): string =>
  u
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/\/$/, "")
    .toLowerCase();

/** Importa el directorio Atlas Feed (opcional, uso personal) a DATA_ROOT/catalogs. */
export async function importAtlasFeeds({ flags }: ConfigContext): Promise<void> {
  console.log(
    "Atlas Feed (atlasfeed.saynete.com) no declara licencia de reutilización: sus datos NO se incluyen en el repositorio.\nSe descargan a tu carpeta de datos para uso personal (3 peticiones, con pausa). Para uso intensivo, pide permiso al mantenedor."
  );
  const r = await importAtlas({
    pauseMs: 2000,
    onFile: (u, n) => console.log(`  ${u.split("/").pop()}: ${n} entradas`)
  });
  const known = new Set(
    loadCatalog()
      .feeds.filter((f) => f.source !== "atlas")
      .map((f) => urlKey(f.url))
  );
  const dup = r.feeds.filter((f) => known.has(urlKey(f.url))).length;
  console.log(
    `Atlas: ${r.feeds.length} feeds únicos (${dup} ya estaban en el catálogo base) de ${r.files} archivo(s).`
  );
  if ("dry-run" in flags) {
    console.log("(--dry-run: no se guarda nada)");
    return;
  }
  const dir = process.env.CMS_CATALOG_DIR!;
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, "atlas.json"),
    JSON.stringify({
      source: "https://atlasfeed.saynete.com",
      license: "sin licencia declarada (uso personal, no redistribuir)",
      fetchedAt: r.fetchedAt,
      groupKinds: r.groupKinds,
      feeds: r.feeds
    }),
    "utf8"
  );
  console.log(
    `Guardado en ${path.join(dir, "atlas.json")}. Total del catálogo ahora: ${reloadCatalog().feeds.length} feeds.`
  );
}

export async function feedSources(): Promise<void> {
  const c = loadCatalog();
  console.log(`Base : ${c.feeds.filter((f) => f.source !== "atlas").length} feeds · ${c.source} (${c.license})`);
  for (const e of c.extras)
    console.log(
      `Extra: ${e.name} · ${e.count} feeds · licencia: ${e.license}${e.fetchedAt ? ` · descargado ${e.fetchedAt.slice(0, 10)}` : ""}`
    );
  if (!c.extras.length) console.log("Extra: ninguno (añade Atlas con `feeds:import-atlas`)");
}

export async function feedGroupsList({ flags }: ConfigContext): Promise<void> {
  const cat = loadCatalog();
  console.log(`Catálogo: ${cat.feeds.length} feeds · ${cat.source} (${cat.license})\n`);
  for (const kind of ["country", "topic"] as const) {
    console.log(kind === "country" ? "PAÍSES (prensa generalista)" : "TEMAS");
    console.log(
      feedGroups(flags.all !== undefined)
        .filter((g) => g.kind === kind)
        .map((g) => `  ${g.name} (${g.count})`)
        .join("\n")
    );
  }
}

/**
 * Selección común de list/check/export: list/export solo los validados como utilizables (A/B); check, todos (para poder
 * validarlos). `--all-grades` y `--unchecked` amplían el listado.
 */
function selectFeeds(cmd: string, flags: Flags, pos: string[]): ReturnType<typeof listFeeds> {
  const only = cmd !== "feeds:check" && flags["all-grades"] === undefined;
  return listFeeds({
    group: flags.group,
    category: flags.category,
    lang: flags.lang,
    q: (flags.q ?? pos.join(" ")) || undefined,
    includeNonNews: flags.all !== undefined,
    onlyUsable: only,
    unchecked: flags.unchecked !== undefined
  });
}

async function exportFeeds(sel: ReturnType<typeof listFeeds>, flags: Flags): Promise<void> {
  const xml = toOpml(sel, flags.group ?? "Media Factory");
  if (flags.out) {
    await writeFile(flags.out, xml, "utf8");
    console.log(`${sel.length} feeds → ${flags.out}`);
  } else process.stdout.write(xml);
}

function printFeeds(sel: ReturnType<typeof listFeeds>): void {
  const hl = feedHealth().grades;
  sel.forEach((f) =>
    console.log(
      `${f.id}  ${hl.get(f.id) ?? "?"}  ${f.title}  [${f.groups.join(", ")}${f.lang ? ` · ${f.lang}` : ""}]\n    ${f.url}`
    )
  );
  console.log(`\n${sel.length} feeds`);
}

/** Resumen de la comprobación: cuántos responden, reparto por nota y guardado de la validación. */
function summarizeCheck(res: Awaited<ReturnType<typeof checkFeeds>>): void {
  const ok = res.filter((r) => r.ok);
  console.log(
    `\n${ok.length}/${res.length} responden · ${ok.filter((r) => (r.fullText ?? 0) > 0).length} con texto completo en alguna entrada`
  );
  const g = (x: string) => res.filter((r) => r.grade === x).length;
  console.log(
    `Calidad: A (texto completo y activo) ${g("A")} · B (activo, con resumen) ${g("B")} · C (pocas entradas o antiguo) ${g("C")} · X (no responde) ${g("X")}`
  );
  const saved = saveHealth(res);
  if (saved)
    console.log(
      `Catálogo filtrado: a partir de ahora feeds:list, feeds:subscribe y dev solo ofrecen los feeds con nota A/B (${feedHealth().grades.size} validados; los demás se ven con --all-grades). Guardado en ${saved}`
    );
}

async function checkSelection(sel: ReturnType<typeof listFeeds>, flags: Flags): Promise<void> {
  const limit = flags.limit === "all" || flags.limit === "0" ? sel.length : Number(flags.limit ?? 40);
  const part = sel.slice(0, limit);
  console.log(`Comprobando ${part.length} de ${sel.length} feeds (GET público, 6 en paralelo)…`);
  const res = await checkFeeds(part, {
    deep: flags.deep !== undefined,
    onResult: (r) =>
      console.log(
        `${r.ok ? "OK   " : "FALLA"} ${r.title.slice(0, 44).padEnd(44)} ${r.grade} ${r.ok ? `${r.items} entradas${r.fullText ? `, ${r.fullText} con texto completo` : ""}${r.newestDays !== undefined ? `, última hace ${r.newestDays} d` : ""}` : r.error}  (${r.ms} ms)`
      )
  });
  summarizeCheck(res);
  if (flags.out) {
    await writeFile(flags.out, JSON.stringify({ checkedAt: new Date().toISOString(), results: res }, null, 1), "utf8");
    console.log(
      `Informe guardado en ${flags.out}. Suscribe solo los buenos con: feeds:subscribe --report ${flags.out} --grade B`
    );
  }
}

/** `feeds:list`, `feeds:check` y `feeds:export` comparten la selección; el nombre del comando decide qué se hace con ella. */
export async function feedSelection({ cmd, pos, flags }: ConfigContext): Promise<void> {
  const sel = selectFeeds(cmd, flags, pos);
  if (cmd === "feeds:export") return exportFeeds(sel, flags);
  if (cmd === "feeds:list") return printFeeds(sel);
  return checkSelection(sel, flags);
}
