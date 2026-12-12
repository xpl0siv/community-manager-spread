import { readFile } from "node:fs/promises";
import { getFeedSubscriptions, saveFeedSubscriptions } from "@cms/database";
import { feedHealth, listFeeds, loadCatalog } from "@cms/media-search";
import type { DbContext, Flags, Pool } from "./types.js";

type Subs = Awaited<ReturnType<typeof getFeedSubscriptions>>;
type CatalogById = Map<string, ReturnType<typeof loadCatalog>["feeds"][number]>;

function printSubscriptions(cur: Subs, byId: CatalogById): void {
  console.log(
    `${cur.ids.length} suscripciones · hasta ${cur.maxItems} noticias nuevas por feed y ejecución del workflow de n8n`
  );
  for (const id of cur.ids) {
    const f = byId.get(id);
    console.log(`  ${id}  ${f ? `${f.title}  [${f.groups.join(", ")}]` : "(ya no está en el catálogo)"}`);
  }
}

async function unsubscribe(pool: Pool, cur: Subs, pos: string[], flags: Flags, maxItems: number): Promise<void> {
  const rm = flags.all !== undefined ? new Set(cur.ids) : new Set(pos);
  await saveFeedSubscriptions(pool, { ids: cur.ids.filter((x) => !rm.has(x)), maxItems }, "cli");
  console.log(`Quedan ${cur.ids.filter((x) => !rm.has(x)).length} suscripciones.`);
}

/** Ids explícitos (validados contra el catálogo) o, sin ellos, los que cumplan los filtros. */
function pickFeedIds(pos: string[], flags: Flags, byId: CatalogById): string[] {
  const picked = pos.length
    ? pos.filter((id) => byId.has(id))
    : listFeeds({
        onlyUsable: flags["all-grades"] === undefined,
        unchecked: flags.unchecked !== undefined,
        group: flags.group,
        category: flags.category,
        lang: flags.lang,
        q: flags.q,
        includeNonNews: flags.all !== undefined
      }).map((f) => f.id);
  if (pos.length && picked.length !== pos.length)
    throw new Error(`Ids desconocidos: ${pos.filter((id) => !byId.has(id)).join(", ")}`);
  return picked;
}

/** Solo feeds con calidad suficiente (A > B > C): de tu informe de feeds:check o, sin --report, de la validación incluida. */
async function filterByGrade(picked: string[], flags: Flags): Promise<string[]> {
  const rank: Record<string, number> = { A: 3, B: 2, C: 1, X: 0 },
    min = rank[(flags.grade ?? "B").toUpperCase()] ?? 2;
  const grades = flags.report
    ? new Map(
        (JSON.parse(await readFile(flags.report, "utf8")) as { results: { id: string; grade?: string }[] }).results.map(
          (r) => [r.id, r.grade ?? "X"]
        )
      )
    : feedHealth().grades;
  if (!grades.size)
    throw new Error(
      "No hay datos de calidad: ejecuta feeds:check --limit all --out informe.json y usa --report informe.json"
    );
  const kept = picked.filter((id) => (rank[grades.get(id) ?? ""] ?? -1) >= min);
  console.log(
    `${flags.report ? `Informe ${flags.report}` : `Validación incluida (${feedHealth().checkedAt?.slice(0, 10)})`}: ${kept.length} de ${picked.length} feeds con calidad ≥ ${(flags.grade ?? "B").toUpperCase()}.`
  );
  return kept;
}

async function subscribe(ctx: DbContext, cur: Subs, byId: CatalogById, maxItems: number): Promise<void> {
  const { pos, flags, pool } = ctx;
  let pool2 = pickFeedIds(pos, flags, byId);
  const picked = pool2;
  if (flags.report || flags.grade) pool2 = await filterByGrade(picked, flags);
  const limited = pool2.slice(0, Number(flags.limit ?? 50));
  const ids = [...new Set([...(flags.replace !== undefined ? [] : cur.ids), ...limited])].slice(0, 200);
  if (!limited.length) throw new Error("Ningún feed coincide: usa feeds:list para ver ids y filtros");
  await saveFeedSubscriptions(pool, { ids, maxItems }, "cli");
  console.log(
    `Suscrito a ${limited.length} feeds (total ${ids.length}, máx. ${maxItems} noticias nuevas por feed y ejecución).\nEl workflow de n8n los lee de GET /v1/feeds/subscriptions. Compruébalos antes con: feeds:check --group <…>`
  );
}

/** `feeds:subscribe`, `feeds:subscriptions` y `feeds:unsubscribe`: eligen qué feeds sondea el workflow de n8n. */
export async function feedSubscriptions(ctx: DbContext): Promise<void> {
  const { cmd, pos, flags, pool } = ctx;
  const cur = await getFeedSubscriptions(pool);
  const byId: CatalogById = new Map(loadCatalog().feeds.map((f) => [f.id, f]));
  if (cmd === "feeds:subscriptions") return printSubscriptions(cur, byId);
  const maxItems = flags["max-items"] ? Number(flags["max-items"]) : cur.maxItems;
  if (cmd === "feeds:unsubscribe") return unsubscribe(pool, cur, pos, flags, maxItems);
  return subscribe(ctx, cur, byId, maxItems);
}
