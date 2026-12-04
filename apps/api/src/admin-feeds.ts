import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { getFeedSubscriptions, saveFeedSubscriptions } from "@cms/database";
import { registerFeedImport } from "./admin-feeds-import.js";
import {
  checkFeeds,
  feedGroups,
  feedHealth,
  isSafeFeedUrl,
  listFeeds,
  loadCatalog,
  saveHealth,
  type FeedGrade
} from "@cms/media-search";

/**
 * Gestor de feeds de /admin: tabla con búsqueda, filtros, ordenación y paginación en el SERVIDOR (el catálogo puede crecer a miles de
 * feeds con Atlas), suscripciones para n8n en bloque y validación de una selección. Todo detrás de la API key.
 */
const MAX_SUBS = 200;
const ID = /^[0-9a-z]{6,16}$/;
const GRADE_RANK: Record<string, number> = { A: 0, B: 1, C: 2, X: 3, "": 4 };

export interface FeedRow {
  id: string;
  title: string;
  url: string;
  lang: string;
  country: string;
  category: string;
  groups: string[];
  source: string;
  grade: FeedGrade | "";
  items: number | null;
  fullText: number | null;
  newestDays: number | null;
  text: string | null;
  subscribed: boolean;
}

export function registerAdminFeeds(app: FastifyInstance, pool: Pool) {
  registerFeedImport(app, pool);
  let checking = false;
  const rows = async (): Promise<{ all: FeedRow[]; maxItems: number; checkedAt?: string }> => {
    const subs = await getFeedSubscriptions(pool);
    const sub = new Set(subs.ids);
    const h = feedHealth();
    const all = loadCatalog().feeds.map((f): FeedRow => {
      const d = h.detail.get(f.id);
      return {
        id: f.id,
        title: f.title,
        url: f.url,
        lang: f.lang ?? "",
        country: f.country ?? "",
        category: f.category,
        groups: f.groups,
        source: f.source ?? "base",
        grade: h.grades.get(f.id) ?? "",
        items: d ? d[0] : null,
        fullText: d ? d[1] : null,
        newestDays: d ? d[2] : null,
        text: d ? d[3] : null,
        subscribed: sub.has(f.id)
      };
    });
    return { all, maxItems: subs.maxItems, checkedAt: h.userCheckedAt ?? h.checkedAt };
  };

  app.get<{ Querystring: Record<string, string | undefined> }>("/v1/admin/feeds", async (req) => {
    const q = req.query;
    const { all, maxItems, checkedAt } = await rows();
    // búsqueda de texto con el mismo criterio que el catálogo (sin tildes, título/URL/grupos/etiquetas)
    const matching = q.q
      ? new Set(listFeeds({ q: q.q.slice(0, 80), includeNonNews: true }).map((f) => f.id))
      : undefined;
    const g = q.grade ?? "usable";
    let list = all.filter(
      (r) =>
        (!matching || matching.has(r.id)) &&
        (!q.group || r.groups.includes(q.group)) &&
        (!q.lang || r.lang === q.lang) &&
        (!q.category || r.category === q.category) &&
        (q.subscribed === "1" ? r.subscribed : q.subscribed === "0" ? !r.subscribed : true) &&
        (g === "all"
          ? true
          : g === "usable"
            ? r.grade === "A" || r.grade === "B"
            : g === "none"
              ? r.grade === ""
              : r.grade === g)
    );
    const total = list.length;
    const dir = q.dir === "desc" ? -1 : 1,
      key = q.sort ?? "grade";
    const val = (r: FeedRow): string | number => {
      switch (key) {
        case "title":
          return r.title.toLowerCase();
        case "lang":
          return r.lang;
        case "country":
          return r.country || r.groups[0] || "";
        case "category":
          return r.category;
        case "items":
          return r.items ?? -1;
        case "fullText":
          return r.fullText ?? -1;
        case "newestDays":
          return r.newestDays ?? 1e9;
        case "subscribed":
          return r.subscribed ? 0 : 1;
        default:
          return GRADE_RANK[r.grade] ?? 4;
      }
    };
    list = [...list].sort((a, b) => {
      const x = val(a),
        y = val(b);
      return (
        (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * dir ||
        a.title.localeCompare(b.title)
      );
    });
    const size = Math.min(100, Math.max(5, Number(q.size) || 25)),
      pages = Math.max(1, Math.ceil(total / size)),
      page = Math.min(pages, Math.max(1, Number(q.page) || 1));
    // facetas globales (para los chips y desplegables), no dependen de los filtros activos
    const count = (f: (r: FeedRow) => boolean) => all.filter(f).length;
    return {
      total,
      page,
      pages,
      size,
      items: list.slice((page - 1) * size, page * size),
      maxItems,
      limit: MAX_SUBS,
      checkedAt,
      facets: {
        all: all.length,
        usable: count((r) => r.grade === "A" || r.grade === "B"),
        A: count((r) => r.grade === "A"),
        B: count((r) => r.grade === "B"),
        C: count((r) => r.grade === "C"),
        X: count((r) => r.grade === "X"),
        none: count((r) => r.grade === ""),
        subscribed: count((r) => r.subscribed)
      },
      groups: feedGroups(true)
        .map((x) => ({ name: x.name, kind: x.kind, count: x.count }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      langs: [...new Set(all.map((r) => r.lang).filter(Boolean))].sort(),
      categories: [...new Set(all.map((r) => r.category))].sort()
    };
  });

  app.post<{ Body: { ids?: unknown; action?: unknown; maxItems?: unknown } }>(
    "/v1/admin/feeds/subscribe",
    async (req, reply) => {
      const { ids, action, maxItems } = req.body ?? {};
      if (!Array.isArray(ids) || ids.length > 500 || ids.some((x) => typeof x !== "string" || !ID.test(x)))
        return reply.code(400).send({ error: "ids_invalid" });
      if (action !== "add" && action !== "remove" && action !== "set_max")
        return reply.code(400).send({ error: "action_must_be_add_remove_or_set_max" });
      const byId = new Map(loadCatalog().feeds.map((f) => [f.id, f]));
      const cur = await getFeedSubscriptions(pool);
      const n = maxItems === undefined ? cur.maxItems : Number(maxItems);
      if (!Number.isInteger(n) || n < 1 || n > 20) return reply.code(400).send({ error: "maxItems_must_be_1_to_20" });
      let next = cur.ids;
      if (action === "add") {
        const want = [...new Set(ids as string[])].filter((id) => byId.has(id));
        const unsafe = want.filter((id) => !isSafeFeedUrl(byId.get(id)!.url));
        if (unsafe.length) return reply.code(400).send({ error: "unsafe_feed_url", ids: unsafe.slice(0, 10) });
        next = [...new Set([...cur.ids, ...want])];
        if (next.length > MAX_SUBS)
          return reply.code(400).send({ error: "too_many_subscriptions", limit: MAX_SUBS, would_be: next.length });
      } else if (action === "remove") {
        const rm = new Set(ids as string[]);
        next = cur.ids.filter((id) => !rm.has(id));
      }
      await saveFeedSubscriptions(pool, { ids: next, maxItems: n }, "admin-panel");
      return { subscribed: next.length, maxItems: n, limit: MAX_SUBS };
    }
  );

  // Valida una selección (≤ 25 feeds) desde el servidor, con las mismas protecciones SSRF que la lectura de feeds; guarda la nota.
  app.post<{ Body: { ids?: unknown; deep?: unknown } }>("/v1/admin/feeds/check", async (req, reply) => {
    const { ids, deep } = req.body ?? {};
    if (!Array.isArray(ids) || !ids.length || ids.length > 25 || ids.some((x) => typeof x !== "string" || !ID.test(x)))
      return reply.code(400).send({ error: "ids_must_be_1_to_25" });
    if (checking) return reply.code(409).send({ error: "check_in_progress" });
    const byId = new Map(loadCatalog().feeds.map((f) => [f.id, f]));
    const feeds = [...new Set(ids as string[])].flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []));
    checking = true;
    try {
      const res = await checkFeeds(feeds, { deep: deep === true, concurrency: 4 });
      saveHealth(res);
      return {
        checked: res.length,
        results: res.map((r) => ({
          id: r.id,
          ok: r.ok,
          grade: r.grade,
          items: r.items ?? 0,
          fullText: r.fullText ?? 0,
          newestDays: r.newestDays ?? null,
          text: r.text ?? null,
          error: r.error ?? null
        }))
      };
    } finally {
      checking = false;
    }
  });
}
