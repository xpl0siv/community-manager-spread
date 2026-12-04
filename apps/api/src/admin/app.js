"use strict";
// Todo el contenido dinámico se inserta con textContent (nodos de texto); no se genera HTML a partir de datos.
const $ = (s) => document.querySelector(s);
const el = (tag, props, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (k === "class") n.className = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); }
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

const TABS = [["panorama", "Panorama 360°"], ["resumen", "Resumen"], ["guiones", "Guiones"], ["videos", "Vídeos"], ["noticias", "Noticias"], ["publicaciones", "Publicaciones"], ["calendario", "Calendario"], ["cuentas", "Cuentas"], ["auditoria", "Auditoría"]];
let tab = "panorama";

const views = {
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
  try { view.replaceChildren(await views[tab]()); } catch (e) { view.replaceChildren(el("p", { class: "FAILED" }, e.message)); }
}
$("#logout").addEventListener("click", () => { key = ""; store.set(""); render(); });
render();
