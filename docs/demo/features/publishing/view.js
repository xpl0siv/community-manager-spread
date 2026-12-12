import { api } from "../../core/api.js";
import { el } from "../../core/dom.js";
import { deepLink, setBadge } from "../../core/router.js";
import * as kitMod from "./kit.js";
import * as contribMod from "./contribution.js";
import * as calMod from "./calendar.js";
import * as listMod from "./list.js";
import * as paintMod from "./paint.js";

export async function publicaciones() {
  const [{ items }, cal, fails] = await Promise.all([
    api("/v1/publications"),
    api("/v1/admin/calendar?days=120"),
    api("/v1/admin/failures").catch(() => ({ items: [], byDay: [] }))
  ]);
  const S = { mode: "list", st: deepLink.pubSt || "", platform: "", month: null, day: null },
    root = el("div", {}),
    body = el("div", { "aria-live": "polite" }),
    bar = el("div", { class: "card" });
  deepLink.pubSt = null;
  const ackPub = (kind, ids, undo) => kitMod.ackPub(PB, kind, ids, undo);
  const platforms = [...new Set(items.map((p) => p.platform))].sort();
  // Publicada pero sin enlace: TikTok no devuelve enlace a las publicaciones privadas (una app sin auditar solo publica en privado)
  const publishedNote = (p) => kitMod.publishedNote(PB, p);
  const link = (u) => kitMod.link(PB, u);
  // ---- Calendario: mes navegable + gráfico de aportación por red (estilo «contribuciones», últimos 120 días) ----
  const MES = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre"
  ];
  const DOW = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
  const ABBR = {
    youtube: "YT",
    facebook: "FB",
    instagram: "IG",
    linkedin: "LI",
    x: "X",
    twitter: "X",
    tiktok: "TT",
    telegram: "TG"
  };
  const ab = (p) => kitMod.ab(PB, p);
  const key = (d) => kitMod.key(PB, d);
  // day → platform → {ok, fail, other}; las fechas son las del servidor (UTC)
  const data = new Map();
  for (const r of cal.items) {
    const m = data.get(r.day) || new Map();
    const c = m.get(r.platform) || { ok: 0, fail: 0, other: 0 };
    if (r.status === "PUBLISHED") c.ok += r.n;
    else if (r.status === "FAILED") c.fail += r.n;
    else c.other += r.n;
    m.set(r.platform, c);
    data.set(r.day, m);
  }
  const genFail = new Map(fails.byDay.map((x) => [x.day, x.n]));
  const total = (day) => kitMod.total(PB, day);
  const lvl = (n) => kitMod.lvl(PB, n);
  const contribution = () => contribMod.contribution(PB);
  const calendar = () => calMod.calendar(PB);
  // Noticias que fallaron ANTES de publicar (guion o vídeo sin generar): también son «Fallidas»
  const genRows = () => listMod.genRows(PB);
  const list = () => listMod.list(PB);
  const paint = () => paintMod.paint(PB);
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const PB = {
    S,
    ABBR,
    genFail,
    data,
    cal,
    key,
    total,
    lvl,
    ab,
    MES,
    paint,
    DOW,
    contribution,
    fails,
    ackPub,
    items,
    genRows,
    link,
    publishedNote,
    bar,
    platforms,
    body,
    list,
    calendar
  };
  root.append(bar, body);
  paint();
  setBadge(
    "publicaciones",
    items.filter((p) => p.status === "UNKNOWN" || (p.status === "FAILED" && !p.acked)).length +
      fails.items.filter((f) => !f.acked).length
  );
  return root;
}
