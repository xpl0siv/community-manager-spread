"use strict";
// Todo el contenido dinámico se inserta con textContent (nodos de texto); no se genera HTML a partir de datos.
const $ = (s) => document.querySelector(s);
const el = (tag, props, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k === "class") n.className = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const store = { get: () => { try { return sessionStorage.getItem("cms-key") || ""; } catch { return ""; } }, set: (v) => { try { v ? sessionStorage.setItem("cms-key", v) : sessionStorage.removeItem("cms-key"); } catch { /* sin almacenamiento */ } } };
let key = store.get();
const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2600); };

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { "x-api-key": key, ...(opts.body ? { "content-type": "application/json" } : {}) } });
  if (r.status === 401) { key = ""; store.set(""); render(); throw new Error("Clave incorrecta"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
const post = (path, body) => api(path, { method: "POST", body: JSON.stringify(body ?? {}) });
const when = (s) => new Date(s).toLocaleString();
const tag = (s) => el("span", { class: `tag ${s}` }, s);


// ---- gráficos sin librerías: SVG creado con createElementNS y barras con propiedades CSSOM (compatible con la CSP estricta) ----
const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v)); for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c))); return n; };
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const SPREAD = [["S", "Source", "Recibidas"], ["P", "Plan", "Con guion"], ["R", "Review", "Aprobadas"], ["E", "Encode", "Con vídeo"], ["D", "Distribute", "Publicadas"]];
const FUNNEL_KEYS = ["received", "planned", "approved", "rendered", "published"];

function bar(value, max, cls) { const b = el("div", { class: `bar ${cls || ""}` }); b.style.width = `${Math.max(max ? (value / max) * 100 : 0, value ? 2 : 0)}%`; return el("div", { class: "track" }, b); }
function ring(p, label) {
  const r = 26, c = 2 * Math.PI * r;
  return svg("svg", { viewBox: "0 0 64 64", width: 64, height: 64, role: "img", "aria-label": `${label}: ${p}%` },
    svg("circle", { cx: 32, cy: 32, r, fill: "none", "stroke-width": 7, class: "ring-bg" }),
    svg("circle", { cx: 32, cy: 32, r, fill: "none", "stroke-width": 7, class: "ring-fg", "stroke-linecap": "round", "stroke-dasharray": `${(c * p) / 100} ${c}`, transform: "rotate(-90 32 32)" }),
    svg("text", { x: 32, y: 36, "text-anchor": "middle", class: "ring-t" }, `${p}%`));
}
function sparkbars(daily) {
  const W = 560, H = 120, n = daily.length, bw = W / n, max = Math.max(1, ...daily.map((d) => Math.max(d.received, d.published, d.failed)));
  const kids = [svg("line", { x1: 0, y1: H - 18, x2: W, y2: H - 18, class: "axis" })];
  daily.forEach((d, i) => {
    const x = i * bw, h = (v) => (v / max) * (H - 36);
    kids.push(svg("rect", { x: x + 3, y: H - 18 - h(d.received), width: bw * 0.38, height: h(d.received), rx: 2, class: "b-rec" }, svg("title", {}, `${d.day} · recibidas ${d.received}`)));
    kids.push(svg("rect", { x: x + 3 + bw * 0.4, y: H - 18 - h(d.published), width: bw * 0.38, height: h(d.published), rx: 2, class: "b-pub" }, svg("title", {}, `${d.day} · publicadas ${d.published}`)));
    if (d.failed) kids.push(svg("circle", { cx: x + bw * 0.5, cy: H - 8, r: 3, class: "b-bad" }, svg("title", {}, `${d.day} · fallidas ${d.failed}`)));
    if (i % Math.ceil(n / 7) === 0) kids.push(svg("text", { x: x + bw / 2, y: H - 2, "text-anchor": "middle", class: "tick" }, d.day.slice(5)));
  });
  return svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "spark", role: "img", "aria-label": "Recibidas y publicadas por día" }, kids);
}
const mins = (m) => (m == null ? "—" : m < 90 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`);

const TABS = [["panorama", "Panorama 360°"], ["feeds", "Feeds"], ["resumen", "Resumen"], ["guiones", "Guiones"], ["videos", "Vídeos"], ["noticias", "Noticias"], ["publicaciones", "Publicaciones"], ["calendario", "Calendario"], ["cuentas", "Cuentas"], ["auditoria", "Auditoría"]];
let tab = "panorama";

const views = {
  async feeds() {
    const S = { q: "", grade: "usable", group: "", lang: "", category: "", subscribed: "", sort: "grade", dir: "asc", page: 1, size: 25, selected: new Set(), data: null, open: null };
    const root = el("div", { class: "fm" });
    const kpis = el("div", { class: "kpis" }), bar = el("div", { class: "fm-bar card" }), sel = el("div", { class: "fm-sel", hidden: "" }), holder = el("div", { class: "fm-table card" }), pager = el("div", { class: "fm-pager" });
    const drawer = el("aside", { class: "fm-drawer", "aria-hidden": "true" });
    let timer;
    const qs = () => { const u = new URLSearchParams({ grade: S.grade, sort: S.sort, dir: S.dir, page: S.page, size: S.size }); for (const k of ["q", "group", "lang", "category", "subscribed"]) if (S[k]) u.set(k, S[k]); return u.toString(); };
    const GR = { A: "Texto completo", B: "Con resumen", C: "Flojo", X: "No responde" };
    const gradeBadge = (g) => el("span", { class: `gb g-${g || "none"}`, title: g ? GR[g] : "Sin validar" }, g || "—");
    const days = (d) => (d == null ? "—" : d === 0 ? "hoy" : d < 60 ? `${d} d` : d < 700 ? `${Math.round(d / 30)} m` : `${(d / 365).toFixed(1)} a`);
    const input = el("input", { type: "search", class: "fm-search", placeholder: "Buscar por título, URL, país, tema…   ( / )", "aria-label": "Buscar feeds", autocomplete: "off" });
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { S.q = input.value.trim(); S.page = 1; load(); }, 250); });
    const onKey = (e) => { if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "SELECT") { e.preventDefault(); input.focus(); } if (e.key === "Escape") closeDrawer(); };
    document.addEventListener("keydown", onKey);
    const select = (key, label, opts) => { const sl = el("select", { "aria-label": label }, el("option", { value: "" }, label), opts.map(([v, t]) => el("option", { value: v }, t))); sl.value = S[key]; sl.addEventListener("change", () => { S[key] = sl.value; S.page = 1; load(); }); return sl; };
    const act = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); await load(); return r; } catch (e) { toast(e.message); } };
    const subscribe = (ids, action, max) => act(() => post("/v1/admin/feeds/subscribe", { ids, action, ...(max ? { maxItems: max } : {}) }), action === "add" ? "Suscrito" : action === "remove" ? "Suscripción quitada" : "Guardado");
    const validate = (ids) => { toast(`Validando ${ids.length} feed(s)…`); return act(() => post("/v1/admin/feeds/check", { ids, deep: true }), "Validación terminada"); };
    const closeDrawer = () => { S.open = null; drawer.classList.remove("on"); drawer.setAttribute("aria-hidden", "true"); };
    const openDrawer = (r) => {
      S.open = r.id; drawer.setAttribute("aria-hidden", "false"); drawer.classList.add("on");
      const kv = (k, v) => el("div", { class: "kv" }, el("span", { class: "dim" }, k), el("span", {}, v));
      drawer.replaceChildren(
        el("div", { class: "row" }, el("h2", {}, r.title), el("button", { class: "ghost", "aria-label": "Cerrar", onclick: closeDrawer }, "✕")),
        el("div", { class: "row" }, gradeBadge(r.grade), el("span", { class: "dim" }, r.grade ? GR[r.grade] : "Sin validar")),
        el("code", { class: "fm-url" }, r.url),
        el("div", { class: "row" }, el("button", { onclick: () => { try { navigator.clipboard.writeText(r.url); toast("URL copiada"); } catch { toast("No se pudo copiar"); } } }, "Copiar URL"), el("a", { class: "btn", href: r.url, target: "_blank", rel: "noopener noreferrer" }, "Abrir")),
        el("div", { class: "fm-kvs" }, kv("Idioma", r.lang || "?"), kv("País", r.country || "—"), kv("Categoría", r.category), kv("Origen", r.source), kv("Entradas", r.items ?? "—"), kv("Con texto completo", r.fullText ?? "—"), kv("Última entrada", days(r.newestDays)), kv("Texto", r.text || "—")),
        el("div", { class: "dim" }, "Grupos"), el("div", { class: "row" }, r.groups.map((g) => el("span", { class: "tag" }, g))),
        el("div", { class: "row fm-actions" }, el("button", { class: r.subscribed ? "no" : "ok", onclick: () => subscribe([r.id], r.subscribed ? "remove" : "add") }, r.subscribed ? "Quitar de n8n" : "Suscribir a n8n"), el("button", { onclick: () => validate([r.id]) }, "Validar ahora")));
    };
    const th = (key, label, cls) => { const on = S.sort === key; return el("th", { class: cls || "", "aria-sort": on ? (S.dir === "asc" ? "ascending" : "descending") : "none" }, el("button", { class: "ghost thb", onclick: () => { if (S.sort === key) S.dir = S.dir === "asc" ? "desc" : "asc"; else { S.sort = key; S.dir = "asc"; } S.page = 1; load(); } }, label, el("span", { class: "arrow" }, on ? (S.dir === "asc" ? "▲" : "▼") : "↕"))); };
    const paint = () => {
      const d = S.data, f = d.facets;
      kpis.replaceChildren(
        el("div", { class: "kpi" }, el("span", { class: "kpi-l" }, "Catálogo"), el("span", { class: "kpi-v" }, f.all), el("span", { class: "kpi-s dim" }, "feeds en total")),
        el("div", { class: "kpi good" }, el("span", { class: "kpi-l" }, "Utilizables"), el("span", { class: "kpi-v" }, f.usable), el("span", { class: "kpi-s dim" }, `A ${f.A} · B ${f.B}`)),
        el("div", { class: `kpi ${d.facets.subscribed >= d.limit ? "warn" : ""}` }, el("span", { class: "kpi-l" }, "Suscritos a n8n"), el("span", { class: "kpi-v" }, `${f.subscribed}`), el("span", { class: "kpi-s dim" }, `de ${d.limit} · ${d.maxItems} noticia(s) por feed y ejecución`)),
        el("div", { class: "kpi" }, el("span", { class: "kpi-l" }, "Última validación"), el("span", { class: "kpi-v small" }, d.checkedAt ? new Date(d.checkedAt).toLocaleDateString() : "—"), el("span", { class: "kpi-s dim" }, `${f.none} sin validar · ${f.C} flojos · ${f.X} caídos`)));
      const chip = (g, label, n) => el("button", { class: `chip ${S.grade === g ? "on" : ""}`, onclick: () => { S.grade = g; S.page = 1; load(); } }, label, el("span", { class: "chip-n" }, n));
      const max = el("input", { type: "number", min: 1, max: 20, value: d.maxItems, class: "fm-num", "aria-label": "Noticias por feed y ejecución" });
      max.addEventListener("change", () => subscribe([], "set_max", Number(max.value)));
      bar.replaceChildren(
        el("div", { class: "fm-row" }, el("div", { class: "fm-searchbox" }, svg("svg", { viewBox: "0 0 24 24", width: 16, height: 16, class: "fm-ico", "aria-hidden": "true" }, svg("circle", { cx: 11, cy: 11, r: 7, fill: "none", "stroke-width": 2, stroke: "currentColor" }), svg("path", { d: "M20 20l-4-4", fill: "none", "stroke-width": 2, stroke: "currentColor", "stroke-linecap": "round" })), input),
          select("group", "País / tema", d.groups.map((g) => [g.name, `${g.kind === "country" ? "🌍" : "#"} ${g.name} (${g.count})`])), select("lang", "Idioma", d.langs.map((l) => [l, l])), select("category", "Categoría", d.categories.map((c) => [c, c])),
          select("subscribed", "Suscripción", [["1", "★ Suscritos"], ["0", "No suscritos"]]),
          el("label", { class: "dim fm-max" }, "Noticias/feed", max), el("button", { class: "ghost", onclick: () => { Object.assign(S, { q: "", grade: "usable", group: "", lang: "", category: "", subscribed: "", page: 1 }); input.value = ""; load(); } }, "Limpiar")),
        el("div", { class: "fm-chips" }, chip("usable", "Utilizables", f.usable), chip("A", "A · texto completo", f.A), chip("B", "B · resumen", f.B), chip("C", "C · flojo", f.C), chip("X", "X · caído", f.X), chip("none", "Sin validar", f.none), chip("all", "Todos", f.all)));
      // tabla
      const pageIds = d.items.map((r) => r.id), allSel = pageIds.length && pageIds.every((i) => S.selected.has(i));
      const master = el("input", { type: "checkbox", "aria-label": "Seleccionar la página" }); master.checked = !!allSel;
      master.addEventListener("change", () => { for (const i of pageIds) master.checked ? S.selected.add(i) : S.selected.delete(i); paint(); });
      const rows = d.items.map((r) => {
        const cb = el("input", { type: "checkbox", "aria-label": `Seleccionar ${r.title}` }); cb.checked = S.selected.has(r.id);
        cb.addEventListener("click", (e) => e.stopPropagation()); cb.addEventListener("change", () => { cb.checked ? S.selected.add(r.id) : S.selected.delete(r.id); paintSel(); });
        const star = el("button", { class: `star ${r.subscribed ? "on" : ""}`, title: r.subscribed ? "Quitar de n8n" : "Suscribir a n8n", "aria-pressed": String(r.subscribed), onclick: (e) => { e.stopPropagation(); subscribe([r.id], r.subscribed ? "remove" : "add"); } }, r.subscribed ? "★" : "☆");
        const pct = r.items ? Math.round(((r.fullText || 0) / r.items) * 100) : 0, meter = el("span", { class: "meter" }, el("span", { class: "meter-b" })); meter.firstChild.style.width = `${pct}%`;
        const tr = el("tr", { class: r.id === S.open ? "sel" : "", tabindex: "0", onclick: () => openDrawer(r), onkeydown: (e) => { if (e.key === "Enter") openDrawer(r); } },
          el("td", { class: "c-chk" }, cb), el("td", { class: "c-star" }, star),
          el("td", { class: "c-feed" }, el("div", { class: "ft" }, r.title), el("div", { class: "fu dim" }, r.url.replace(/^https?:\/\//, ""))),
          el("td", {}, gradeBadge(r.grade)), el("td", {}, r.lang || "?"), el("td", {}, r.country || r.groups[0] || "—"), el("td", {}, el("span", { class: "tag" }, r.category)),
          el("td", { class: "num" }, r.items ?? "—"), el("td", { class: "c-text" }, r.items ? [meter, el("span", { class: "dim" }, ` ${pct}%`)] : "—"), el("td", { class: "num" }, days(r.newestDays)));
        return tr;
      });
      holder.replaceChildren(rows.length ? el("div", { class: "fm-scroll" }, el("table", { class: "fm-t" },
        el("thead", {}, el("tr", {}, el("th", { class: "c-chk" }, master), th("subscribed", "★", "c-star"), th("title", "Feed"), th("grade", "Nota"), th("lang", "Idioma"), th("country", "País / tema"), th("category", "Categoría"), th("items", "Entradas", "num"), th("fullText", "Texto completo"), th("newestDays", "Última", "num"))),
        el("tbody", {}, rows))) : el("div", { class: "fm-empty" }, el("strong", {}, "Ningún feed coincide"), el("p", { class: "dim" }, "Prueba con otra búsqueda o quita filtros.")));
      const from = d.total ? (d.page - 1) * d.size + 1 : 0, to = Math.min(d.total, d.page * d.size);
      const pg = (n, label, dis) => el("button", { class: n === d.page ? "on" : "", disabled: dis ? "" : null, onclick: () => { S.page = n; load(); } }, label ?? n);
      const nums = []; for (let n = Math.max(1, d.page - 2); n <= Math.min(d.pages, d.page + 2); n++) nums.push(pg(n));
      const sz = el("select", { "aria-label": "Filas por página" }, [10, 25, 50, 100].map((n) => el("option", { value: n }, `${n} por página`))); sz.value = String(S.size); sz.addEventListener("change", () => { S.size = Number(sz.value); S.page = 1; load(); });
      pager.replaceChildren(el("span", { class: "dim" }, `${from}–${to} de ${d.total}`), el("div", { class: "row" }, pg(Math.max(1, d.page - 1), "‹", d.page === 1), nums, pg(Math.min(d.pages, d.page + 1), "›", d.page === d.pages), sz));
      paintSel();
    };
    const paintSel = () => {
      const n = S.selected.size; sel.hidden = !n;
      if (!n) return;
      const ids = [...S.selected];
      sel.replaceChildren(el("strong", {}, `${n} seleccionado(s)`), el("button", { class: "ok", onclick: () => subscribe(ids, "add").then(() => S.selected.clear()) }, "★ Suscribir"), el("button", { class: "no", onclick: () => subscribe(ids, "remove").then(() => S.selected.clear()) }, "Quitar"),
        el("button", { disabled: n > 25 ? "" : null, title: n > 25 ? "Máximo 25 por validación" : "Comprueba que respondan y que su texto se pueda tratar", onclick: () => validate(ids) }, "Validar" + (n > 25 ? " (máx. 25)" : "")), el("button", { class: "ghost", onclick: () => { S.selected.clear(); paint(); } }, "Limpiar selección"));
    };
    async function load() {
      holder.classList.add("busy");
      try { S.data = await api(`/v1/admin/feeds?${qs()}`); S.page = S.data.page; paint(); if (S.open) { const r = S.data.items.find((x) => x.id === S.open); if (r) openDrawer(r); } }
      catch (e) { holder.replaceChildren(el("p", { class: "FAILED" }, e.message)); }
      finally { holder.classList.remove("busy"); }
    }
    root.append(kpis, bar, sel, holder, pager, drawer);
    holder.replaceChildren(el("div", { class: "fm-skel" }, [1, 2, 3, 4, 5, 6].map(() => el("div", { class: "skel" }))));
    load();
    root.cleanup = () => document.removeEventListener("keydown", onKey);
    return root;
  },
  async panorama() {
    const a = await api("/v1/admin/analytics?days=14");
    const f = a.funnel, att = a.attention;
    const kpi = (label, value, sub, cls) => el("div", { class: `kpi ${cls || ""}` }, el("span", { class: "kpi-l" }, label), el("span", { class: "kpi-v" }, value), el("span", { class: "kpi-s dim" }, sub || ""));
    const totalPub = a.platforms.reduce((n, p) => n + p.published, 0), totalFail = a.platforms.reduce((n, p) => n + p.failed + p.unknown, 0);
    const todo = [["Guiones por revisar", att.scriptsWaiting, "guiones"], ["Vídeos por aprobar", att.videosWaiting, "videos"], ["Publicaciones en duda (UNKNOWN)", att.unknown, "publicaciones"], ["Publicaciones atascadas > 1 h", att.stuck, "publicaciones"], ["Noticias fallidas", att.failedArticles, "noticias"]].filter((x) => x[1] > 0);
    return el("div", { class: "pan" },
      el("div", { class: "kpis" },
        kpi("Noticias", f.received, "recibidas"), kpi("Publicadas", f.published, `${pct(f.published, f.received)}% del total`, "good"),
        kpi("Éxito de publicación", `${pct(totalPub, totalPub + totalFail)}%`, `${totalPub} ok · ${totalFail} con problemas`, totalFail ? "warn" : "good"),
        kpi("Render medio", a.render.n ? `${(a.render.avg_ms / 1000).toFixed(1)} s` : "—", `${a.render.n} vídeos${a.render.failed ? ` · ${a.render.failed} fallos` : ""}`),
        kpi("IA: revisión pedida", a.quality.reviewed ? `${pct(a.quality.flagged, a.quality.reviewed)}%` : "—", `${a.quality.flagged} de ${a.quality.reviewed} guiones`)),
      el("div", { class: "card" }, el("h2", {}, "Embudo SPREAD"), el("p", { class: "dim" }, "Dónde se queda cada noticia: de la fuente a la red social."),
        ...SPREAD.map(([k, name, label], i) => { const v = f[FUNNEL_KEYS[i]]; return el("div", { class: "frow" }, el("span", { class: "fk" }, k), el("span", { class: "fn" }, `${name} · ${label}`), bar(v, f.received, i === 4 ? "pub" : ""), el("span", { class: "fv" }, `${v}`), el("span", { class: "dim fp" }, i ? `${pct(v, f[FUNNEL_KEYS[i - 1]])}%` : "")); })),
      todo.length ? el("div", { class: "card attn" }, el("h2", {}, "Requiere tu atención"), ...todo.map(([t, n, go]) => el("div", { class: "row" }, el("span", { class: "tag UNKNOWN" }, n), el("span", {}, t), el("button", { class: "ghost", onclick: () => { tab = go; render(); } }, "Ver")))) : el("div", { class: "card ok-card" }, "✔ Nada pendiente: todo al día."),
      el("div", { class: "card" }, el("h2", {}, "Rendimiento por plataforma"),
        a.platforms.length ? el("div", { class: "plats" }, a.platforms.map((p) => { const done = p.published + p.failed + p.unknown; return el("div", { class: "plat" },
          el("div", { class: "row" }, ring(pct(p.published, done), p.platform), el("div", {}, el("strong", {}, p.platform), el("div", { class: "dim" }, `${p.accounts} cuenta(s)`))),
          el("div", { class: "pstats" }, el("span", {}, tag("PUBLISHED"), ` ${p.published}`), el("span", {}, tag("FAILED"), ` ${p.failed}`), el("span", {}, tag("UNKNOWN"), ` ${p.unknown}`), el("span", {}, tag("PENDING"), ` ${p.pending}`)),
          el("div", { class: "dim" }, `Tiempo noticia → publicación: ${mins(p.avg_minutes)}`), el("div", { class: "dim" }, p.last_at ? `Última: ${when(p.last_at)}` : "Sin publicaciones todavía")); }))
          : el("p", { class: "dim" }, "Aún no hay cuentas conectadas (npm run cms -- accounts:add).")),
      el("div", { class: "card" }, el("h2", {}, `Actividad · últimos ${a.days} días`), el("div", { class: "legend dim" }, el("span", { class: "k-rec" }, "■ recibidas"), el("span", { class: "k-pub" }, "■ publicadas"), el("span", { class: "k-bad" }, "● fallidas")), sparkbars(a.daily)),
      el("div", { class: "grid2" },
        el("div", { class: "card" }, el("h2", {}, "Fuentes"), a.sources.length ? table(["Fuente", "Noticias", "Publicadas"], a.sources.map((s) => [s.name, s.articles, s.published])) : el("p", { class: "dim" }, "Sin datos.")),
        el("div", { class: "card" }, el("h2", {}, "Contenido"), el("div", { class: "dim" }, "Categorías"), ...a.categories.map((c) => el("div", { class: "frow s" }, el("span", { class: "fn" }, c.category), bar(c.n, Math.max(1, ...a.categories.map((x) => x.n))), el("span", { class: "fv" }, c.n))),
          el("div", { class: "dim top" }, "Idiomas de origen"), el("div", { class: "row" }, a.languages.map((l) => el("span", { class: "tag" }, `${l.language} · ${l.n}`))))),
      a.errors.length ? el("div", { class: "card" }, el("h2", {}, "Errores más frecuentes"), table(["Veces", "Error"], a.errors.map((e) => [e.n, e.error]))) : null,
      el("p", { class: "dim" }, "Métricas de TU pipeline. Las vistas y los me gusta de cada red social no se consultan aún (requieren su API de analítica)."));
  },
  async resumen() {
    const [o, s] = await Promise.all([api("/v1/admin/overview"), api("/v1/admin/stats")]);
    const box = (title, obj) => el("div", { class: "card" }, el("h2", {}, title), ...Object.entries(obj).map(([k, n]) => el("div", { class: "row" }, tag(k), el("span", { class: "big" }, n))));
    return el("div", {}, el("p", { class: "dim" }, `Modo editorial: ${o.editorialMode}`),
      el("div", { class: "grid" }, box("Noticias", o.articles), box("Publicaciones", o.publications)),
      el("div", { class: "card" }, el("h2", {}, "Por plataforma"), table(["Plataforma", "Publicadas", "Fallidas", "Desconocidas", "Pendientes"], s.perPlatform.map((p) => [p.platform, p.published, p.failed, p.unknown, p.pending]))),
      el("div", { class: "card dim" }, `Renders: ${s.render.n} · media ${(s.render.avg_ms / 1000).toFixed(1)} s`));
  },
  async guiones() {
    const { items } = await api("/v1/review");
    if (!items.length) return el("p", { class: "dim" }, "No hay guiones pendientes.");
    return el("div", {}, items.map((i) => el("div", { class: "card" },
      el("h2", {}, i.title), el("p", { class: "dim" }, i.url), i.needs_human_review ? tag("REVISIÓN OBLIGATORIA") : null,
      el("p", {}, i.analysis?.script || ""), el("p", { class: "dim" }, "Hechos citados: " + (i.analysis?.facts || []).length),
      decideRow(i.id, "decision"))));
  },
  async videos() {
    const { items } = await api("/v1/review/videos");
    if (!items.length) return el("p", { class: "dim" }, "No hay vídeos pendientes de aprobar.");
    const cards = [];
    for (const i of items) {
      const { url } = await post(`/v1/admin/articles/${i.id}/video-link`);
      cards.push(el("div", { class: "card" }, el("h2", {}, i.title),
        el("video", { controls: "", preload: "metadata", src: url }),
        el("p", { class: "dim" }, (i.visuals || []).map((v) => `${v.license}${v.creator ? " · " + v.creator : ""}`).join(" | ") || "Sin fotos externas"),
        decideRow(i.id, "video-decision")));
    }
    return el("div", {}, cards);
  },
  async noticias() {
    const { items } = await api("/v1/admin/articles?limit=100");
    return el("div", { class: "card" }, table(["Estado", "Título", "Recibida", "Error"], items.map((a) => [tag(a.status), a.title, when(a.received_at), a.error || ""])));
  },
  async publicaciones() {
    const { items } = await api("/v1/publications");
    return el("div", { class: "card" }, table(["Estado", "Plataforma", "Cuenta", "Intentos", "Resultado", ""], items.map((p) => [tag(p.status), p.platform, p.label, p.attempts,
      p.remote_url ? el("span", {}, p.remote_url) : (p.last_error || ""),
      p.status === "FAILED" ? el("button", { onclick: () => act(() => post(`/v1/publications/${p.id}/retry`), "Reencolado") }, "Reintentar")
        : p.status === "UNKNOWN" ? el("span", { class: "row" }, el("button", { onclick: () => act(() => post(`/v1/publications/${p.id}/reconcile`), "Reconciliación pedida") }, "Reconciliar"),
          el("button", { onclick: () => resolveManual(p.id) }, "Resolver a mano")) : ""])));
  },
  async calendario() {
    const { items, days } = await api("/v1/admin/calendar?days=30");
    const byDay = {};
    for (const i of items) (byDay[i.day] ||= []).push(i);
    return el("div", {}, el("p", { class: "dim" }, `Actividad de los últimos ${days} días (todavía no hay programación a futuro).`),
      el("div", { class: "cal" }, Object.entries(byDay).map(([d, rows]) => el("div", { class: "card" }, el("strong", {}, d), ...rows.map((r) => el("div", {}, tag(r.status), ` ${r.platform} × ${r.n}`))))));
  },
  async cuentas() {
    const { items } = await api("/v1/admin/accounts");
    return el("div", { class: "card" }, el("p", { class: "dim" }, "Las credenciales nunca se muestran. Alta y verificación: npm run cms -- accounts:add / accounts:verify."),
      table(["Plataforma", "Cuenta", "Activa", ""], items.map((a) => [a.platform, a.label, a.enabled ? "Sí" : "No",
        el("button", { onclick: () => act(() => post(`/v1/admin/accounts/${a.id}/enabled`, { enabled: !a.enabled }), a.enabled ? "Desactivada" : "Activada") }, a.enabled ? "Desactivar" : "Activar")])));
  },
  async auditoria() {
    const { items } = await api("/v1/admin/audit?limit=100");
    return el("div", { class: "card" }, table(["Fecha", "Actor", "Acción", "Objetivo"], items.map((a) => [when(a.at), a.actor, a.action, a.target || ""])));
  }
};

function table(head, rows) {
  return el("table", {}, el("thead", {}, el("tr", {}, head.map((h) => el("th", {}, h)))), el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c) => el("td", {}, c))))));
}
function decideRow(id, kind) {
  const send = (decision) => act(() => post(`/v1/articles/${id}/${kind}`, { decision, decidedBy: "admin-panel" }), decision === "approve" ? "Aprobado" : "Rechazado");
  return el("div", { class: "row" }, el("button", { class: "ok", onclick: () => send("approve") }, "Aprobar"), el("button", { class: "no", onclick: () => send("reject") }, "Rechazar"));
}
async function resolveManual(id) {
  const remote = prompt("Tras comprobarlo en la red social: ID remoto si SE PUBLICÓ (vacío = no se publicó):");
  if (remote === null) return;
  await act(() => post(`/v1/publications/${id}/resolve`, remote.trim() ? { outcome: "published", remoteId: remote.trim() } : { outcome: "failed" }), "Resuelto");
}
async function act(fn, ok) { try { await fn(); toast(ok); await render(); } catch (e) { toast(e.message); } }

async function render() {
  const nav = $("#tabs"), view = $("#view");
  nav.replaceChildren(); $("#logout").hidden = !key;
  if (!key) {
    const input = el("input", { type: "password", placeholder: "API_KEY (la de tu .env)", autocomplete: "off" });
    view.replaceChildren(el("div", { class: "card" }, el("h2", {}, "Acceso"), el("p", { class: "dim" }, "La clave solo se guarda en esta pestaña."), input,
      el("p", {}, el("button", { class: "on", onclick: () => { key = input.value.trim(); store.set(key); render(); } }, "Entrar"))));
    return;
  }
  for (const [id, label] of TABS) nav.append(el("button", { class: id === tab ? "on" : "", onclick: () => { tab = id; render(); } }, label));
  view.firstChild?.cleanup?.(); view.classList.toggle("wide", tab === "feeds");
  try { view.replaceChildren(await views[tab]()); } catch (e) { view.replaceChildren(el("p", { class: "FAILED" }, e.message)); }
}
$("#logout").addEventListener("click", () => { key = ""; store.set(""); render(); });
render();
