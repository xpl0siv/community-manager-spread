import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { getFeedSubscriptions, saveFeedSubscriptions } from "@cms/database";
import {
  checkFeeds,
  importId,
  isSafeFeedUrl,
  loadCatalog,
  normUrl,
  parseFeedList,
  saveHealth,
  saveImported,
  toCatalogFeed,
  type FeedCheck,
  type FetchDeps,
  type ImportEntry
} from "@cms/media-search";

/**
 * Importar una lista de feeds (OPML o una URL por línea) desde /admin → Feeds, con comprobación SEGURA y de calidad:
 *   1. vista previa (sin ninguna petición): qué es nuevo, qué ya está y qué URL no se acepta (solo http/https en puertos estándar y dominios públicos);
 *   2. comprobación en el servidor, de 20 en 20, con las mismas protecciones SSRF que la lectura de feeds (DNS público, redirecciones una a una,
 *      tamaño y tiempo máximos, cortesía con cada servidor) y nota A/B/C/X;
 *   3. guardado: solo lo que el SERVIDOR ha comprobado (la nota no la manda el navegador), por defecto A y B.
 */
const MAX_TEXT = 1_000_000;
const MAX_URLS = 300;
const BATCH = 20;
const TTL_MS = 30 * 60_000;
const MAX_SUBS = 200;

/** Solo tests: sustituye `fetch` y el DNS en las comprobaciones. */
export const feedImportDeps: Pick<FetchDeps, "fetch" | "lookup"> = {};

interface Checked {
  at: number;
  entry: ImportEntry;
  result: FeedCheck;
}

const str = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;

export function registerFeedImport(app: FastifyInstance, pool: Pool) {
  const checked = new Map<string, Checked>();
  let busy = false;
  const prune = () => {
    const now = Date.now();
    for (const [k, v] of checked) if (now - v.at > TTL_MS) checked.delete(k);
  };
  const entryOf = (raw: unknown): ImportEntry | undefined => {
    const o = raw as { url?: unknown; title?: unknown; folder?: unknown } | null;
    const url = str(o?.url, 500);
    return url ? { url, title: str(o?.title, 120), folder: str(o?.folder, 60) } : undefined;
  };

  // 1) vista previa: sin red
  app.post<{ Body: { text?: unknown } }>("/v1/admin/feeds/import/preview", async (req, reply) => {
    const text = req.body?.text;
    if (typeof text !== "string" || !text.trim()) return reply.code(400).send({ error: "text_required" });
    if (text.length > MAX_TEXT) return reply.code(413).send({ error: "text_too_large", limit: MAX_TEXT });
    const parsed = parseFeedList(text, MAX_URLS);
    const catalog = new Map(loadCatalog().feeds.map((f) => [normUrl(f.url), f]));
    const seen = new Set<string>();
    const items = parsed.entries.map((e) => {
      const key = normUrl(e.url);
      let status: "new" | "exists" | "duplicate" | "unsafe" = "new";
      let reason: string | undefined;
      if (!isSafeFeedUrl(e.url)) {
        status = "unsafe";
        reason = "URL no permitida: solo http/https en puertos estándar, con dominio público y sin credenciales";
      } else if (seen.has(key)) status = "duplicate";
      else if (catalog.has(key)) status = "exists";
      seen.add(key);
      const known = catalog.get(key);
      return {
        id: importId(e.url),
        url: e.url,
        title: e.title ?? null,
        folder: e.folder ?? null,
        status,
        reason: reason ?? null,
        existsId: known?.id ?? null
      };
    });
    const count = (s: string) => items.filter((i) => i.status === s).length;
    return {
      kind: parsed.kind,
      truncated: parsed.truncated,
      limit: MAX_URLS,
      items,
      counts: { new: count("new"), exists: count("exists"), duplicate: count("duplicate"), unsafe: count("unsafe") }
    };
  });

  // 2) comprobación de calidad (en el servidor, con las protecciones SSRF)
  app.post<{ Body: { entries?: unknown; deep?: unknown } }>("/v1/admin/feeds/import/check", async (req, reply) => {
    const raw = req.body?.entries;
    if (!Array.isArray(raw) || !raw.length || raw.length > BATCH)
      return reply.code(400).send({ error: `entries_must_be_1_to_${BATCH}` });
    const entries = raw.map(entryOf);
    if (entries.some((e) => !e)) return reply.code(400).send({ error: "entry_invalid" });
    const list = entries as ImportEntry[];
    const unsafe = list.filter((e) => !isSafeFeedUrl(e.url));
    if (unsafe.length)
      return reply.code(400).send({ error: "unsafe_feed_url", urls: unsafe.slice(0, 5).map((e) => e.url) });
    if (busy) return reply.code(409).send({ error: "check_in_progress" });
    busy = true;
    try {
      prune();
      const feeds = list.map((e) => toCatalogFeed(e));
      const results = await checkFeeds(feeds, { deep: req.body?.deep === true, concurrency: 4, ...feedImportDeps });
      const out = results.map((r) => {
        const e = list.find((x) => importId(x.url) === r.id)!;
        checked.set(normUrl(e.url), { at: Date.now(), entry: e, result: r });
        return {
          id: r.id,
          url: e.url,
          ok: r.ok,
          grade: r.grade ?? "X",
          items: r.items ?? 0,
          fullText: r.fullText ?? 0,
          newestDays: r.newestDays ?? null,
          text: r.text ?? null,
          error: r.error ?? null,
          redirect: r.redirect ?? null
        };
      });
      return { checked: out.length, results: out };
    } finally {
      busy = false;
    }
  });

  // 3) guardar lo comprobado (la nota sale del servidor, no del navegador)
  app.post<{ Body: { urls?: unknown; includeC?: unknown; subscribe?: unknown } }>(
    "/v1/admin/feeds/import/commit",
    async (req, reply) => {
      const { urls, includeC, subscribe } = req.body ?? {};
      if (!Array.isArray(urls) || !urls.length || urls.length > MAX_URLS || urls.some((u) => typeof u !== "string"))
        return reply.code(400).send({ error: "urls_invalid" });
      const dir = process.env.CMS_CATALOG_DIR;
      if (!dir)
        return reply
          .code(503)
          .send({ error: "catalog_dir_missing", message: "Define CMS_CATALOG_DIR para guardar feeds propios." });
      prune();
      const wanted = [...new Set(urls as string[])].map((u) => checked.get(normUrl(u)));
      if (wanted.some((c) => !c))
        return reply.code(400).send({
          error: "not_checked",
          message: "Alguna URL no se ha comprobado (o la comprobación caducó): vuelve a comprobarla."
        });
      const ok = (wanted as Checked[]).filter(
        (c) => c.result.grade === "A" || c.result.grade === "B" || (includeC === true && c.result.grade === "C")
      );
      const skipped = wanted.length - ok.length;
      if (!ok.length) return reply.send({ imported: 0, skipped, subscribed: 0 });
      saveImported(
        ok.map((c) => toCatalogFeed(c.entry)),
        dir
      );
      saveHealth(
        ok.map((c) => c.result),
        dir
      );
      let subscribed = 0;
      if (subscribe === true) {
        const cur = await getFeedSubscriptions(pool);
        // n8n sigue las redirecciones sin validarlas: un feed que salta a otro sitio se guarda, pero NO se suscribe solo
        const direct = ok.filter((c) => !c.result.redirect);
        const next = [...new Set([...cur.ids, ...direct.map((c) => importId(c.entry.url))])].slice(0, MAX_SUBS);
        subscribed = next.length - cur.ids.length;
        await saveFeedSubscriptions(pool, { ids: next, maxItems: cur.maxItems }, "admin-panel");
      }
      await pool.query(
        "INSERT INTO audit_logs (actor, action, target, detail) VALUES ('admin-panel','feeds.import','catalog',$1)",
        [
          JSON.stringify({
            imported: ok.length,
            skipped,
            subscribed,
            redirected: ok.filter((c) => c.result.redirect).length
          })
        ]
      );
      for (const c of ok) checked.delete(normUrl(c.entry.url));
      return { imported: ok.length, skipped, subscribed, redirected: ok.filter((c) => c.result.redirect).length };
    }
  );
}
