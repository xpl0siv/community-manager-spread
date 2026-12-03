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

const TABS = [["resumen", "Resumen"], ["guiones", "Guiones"], ["videos", "Vídeos"], ["noticias", "Noticias"], ["publicaciones", "Publicaciones"], ["calendario", "Calendario"], ["cuentas", "Cuentas"], ["auditoria", "Auditoría"]];
let tab = "resumen";

const views = {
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
