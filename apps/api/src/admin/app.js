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

const TABS = [["revision", "Revisión"], ["nueva", "Nueva publicación"], ["panorama", "Panorama 360°"], ["feeds", "Feeds"], ["resumen", "Resumen"], ["guiones", "Guiones"], ["videos", "Vídeos"], ["noticias", "Noticias"], ["publicaciones", "Publicaciones"], ["calendario", "Calendario"], ["cuentas", "Cuentas"], ["auditoria", "Auditoría"]];
let tab = "revision";
const deepLink = { video: null };
let queueBadge = 0;
const badge = (n) => { queueBadge = n; const b = document.querySelector("#tabs .nbadge"); if (b) { b.textContent = n || ""; b.hidden = !n; } };

const views = {
  async nueva() {
    const root = el("div", { class: "nw" });
    const W = { step: "source", mode: "catalog", q: "", feeds: [], items: null, art: null, busy: "", err: "", created: null, child: null };
    root.cleanup = () => { W.child?.cleanup?.(); };
    const STEPS = [["S", "Fuente"], ["P", "Guion IA"], ["R", "Revisar"], ["E", "Renderizar"], ["A", "Aprobar"], ["D", "Publicar"]];
    const cur = () => (W.step === "source" ? 0 : W.step === "pick" ? 0 : W.step === "confirm" ? 0 : 1);
    const clean = (a) => a.filter((x) => x != null && x !== false);
    const track = () => el("div", { class: "rv-track" }, STEPS.map(([k, n], i) => el("div", { class: `rv-step ${i === cur() && !W.created ? "on" : ""} ${W.created ? "done" : i < cur() ? "done" : ""}` }, el("span", { class: "rv-k" }, W.created ? "✓" : k), el("span", { class: "rv-n" }, n))));
    const go = async (fn) => { W.busy = "x"; W.err = ""; paint(); try { await fn(); } catch (e) { W.err = e.message; } W.busy = ""; paint(); };
    const MODES = [["catalog", "Catálogo de feeds"], ["mine", "Mis feeds"], ["url", "URL"], ["topic", "Tema"], ["text", "Mi propio texto"]];

    const loadFeeds = async () => { const u = new URLSearchParams({ grade: "usable", size: "12", sort: "title" }); if (W.q) u.set("q", W.q); if (W.mode === "mine") { u.set("subscribed", "1"); u.set("grade", "all"); } W.feeds = (await api(`/v1/admin/feeds?${u}`)).items; };
    const openFeed = (body) => go(async () => { W.items = (await post("/v1/admin/sources/feed", body)).items; W.step = "pick"; if (!W.items.length) throw new Error("El feed no tiene entradas."); });
    const openArticle = (token) => go(async () => { W.art = await post("/v1/admin/sources/resolve", { token }); W.step = "confirm"; });
    const create = () => go(async () => { const r = W.art.token ? await post("/v1/admin/sources/create", { token: W.art.token }) : null; await startFollow(r.id); });
    const startFollow = async (id) => { W.created = id; W.step = "follow"; W.child = await views.revision({ focus: id }); };

    const sourceStep = () => {
      const tabs = el("div", { class: "fm-chips" }, MODES.map(([m, l]) => el("button", { class: `chip ${W.mode === m ? "on" : ""}`, onclick: () => { W.mode = m; W.q = ""; W.err = ""; if (m === "catalog" || m === "mine") go(loadFeeds); else paint(); } }, l)));
      let body;
      if (W.mode === "catalog" || W.mode === "mine") {
        const q = el("input", { type: "search", placeholder: W.mode === "mine" ? "Filtrar tus feeds suscritos…" : "Buscar feed por nombre, país o tema…", value: W.q, class: "fm-search", autocomplete: "off" });
        let t; q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { W.q = q.value.trim(); go(loadFeeds); }, 280); });
        body = el("div", {}, el("div", { class: "fm-searchbox" }, q),
          W.feeds.length ? el("div", { class: "nw-list" }, W.feeds.map((f) => el("button", { class: "nw-item", onclick: () => openFeed({ feedId: f.id }) }, el("span", { class: `gb g-${f.grade || "none"}` }, f.grade || "—"), el("span", { class: "nw-t" }, f.subscribed ? "★ " : "", f.title), el("span", { class: "dim" }, `${f.lang || "?"} · ${f.country || f.groups[0] || ""}`)))) : el("p", { class: "dim" }, W.mode === "mine" ? "Aún no tienes feeds suscritos (pestaña Feeds)." : "Escribe para buscar o pulsa de nuevo «Catálogo de feeds»."));
      } else if (W.mode === "url") {
        const u = el("input", { type: "url", placeholder: "https://… (URL de una noticia o de un feed RSS/Atom)", class: "fm-search", autocomplete: "off" });
        const run = () => go(async () => { const r = await post("/v1/admin/sources/url", { url: u.value.trim() }); if (r.kind === "feed") { W.items = r.items; W.step = "pick"; } else { W.art = r; W.step = "confirm"; } });
        u.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
        body = el("div", { class: "row" }, u, el("button", { class: "on", onclick: run }, "Cargar"));
      } else if (W.mode === "topic") {
        const u = el("input", { type: "search", placeholder: "Tema a buscar (p. ej. «carril bici Valencia»)", class: "fm-search", autocomplete: "off" });
        const run = () => go(async () => { W.items = (await post("/v1/admin/sources/news", { q: u.value.trim() })).items; W.step = "pick"; if (!W.items.length) throw new Error("Sin resultados: prueba con otras palabras."); });
        u.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
        body = el("div", { class: "row" }, u, el("button", { class: "on", onclick: run }, "Buscar noticias"));
      } else {
        const ti = el("input", { type: "text", maxlength: 300, placeholder: "Título", class: "fm-search" }), ta = el("textarea", { rows: 9, placeholder: "Pega o escribe el texto del vídeo (mínimo 80 caracteres)…" }), lg = el("input", { type: "text", maxlength: 2, placeholder: "es", class: "fm-num", "aria-label": "Idioma ISO" });
        body = el("div", { class: "nw-text" }, field("Título", ti), field("Texto", ta, "el vídeo usará solo esto"), field("Idioma", lg, "ISO de 2 letras; vacío = el de tus publicaciones"),
          el("button", { class: "on", onclick: () => go(async () => { const r = await post("/v1/admin/sources/text", { title: ti.value, content: ta.value, language: lg.value.trim() }); await startFollow(r.id); }) }, "Crear vídeo con este texto"));
      }
      return el("div", { class: "card" }, el("h2", {}, "1 · Elige la fuente"), tabs, el("div", { class: "nw-body" }, body));
    };
    const field = (label, node, hint) => el("label", { class: "vm-f" }, el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null), node);

    const pickStep = () => el("div", { class: "card" }, el("div", { class: "row" }, el("button", { class: "ghost", onclick: () => { W.step = "source"; paint(); } }, "← Fuente"), el("h2", {}, "2 · Elige la noticia")),
      el("div", { class: "nw-list" }, W.items.map((h) => el("button", { class: "nw-item", onclick: () => openArticle(h.token) }, el("span", { class: `tag ${h.text === "completo" ? "PUBLISHED" : ""}` }, h.text), el("span", { class: "nw-t" }, h.title), el("span", { class: "dim" }, [h.source, h.published ? new Date(h.published).toLocaleDateString() : ""].filter(Boolean).join(" · "))))));

    const confirmStep = () => { const a = W.art; return el("div", { class: "card" }, el("div", { class: "row" }, el("button", { class: "ghost", onclick: () => { W.step = W.items ? "pick" : "source"; paint(); } }, "← Noticias"), el("h2", {}, "3 · Confirma")),
      el("h3", { class: "nw-h" }, a.title), el("div", { class: "row" }, a.siteName ? el("span", { class: "tag" }, a.siteName) : null, el("span", { class: "dim" }, `${a.chars} caracteres · idioma ${a.language || "?"}`), el("a", { class: "btn", href: a.url, target: "_blank", rel: "noopener noreferrer" }, "Abrir fuente")),
      el("p", { class: "nw-ex" }, a.excerpt + (a.chars > 700 ? "…" : "")),
      a.translate ? el("div", { class: "rv-fix" }, `Traducción: ${a.language || "?"} → ${a.target} (${a.targetName}) con Ollama.`) : el("p", { class: "dim" }, `Sin traducción (la fuente ya está en ${a.target}).`),
      a.limited ? el("div", { class: "rv-warn" }, `⚠ Fuente limitada: la web no se pudo leer (${a.reason}); solo hay el resumen del RSS.`) : null,
      el("p", { class: "dim" }, "Usa solo fuentes que permitan reutilizar su contenido; el vídeo cita la fuente en el pie."),
      el("div", { class: "row" }, el("button", { class: "rv-go", onclick: create }, "Crear vídeo con esta noticia"), el("button", { class: "ghost", onclick: () => { W.step = W.items ? "pick" : "source"; paint(); } }, "Elegir otra"))); };

    const stage = el("div"), head = el("div", { class: "rv-head" });
    function paint() {
      head.replaceChildren(...(W.step === "follow" ? [] : [track()]));
      if (W.step === "follow") { stage.replaceChildren(el("div", { class: "row" }, el("button", { class: "ghost", onclick: () => { W.child?.cleanup?.(); W.created = null; W.child = null; W.step = "source"; W.items = null; paint(); } }, "＋ Nueva publicación")), W.child); return; }
      stage.replaceChildren(...clean([W.busy ? el("div", { class: "card rv-proc" }, el("span", { class: "vm-spin" }), el("span", {}, "Trabajando…")) : null, W.err ? el("div", { class: "rv-warn" }, `⚠ ${W.err}`) : null,
        W.step === "source" ? sourceStep() : W.step === "pick" ? pickStep() : confirmStep()]));
    }
    paint(); if (W.mode === "catalog") go(loadFeeds);
    root.append(head, stage);
    return root;
  },
  async revision(opts = {}) {
    const root = el("div", { class: "rv" });
    const S = { q: null, cur: null, d: null, draft: null, skipped: [], sending: false, confirmReject: false, targets: new Set(), flash: null, fix: null, hint: "", focus: opts.focus || null, fs: null };
    const head = el("div", { class: "rv-head" }), proc = el("div"), body = el("div", { class: "rv-body" }), keys = el("div", { class: "rv-keys dim" });
    let timer;
    const clean = (a) => a.filter((x) => x != null && x !== false);
    const order = () => { const it = S.q.items; return [...it.filter((x) => !S.skipped.includes(x.id)), ...it.filter((x) => S.skipped.includes(x.id))]; };
    const idxOf = () => Math.max(0, order().findIndex((x) => x.id === S.cur));
    const FOCUS_STAGE = { RECEIVED: 1, ANALYZING: 1, APPROVED: 3, RENDERING: 3, RENDERED: 5, PUBLISHING: 5, PUBLISHED: 5 };
    const stageOf = (it) => (it ? (it.kind === "script" ? 2 : 4) : S.focus && S.fs ? (FOCUS_STAGE[S.fs.status] ?? -1) : -1);

    const loadQueue = async () => {
      S.q = await api("/v1/admin/queue"); badge(S.q.items.length);
      if (S.focus) { // modo «publicación individual»: solo se sigue UNA noticia
        S.fs = await api(`/v1/articles/${S.focus}`).catch(() => null);
        S.q = { ...S.q, items: S.q.items.filter((x) => x.id === S.focus), processing: S.q.processing.filter((x) => x.id === S.focus) };
      }
    };
    const loadDetail = async () => {
      S.d = await api(`/v1/admin/videos/${S.cur}`);
      S.draft = { title: S.d.title, script: S.d.script, description: S.d.description, hashtags: S.d.hashtags.join(" ") };
      S.targets = new Set(S.d.targets.filter((t) => t.enabled && t.status === "PENDING").map((t) => t.accountId)); S.confirmReject = false; S.fix = null; S.hint = "";
    };
    const select = async (id) => { S.cur = id; S.d = null; if (id) { try { await loadDetail(); } catch (e) { toast(e.message); } } paintBody(); paintHead(); };
    const advance = async (flash) => {
      body.classList.add("out"); await new Promise((r) => setTimeout(r, 160));
      await loadQueue(); S.flash = flash || null;
      const o = order(); await select(o[0]?.id || null); body.classList.remove("out");
    };

    const track = () => {
      const cur = stageOf(S.q.items.find((x) => x.id === S.cur)), busy = S.q.processing.length;
      const steps = [["S", "Fuente"], ["P", "Guion IA"], ["R", "Revisar guion"], ["E", "Renderizar"], ["A", "Aprobar vídeo"], ["D", "Publicar"]];
      return el("div", { class: "rv-track", role: "list" }, steps.map(([k, name], i) => el("div", { class: `rv-step ${i === cur ? "on" : i < cur ? "done" : ""} ${i === 3 && busy ? "work" : ""}`, role: "listitem" }, el("span", { class: "rv-k" }, i < cur ? "✓" : k), el("span", { class: "rv-n" }, name), i === 3 && busy ? el("span", { class: "rv-bd" }, busy) : null)));
    };
    const paintHead = () => {
      const q = S.q, n = q.items.length, sc = q.items.filter((x) => x.kind === "script").length, vd = n - sc, pos = idxOf() + 1;
      head.replaceChildren(...clean([track(),
        el("div", { class: "row rv-counts" }, el("span", { class: "chip" }, "Guiones", el("span", { class: "chip-n" }, sc)), el("span", { class: "chip" }, "Vídeos", el("span", { class: "chip-n" }, vd)), el("span", { class: "chip" }, "En proceso", el("span", { class: "chip-n" }, q.processing.length)),
          n ? el("span", { class: "dim" }, `Pendiente ${Math.min(pos, n)} de ${n}`) : null)]));
      proc.replaceChildren(...clean([q.processing.length && !S.focus ? el("div", { class: "card rv-proc" }, el("span", { class: "vm-spin" }), el("span", {}, `En proceso: ${q.processing.slice(0, 3).map((x) => x.title).join(" · ")}${q.processing.length > 3 ? ` y ${q.processing.length - 3} más` : ""}`), el("span", { class: "dim" }, "Cuando terminen aparecerán aquí para aprobar.")) : null]));
    };
    const platforms = (set) => [...new Set(S.d.targets.filter((t) => set.has(t.accountId)).map((t) => t.platform))].join(", ");

    const patch = async (c) => { if (Object.keys(c).length) await api(`/v1/admin/videos/${S.cur}`, { method: "PATCH", body: JSON.stringify(c) }); };
    const scriptChanges = () => { const c = {}; if (S.draft.title !== S.d.title) c.title = S.draft.title; if (S.draft.script !== S.d.script) c.script = S.draft.script; return c; };
    const videoChanges = () => { const c = {}; if (S.draft.description !== S.d.description) c.description = S.draft.description; const h = S.draft.hashtags.split(/[\s,#]+/).filter(Boolean); if (JSON.stringify(h) !== JSON.stringify(S.d.hashtags)) c.hashtags = h; return c; };

    const run = async (fn, flash) => { if (S.sending) return; S.sending = true; S.flash = null; paintBody(); try { await fn(); await advance(flash); } catch (e) { toast(e.message); S.sending = false; paintBody(); return; } S.sending = false; paintBody(); };
    const approve = () => {
      const it = S.q.items.find((x) => x.id === S.cur); if (!it || !S.d) return;
      if (it.kind === "script") return run(async () => { await patch(scriptChanges()); await post(`/v1/articles/${S.cur}/decision`, { decision: "approve", decidedBy: "admin-panel" }); }, { ok: true, text: "Guion aprobado: se está generando la voz y el vídeo." });
      const sel = S.targets, where = platforms(sel);
      return run(async () => { await patch(videoChanges()); await post(`/v1/articles/${S.cur}/video-decision`, { decision: "approve", decidedBy: "admin-panel", accountIds: [...sel] }); }, { ok: true, text: sel.size ? `Aprobado: se publica en ${where}.` : "Aprobado sin publicar." });
    };
    const reject = () => {
      if (!S.d) return;
      if (!S.confirmReject) { S.confirmReject = true; paintBody(); return; }
      const it = S.q.items.find((x) => x.id === S.cur);
      return run(() => post(`/v1/articles/${S.cur}/${it.kind === "script" ? "decision" : "video-decision"}`, { decision: "reject", decidedBy: "admin-panel" }), { ok: false, text: "Rechazado." });
    };
    const skip = async () => { if (S.q.items.length < 2) return; S.skipped = [...S.skipped.filter((x) => x !== S.cur), S.cur]; S.flash = null; body.classList.add("out"); await new Promise((r) => setTimeout(r, 140)); await select(order()[0].id); body.classList.remove("out"); };
    const openEditor = () => { deepLink.video = S.cur; tab = "videos"; render(); };

    const field = (label, node, hint) => el("label", { class: "vm-f" }, el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null), node);
    const actions = (it) => {
      const dis = S.sending;
      const videoNoTargets = it.kind === "video" && !S.targets.size;
      return el("div", { class: "rv-actions" },
        el("button", { class: "rv-go", disabled: dis, onclick: approve }, it.kind === "script" ? "Aprobar y renderizar" : videoNoTargets ? "Aprobar sin publicar" : `Aprobar y publicar en ${platforms(S.targets) || S.targets.size}`, el("kbd", {}, "A")),
        el("button", { class: S.confirmReject ? "no on" : "no", disabled: dis, onclick: reject }, S.confirmReject ? "Confirmar: rechazar" : "Rechazar", el("kbd", {}, "R")),
        el("button", { disabled: dis, onclick: openEditor }, it.kind === "script" ? "Editor completo" : "Editar y regenerar", el("kbd", {}, "E")),
        el("button", { class: "ghost", disabled: dis || S.q.items.length < 2, onclick: skip }, "Saltar", el("kbd", {}, "→")));
    };

    const scriptCard = (it) => {
      const ti = el("input", { type: "text", maxlength: 100, value: S.draft.title, class: "rv-title" }); ti.addEventListener("input", () => { S.draft.title = ti.value; });
      const ta = el("textarea", { rows: 9, maxlength: 2500 }); ta.value = S.draft.script;
      const cnt = el("span", { class: "dim" }); const upd = () => { const w = S.draft.script.split(/\s+/).filter(Boolean).length; cnt.textContent = `${w} palabras · ≈ ${Math.round(w / 2.4)} s de voz`; }; upd();
      ta.addEventListener("input", () => { S.draft.script = ta.value; upd(); });
      return el("div", { class: "card rv-card" },
        el("div", { class: "row" }, el("span", { class: "tag" }, S.d.category), it.needsReview ? tag("REVISIÓN RECOMENDADA") : null, S.d.sourceUrl ? el("a", { class: "btn", href: S.d.sourceUrl, target: "_blank", rel: "noopener noreferrer" }, "Ver fuente") : null),
        field("Título", ti), field("Guion de locución", ta, "puedes editarlo antes de aprobar"), cnt,
        S.d.reasons.length ? el("div", { class: "rv-warn" }, S.d.reasons.map((r) => el("div", {}, `⚠ ${r}`))) : null,
        S.d.notes.length ? el("div", { class: "dim" }, S.d.notes.map((n) => el("div", {}, `ℹ ${n}`))) : null,
        S.d.reasons.length || S.d.notes.length ? fixBox() : null,
        el("p", { class: "dim" }, "Al aprobar se genera la voz y el vídeo; después aparecerá aquí para su aprobación final."));
    };
    /** Corregir los avisos con Ollama: devuelve una propuesta que se acepta o se descarta (nunca se aplica sola). */
    const askFix = async () => {
      S.fix = { busy: true }; paintBody();
      try { S.fix = { proposal: await post(`/v1/admin/videos/${S.cur}/fix-warnings`, { script: S.draft.script, hint: S.hint }) }; }
      catch (e) { S.fix = null; toast(e.message); }
      paintBody();
    };
    const fixBox = () => {
      const f = S.fix;
      if (f?.proposal) {
        const r = f.proposal, left = [...r.after.reasons.map((x) => `⚠ ${x}`), ...r.after.notes.map((x) => `ℹ ${x}`)];
        return el("div", { class: "rv-fix" },
          el("div", { class: "row" }, el("strong", {}, "✨ Propuesta de Ollama"), el("span", { class: "tag" }, `resuelve ${r.resolved}`), el("span", { class: "tag" }, `quedan ${r.remaining}`), el("span", { class: "dim" }, `${(r.ms / 1000).toFixed(1)} s`)),
          el("p", { class: "rv-prop" }, r.script),
          left.length ? el("div", { class: "dim" }, left.map((x) => el("div", {}, x))) : el("div", { class: "rv-ok" }, "✔ Sin avisos con esta versión"),
          el("div", { class: "row" }, el("button", { class: "on", onclick: () => { S.draft.script = r.script; S.d.reasons = r.after.reasons; S.d.notes = r.after.notes; S.fix = null; paintBody(); toast("Propuesta aplicada al guion (se guarda al aprobar)"); } }, "Usar propuesta"),
            el("button", { class: "ghost", onclick: () => { S.fix = null; paintBody(); } }, "Descartar"), el("button", { class: "ghost", onclick: askFix }, "Volver a intentarlo")));
      }
      const hi = el("input", { type: "text", maxlength: 300, value: S.hint, placeholder: "Indicaciones opcionales (p. ej. «más corto», «cita la fuente»)", class: "rv-hint", disabled: f?.busy ? "" : null });
      hi.addEventListener("input", () => { S.hint = hi.value; });
      return el("div", { class: "rv-fix" }, el("div", { class: "row" }, el("button", { disabled: f?.busy ? "" : null, onclick: askFix }, f?.busy ? "Ollama está corrigiendo…" : "✨ Corregir con Ollama"), f?.busy ? el("span", { class: "vm-spin" }) : null, hi),
        el("p", { class: "dim" }, "Ollama (en tu equipo) reescribe el guion para resolver los avisos usando solo lo que dice la fuente. Te enseña una propuesta: tú decides."));
    };
    const videoCard = (it) => {
      const des = el("textarea", { rows: 3, maxlength: 500 }); des.value = S.draft.description; des.addEventListener("input", () => { S.draft.description = des.value; });
      const hs = el("input", { type: "text", value: S.draft.hashtags, placeholder: "noticias valencia carrilbici" }); hs.addEventListener("input", () => { S.draft.hashtags = hs.value; });
      const tg = S.d.targets.filter((t) => t.enabled && t.status === "PENDING");
      return el("div", { class: "rv-two" },
        el("div", { class: "card rv-media" }, S.d.video ? el("video", { controls: "", preload: "metadata", src: S.d.video.url }) : el("p", { class: "dim" }, "Sin vídeo"),
          S.d.backgrounds.length ? el("div", { class: "vm-bgs rv-bgs" }, S.d.backgrounds.map((b) => el("figure", { class: "vm-bgf" }, el("img", { src: b.url, alt: "Fondo" }), el("figcaption", { class: "dim" }, [b.provider, b.creator].filter(Boolean).join(" · "))))) : null),
        el("div", { class: "card rv-card" },
          el("h2", {}, S.d.title), el("div", { class: "row" }, el("span", { class: "tag" }, S.d.category), S.d.video?.durationSec ? el("span", { class: "dim" }, `${S.d.video.durationSec} s`) : null),
          el("h3", { class: "rv-h3" }, "Publicación"),
          tg.length ? el("div", { class: "rv-targets" }, tg.map((t) => { const cb = el("input", { type: "checkbox", id: `t-${t.accountId}` }); cb.checked = S.targets.has(t.accountId); cb.addEventListener("change", () => { cb.checked ? S.targets.add(t.accountId) : S.targets.delete(t.accountId); paintBody(); });
            return el("label", { class: `rv-t ${cb.checked ? "on" : ""}`, for: `t-${t.accountId}` }, cb, el("strong", {}, t.platform), el("span", { class: "dim" }, t.label)); }))
            : el("p", { class: "dim" }, "No hay cuentas activas para publicar (se aprobará sin publicar). Añádelas en «Cuentas»."),
          field("Texto de la publicación", des, "común a todas las redes"), field("Etiquetas", hs, "sin #, separadas por espacios"),
          S.d.reasons.length ? el("div", { class: "rv-warn" }, S.d.reasons.map((r) => el("div", {}, `⚠ ${r}`))) : null));
    };

    const paintBody = () => {
      const it = S.q.items.find((x) => x.id === S.cur);
      if (!it && S.focus) {
        const st = S.fs?.status || "RECEIVED", fail = st === "FAILED" || (S.fs?.error && (st === "APPROVED" || st === "RECEIVED"));
        const phase = { RECEIVED: "Ollama está escribiendo el guion con los hechos de la noticia…", ANALYZING: "Ollama está escribiendo el guion con los hechos de la noticia…", APPROVED: "Generando la voz y el vídeo con el motor nativo…", RENDERING: "Generando la voz y el vídeo con el motor nativo…" }[st];
        body.replaceChildren(...clean([S.flash ? el("div", { class: `rv-flash ${S.flash.ok ? "ok" : "no"}` }, S.flash.text) : null,
          el("div", { class: "card rv-empty" },
            phase && !fail ? [el("span", { class: "vm-spin big" }), el("h2", {}, phase), el("p", { class: "dim" }, "Esta pantalla se actualiza sola: en cuanto haya algo que decidir aparecerá aquí.")]
              : st === "REJECTED" ? [el("div", { class: "rv-big no" }, "✕"), el("h2", {}, "Rechazado"), el("p", { class: "dim" }, "No se publicará.")]
              : st === "RENDERED" ? [el("div", { class: "rv-big" }, "✔"), el("h2", {}, "Aprobado: en cola de publicación"), el("p", { class: "dim" }, "Los envíos se procesan en segundo plano; el resultado de cada red aparece en «Publicaciones».")]
              : [el("div", { class: "rv-big no" }, "!"), el("h2", {}, "Algo falló"), el("p", { class: "dim" }, S.fs?.error || "Revisa los registros del servidor.")],
            phase && !fail ? null : el("div", { class: "row" }, el("button", { onclick: () => { tab = "publicaciones"; render(); } }, "Ver publicaciones"), el("button", { class: "on", onclick: () => { tab = "nueva"; render(); } }, "Nueva publicación")))]));
        keys.textContent = ""; return;
      }
      if (!it) {
        body.replaceChildren(...clean([S.flash ? el("div", { class: `rv-flash ${S.flash.ok ? "ok" : "no"}` }, S.flash.text) : null,
          el("div", { class: "card rv-empty" }, el("div", { class: "rv-big" }, "✔"), el("h2", {}, "Todo al día"), el("p", { class: "dim" }, S.q.processing.length ? `Se están procesando ${S.q.processing.length} noticia(s): aparecerán aquí en cuanto estén listas.` : "No hay nada pendiente de aprobar. Las noticias nuevas llegan por n8n, dev.ps1 o la API."),
            el("div", { class: "row" }, el("button", { onclick: () => { tab = "publicaciones"; render(); } }, "Ver publicaciones"), el("button", { onclick: () => { tab = "videos"; render(); } }, "Todos los vídeos")))]));
        keys.textContent = ""; return;
      }
      if (!S.d) { body.replaceChildren(el("div", { class: "fm-skel" }, [1, 2, 3].map(() => el("div", { class: "skel" })))); return; }
      body.replaceChildren(...clean([S.flash ? el("div", { class: `rv-flash ${S.flash.ok ? "ok" : "no"}` }, S.flash.text) : null,
        el("div", { class: "rv-kind" }, it.kind === "script" ? "Revisa el guion" : "Aprueba el vídeo final", el("span", { class: "dim" }, it.kind === "script" ? " · lo que apruebes se convierte en voz y vídeo" : " · lo que apruebes se publica en las redes que marques")),
        it.kind === "script" ? scriptCard(it) : videoCard(it), actions(it)]));
      keys.textContent = "Atajos: A aprobar · R rechazar (dos veces) · E editor · → saltar · fuera de los campos de texto";
    };

    const onKey = (e) => {
      if (e.metaKey && e.key !== "Enter") return;
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); approve(); return; }
      if (typing || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "a") { e.preventDefault(); approve(); } else if (k === "r") { e.preventDefault(); reject(); } else if (k === "e") { e.preventDefault(); openEditor(); } else if (k === "arrowright" || k === "s") { e.preventDefault(); skip(); }
      else if (k === "escape" && S.confirmReject) { S.confirmReject = false; paintBody(); }
    };
    document.addEventListener("keydown", onKey);
    root.cleanup = () => { clearInterval(timer); document.removeEventListener("keydown", onKey); };

    await loadQueue();
    if (S.q.items.length) await select(order()[0].id); else { paintBody(); paintHead(); }
    // refresco suave: contadores, «en proceso» y nuevos elementos (sin tocar lo que estás editando)
    timer = setInterval(async () => { try { const before = S.q.items.length; await loadQueue(); paintHead(); if (!S.cur && S.q.items.length) await select(order()[0].id); else if (S.cur && !S.q.items.some((x) => x.id === S.cur)) { await select(order()[0]?.id || null); } else if (before !== S.q.items.length && !S.cur) paintBody(); } catch { /* reintenta */ } }, S.focus ? 2500 : 5000);
    root.append(head, proc, body, keys);
    return root;
  },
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
    const root = el("div", { class: "vm" });
    let timer; root.cleanup = () => clearInterval(timer);
    const STATUS = { AWAITING_VIDEO_REVIEW: "Pendiente de aprobar", RENDERED: "Listo", REJECTED: "Rechazado", RENDERING: "Renderizando…", APPROVED: "En cola", FAILED: "Fallido" };
    const svgIcon = (str) => { try { const doc = new DOMParser().parseFromString(str, "image/svg+xml"); if (doc.querySelector("parsererror")) return el("span"); const n = document.importNode(doc.documentElement, true); n.setAttribute("class", "ico"); n.setAttribute("aria-hidden", "true"); return n; } catch { return el("span"); } };

    async function showList() {
      clearInterval(timer);
      const { items } = await api("/v1/admin/videos");
      root.replaceChildren(
        el("div", { class: "row vm-head" }, el("h2", {}, "Vídeos"), el("span", { class: "dim" }, "Pulsa uno para ver y cambiar su título, texto, categoría, iconos y fondos, y mandarlo a regenerar.")),
        items.length ? el("div", { class: "vm-grid" }, items.map((v) => el("button", { class: `vm-card ${v.status === "AWAITING_VIDEO_REVIEW" ? "attn" : ""}`, onclick: () => showEditor(v.id) },
          v.thumb ? el("img", { src: v.thumb, alt: "", loading: "lazy", class: "vm-thumb" }) : el("div", { class: "vm-thumb ph" }, "Sin imagen"),
          el("div", { class: "vm-card-b" }, el("strong", { class: "vm-t" }, v.title), el("div", { class: "row" }, tag(v.status), el("span", { class: "tag" }, v.category), v.durationMs ? el("span", { class: "dim" }, `${Math.round(v.durationMs / 1000)} s`) : null),
            el("span", { class: "dim" }, STATUS[v.status] || v.status))))) : el("p", { class: "dim" }, "Aún no hay vídeos."));
    }

    async function showEditor(id) {
      clearInterval(timer);
      let d = await api(`/v1/admin/videos/${id}`);
      let D; // borrador editable
      const fresh = () => { D = { title: d.title, script: d.script, category: d.category, scenes: d.scenes.map((s) => s.icons.map((i) => i.key)), imageQueries: [...d.imageQueries], mode: d.imagesMode, pinned: d.pinned.map((p) => ({ keep: p.index, thumb: p.thumb, provider: p.provider, creator: p.creator, license: p.license })) }; };
      fresh();
      const iconSvgs = new Map(d.scenes.flatMap((s) => s.icons.map((i) => [i.key, i.svg])));
      const S = { openPicker: -1, results: null, warn: [], q: "", busy: false, iconRes: [] };
      const changes = () => {
        const c = {};
        if (D.title !== d.title) c.title = D.title;
        if (D.script !== d.script) c.script = D.script;
        if (D.category !== d.category) c.category = D.category;
        const sc = d.scenes.flatMap((s, i) => (s.editable && JSON.stringify(D.scenes[i]) !== JSON.stringify(s.icons.map((x) => x.key)) ? [{ index: i, icons: D.scenes[i] }] : []));
        if (sc.length) c.scenes = sc;
        if (JSON.stringify(D.imageQueries) !== JSON.stringify(d.imageQueries)) c.imageQueries = D.imageQueries;
        const pinSame = JSON.stringify(D.pinned.map((p) => p.keep ?? p.token)) === JSON.stringify(d.pinned.map((p) => p.index));
        if (D.mode !== d.imagesMode || (D.mode === "pinned" && !pinSame)) c.images = { mode: D.mode, ...(D.mode === "pinned" ? { pinned: D.pinned.map((p) => (p.token ? { token: p.token } : { keep: p.keep })) } : {}) };
        return c;
      };
      const dirty = () => Object.keys(changes()).length > 0;
      const save = async (regen) => {
        const c = changes();
        if (!Object.keys(c).length && !regen) return toast("No hay cambios");
        S.busy = true; paint();
        try {
          if (Object.keys(c).length) await api(`/v1/admin/videos/${id}`, { method: "PATCH", body: JSON.stringify(c), });
          if (regen) { await post(`/v1/admin/videos/${id}/regenerate`); toast("Regenerando el vídeo…"); } else toast("Cambios guardados");
          d = await api(`/v1/admin/videos/${id}`); fresh(); S.results = null; S.openPicker = -1;
          if (d.busy) poll();
        } catch (e) { toast(e.message); } finally { S.busy = false; paint(); }
      };
      const poll = () => { clearInterval(timer); timer = setInterval(async () => { try { const n = await api(`/v1/admin/videos/${id}`); if (!n.busy) { clearInterval(timer); d = n; fresh(); toast(n.error ? "El render falló: " + n.error : "Vídeo regenerado"); paint(); } else if (!d.busy) { d = n; paint(); } } catch { /* reintenta */ } }, 2500); };
      const decide = async (decision) => { try { await post(`/v1/articles/${id}/video-decision`, { decision, decidedBy: "admin-panel" }); d = await api(`/v1/admin/videos/${id}`); fresh(); toast(decision === "approve" ? "Vídeo aprobado" : "Vídeo rechazado"); } catch (e) { toast(e.message); } paint(); };

      const field = (label, node, hint) => el("label", { class: "vm-f" }, el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null), node);
      const input = (key, max) => { const i = el("input", { type: "text", maxlength: max, value: D[key] }); i.addEventListener("input", () => { D[key] = i.value; paintBar(); }); return i; };
      const words = () => D.script.split(/\s+/).filter(Boolean).length;

      const iconPicker = (si) => {
        const q = el("input", { type: "search", placeholder: "Buscar icono (bici, ciudad, dinero…)", class: "vm-iq", autocomplete: "off" });
        const grid = el("div", { class: "vm-icons" });
        const show = (items) => { for (const i of items) iconSvgs.set(i.key, i.svg); grid.replaceChildren(...(items.length ? items.map((i) => el("button", { class: "vm-ib", title: i.key, onclick: () => { if (!D.scenes[si].includes(i.key) && D.scenes[si].length < 5) D.scenes[si].push(i.key); paint(); } }, svgIcon(i.svg), el("span", {}, i.key.replace("emoji:", "")))) : [el("span", { class: "dim" }, "Sin resultados")])); };
        let t; const run = async () => { try { show((await api(`/v1/admin/icons?q=${encodeURIComponent(q.value)}`)).items); } catch (e) { toast(e.message); } };
        q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(run, 200); }); run();
        return el("div", { class: "vm-picker" }, q, grid);
      };

      const searchBox = () => {
        const q = el("input", { type: "search", placeholder: "Buscar fondos (p. ej. city street, parlamento…)", value: S.q || D.imageQueries[0] || "", class: "vm-iq", autocomplete: "off" });
        const go = async () => {
          S.q = q.value.trim(); if (S.q.length < 2) return; S.results = "loading"; paint();
          try { const r = await post("/v1/admin/images/search", { q: S.q }); S.results = r.items; S.warn = r.warnings; } catch (e) { S.results = []; S.warn = [e.message]; }
          paint();
        };
        q.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
        const res = S.results === "loading" ? el("div", { class: "fm-skel vm-skel" }, [1, 2, 3, 4].map(() => el("div", { class: "skel" }))) : Array.isArray(S.results) ? el("div", { class: "vm-res" }, S.results.length ? S.results.map((r) => { const on = D.pinned.some((p) => p.token === r.token);
          return el("button", { class: `vm-r ${on ? "on" : ""}`, title: `${r.title || "Sin título"} — ${r.creator || "autor desconocido"} (${r.license})`, onclick: () => { if (on) D.pinned = D.pinned.filter((p) => p.token !== r.token); else if (D.pinned.length < 3) { D.pinned.push({ token: r.token, thumb: r.thumb, provider: r.provider, creator: r.creator, license: r.license }); D.mode = "pinned"; } else toast("Máximo 3 fondos"); paint(); } },
            el("img", { src: r.thumb, alt: "", loading: "lazy" }), el("span", { class: "vm-badge" }, r.provider), on ? el("span", { class: "vm-check" }, "✓") : null); }) : el("p", { class: "dim" }, "Sin resultados.")) : null;
        return el("div", { class: "vm-search" }, el("span", { class: "vm-l" }, "Buscar otros fondos", el("span", { class: "dim" }, " · Openverse y Pixabay (Enter)")), el("div", { class: "row" }, q, el("button", { onclick: go }, "Buscar")), S.warn.length ? el("p", { class: "dim" }, S.warn.join(" · ")) : null, res);
      };

      const bar = el("div", { class: "vm-bar card" });
      const paintBar = () => {
        const dis = !d.editable || S.busy || d.busy;
        bar.replaceChildren(
          el("span", { class: dirty() ? "vm-dirty" : "dim" }, dirty() ? "● Cambios sin guardar" : "Sin cambios"),
          el("div", { class: "row" },
            el("button", { disabled: !dirty() || dis, onclick: () => { fresh(); S.results = null; paint(); } }, "Descartar"),
            el("button", { disabled: !dirty() || dis, onclick: () => save(false) }, "Guardar"),
            el("button", { class: "on", disabled: dis || !d.canRegenerate, title: d.canRegenerate ? "Guarda los cambios y vuelve a generar la voz y el vídeo" : d.regenerateReason, onclick: () => save(true) }, "Guardar y regenerar")));
      };

      function paint() {
        const sceneCards = d.scenes.map((s, i) => el("div", { class: "vm-scene" },
          el("div", { class: "row" }, el("strong", {}, `Escena ${i + 1}`), el("span", { class: "tag" }, s.layout), s.keyword ? el("span", { class: "dim" }, `«${s.keyword}»`) : null),
          s.editable ? el("div", { class: "row vm-chips" }, D.scenes[i].map((k) => el("span", { class: "vm-ic" }, iconSvgs.has(k) ? svgIcon(iconSvgs.get(k)) : null, el("span", {}, k.replace("emoji:", "")), el("button", { class: "ghost", "aria-label": `Quitar ${k}`, disabled: D.scenes[i].length <= 1 || !d.editable, onclick: () => { D.scenes[i] = D.scenes[i].filter((x) => x !== k); paint(); } }, "✕"))),
            el("button", { class: "ghost", disabled: D.scenes[i].length >= 5 || !d.editable, onclick: () => { S.openPicker = S.openPicker === i ? -1 : i; paint(); } }, S.openPicker === i ? "Cerrar" : "＋ Icono")) : el("span", { class: "dim" }, "Esta escena muestra una cifra, cita o comparación: no lleva iconos."),
          S.openPicker === i ? iconPicker(i) : null));
        const used = d.backgrounds.length ? d.backgrounds.map((b) => el("figure", { class: "vm-bgf" }, el("img", { src: b.url, alt: "Fondo usado", loading: "lazy" }), el("figcaption", { class: "dim" }, [b.provider, b.creator].filter(Boolean).join(" · ") || "fondo"))) : [el("span", { class: "dim" }, d.imagesMode === "none" ? "Sin fotos (solo fondo animado)." : "Aún no se usaron fotos en el último render.")];
        const modeBtn = (m, label) => el("button", { class: `chip ${D.mode === m ? "on" : ""}`, disabled: !d.editable || (m === "pinned" && !D.pinned.length), title: m === "pinned" && !D.pinned.length ? "Elige al menos un fondo en la búsqueda" : "", onclick: () => { D.mode = m; paint(); } }, label);
        const q = el("input", { type: "text", value: D.imageQueries.join(", "), placeholder: "city street, parlamento", disabled: !d.editable }); q.addEventListener("change", () => { D.imageQueries = q.value.split(",").map((x) => x.trim()).filter((x) => x.length >= 2).slice(0, 3); paintBar(); });
        const ta = el("textarea", { rows: 8, maxlength: 2500, disabled: !d.editable }); ta.value = D.script; ta.addEventListener("input", () => { D.script = ta.value; counter.textContent = `${words()} palabras · ≈ ${Math.round(words() / 2.4)} s de voz`; paintBar(); });
        const counter = el("span", { class: "dim" }, `${words()} palabras · ≈ ${Math.round(words() / 2.4)} s de voz`);
        const sel = el("select", { disabled: !d.editable }, d.categories.map((c) => el("option", { value: c }, c))); sel.value = D.category; sel.addEventListener("change", () => { D.category = sel.value; paintBar(); });
        const ti = input("title", 100); ti.disabled = !d.editable;
        root.replaceChildren(...[
          el("div", { class: "row vm-head" }, el("button", { class: "ghost", onclick: () => showList() }, "← Vídeos"), el("h2", {}, d.title), tag(d.status)),
          d.busy ? el("div", { class: "card vm-busy" }, el("span", { class: "vm-spin" }), " Regenerando el vídeo… (voz + render). Esta pantalla se actualiza sola.") : null,
          d.error ? el("div", { class: "card attn" }, el("strong", {}, "Último error: "), d.error) : null,
          el("div", { class: "vm-cols" },
            el("div", { class: "vm-left" },
              d.video ? el("div", { class: "card" }, el("video", { controls: "", preload: "metadata", src: d.video.url }), el("p", { class: "dim" }, d.video.durationSec ? `${d.video.durationSec} s` : "")) : el("div", { class: "card dim" }, "Todavía no hay vídeo."),
              d.status === "AWAITING_VIDEO_REVIEW" ? el("div", { class: "row" }, el("button", { class: "ok", onclick: () => decide("approve") }, "Aprobar para publicar"), el("button", { class: "no", onclick: () => decide("reject") }, "Rechazar")) : null,
              el("div", { class: "card" }, el("h2", {}, "Fondos del último render"), el("div", { class: "vm-bgs" }, used))),
            el("div", { class: "vm-right" },
              el("div", { class: "card" }, el("h2", {}, "Contenido"), field("Título", ti, "hasta 100 caracteres"), field("Texto del vídeo", ta, ""), counter, field("Categoría", sel, "cambia la paleta y los gráficos")),
              el("div", { class: "card" }, el("h2", {}, "Iconos de las escenas"), d.scenes.length ? sceneCards : el("p", { class: "dim" }, "Este vídeo no tiene escenas propuestas: se infieren del texto al renderizar.")),
              el("div", { class: "card" }, el("h2", {}, "Fondos"), d.imagesEnabled ? [
                el("div", { class: "row vm-chips" }, modeBtn("auto", "Automático"), modeBtn("pinned", `Elegidos a mano (${D.pinned.length})`), modeBtn("none", "Sin fotos")),
                D.mode === "auto" ? field("Búsqueda automática", q, "separa con comas, hasta 3") : null,
                D.pinned.length ? el("div", { class: "vm-bgs" }, D.pinned.map((p, i) => el("figure", { class: "vm-bgf" }, el("img", { src: p.thumb, alt: "Fondo elegido" }), el("figcaption", { class: "row" }, el("span", { class: "dim" }, [p.provider, p.creator].filter(Boolean).join(" · ")), el("button", { class: "ghost", "aria-label": "Quitar fondo", onclick: () => { D.pinned.splice(i, 1); if (!D.pinned.length && D.mode === "pinned") D.mode = "auto"; paint(); } }, "✕"))))) : null,
                d.editable ? searchBox() : null,
                el("p", { class: "dim" }, "Las imágenes vienen de los servicios activos (Openverse, y Pixabay si está activo). Se descargan al regenerar y el vídeo cita su autor y licencia.")] : el("p", { class: "dim" }, "Las fotos están desactivadas (IMAGES_ENABLED=false).")),
              !d.editable ? el("p", { class: "dim" }, `El estado ${d.status} no permite editar ahora.`) : null)),
          bar].filter((x) => x != null));
        paintBar();
      }
      paint();
      if (d.busy) poll();
    }
    await showList();
    if (deepLink.video) { const vid = deepLink.video; deepLink.video = null; await showEditor(vid); }
    return root;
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
  for (const [id, label] of TABS) nav.append(el("button", { class: id === tab ? "on" : "", onclick: () => { tab = id; render(); } }, label, id === "revision" ? el("span", { class: "nbadge", hidden: queueBadge ? null : "" }, queueBadge || "") : null));
  api("/v1/admin/queue").then((q) => badge(q.items.length)).catch(() => undefined);
  api("/v1/admin/overview").then((o) => { const b = $("#build"); if (b) b.textContent = `panel ${o.panel?.build ?? "?"}`; }).catch(() => undefined);
  view.firstChild?.cleanup?.(); view.classList.toggle("wide", tab === "feeds");
  try { view.replaceChildren(await views[tab]()); } catch (e) { view.replaceChildren(el("p", { class: "FAILED" }, e.message)); }
}
$("#logout").addEventListener("click", () => { key = ""; store.set(""); render(); });
render();
