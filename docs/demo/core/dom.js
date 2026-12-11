/** DOM seguro (solo textContent, nunca HTML a partir de datos), avisos, diálogos y gráficos pequeños. */
import { tag } from "./format.js";
import { ui } from "./state.js";

// Todo el contenido dinámico se inserta con textContent (nodos de texto); no se genera HTML a partir de datos.
export const $ = (s) => document.querySelector(s);

export const el = (tag, props, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};

/** Avisos: los correctos duran 6 s en una región `status`; los errores se quedan hasta cerrarlos, en una región `alert` (WCAG 2.2.1 y 4.1.3). */
export const toast = (m, isError = false) => {
  if (isError && !ui.key) return; // sesión caducada: ya se muestra el aviso en la pantalla de acceso
  if (isError) {
    const a = $("#alert");
    a.replaceChildren(
      el("span", {}, m),
      el("button", { class: "ghost", "aria-label": "Cerrar aviso", onclick: () => a.classList.remove("show") }, "✕")
    );
    a.classList.add("show");
    return;
  }
  const t = $("#toast");
  t.textContent = m;
  t.classList.add("show");
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => t.classList.remove("show"), 6000);
};

/** Diálogo modal nativo: el navegador atrapa el foco y cierra con Esc; al cerrar se devuelve el foco a quien lo abrió. */
export function dialog(title, build, { wide = false } = {}) {
  const opener = document.activeElement;
  const d = el("dialog", { class: `dlg${wide ? " dlg-wide" : ""}`, "aria-labelledby": "dlg-t" });
  const close = (v) => {
    d.close();
    d.dispatchEvent(new CustomEvent("result", { detail: v }));
  };
  d.append(el("h2", { id: "dlg-t" }, title), build(close));
  d.addEventListener("close", () => {
    d.remove();
    try {
      opener?.focus?.();
    } catch {
      /* ya no existe */
    }
  });
  document.body.append(d);
  d.showModal();
  return new Promise((res) => d.addEventListener("result", (e) => res(e.detail), { once: true })).then(
    (v) => v,
    () => undefined
  );
}

export const confirmDialog = (title, msg, okLabel = "Confirmar") =>
  dialog(title, (close) =>
    el(
      "div",
      {},
      el("p", {}, msg),
      el(
        "div",
        { class: "dlg-actions" },
        el("button", { onclick: () => close(false), autofocus: "" }, "Cancelar"),
        el("button", { class: "on", onclick: () => close(true) }, okLabel)
      )
    )
  ).then((v) => v === true);

// ---- gráficos sin librerías: SVG creado con createElementNS y barras con propiedades CSSOM (compatible con la CSP estricta) ----
export const NS = "http://www.w3.org/2000/svg";

export const svg = (tag, attrs, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};

export function bar(value, max, cls) {
  const b = el("div", { class: `bar ${cls || ""}` });
  b.style.width = `${Math.max(max ? (value / max) * 100 : 0, value ? 2 : 0)}%`;
  return el("div", { class: "track" }, b);
}

export function ring(p, label) {
  const r = 26,
    c = 2 * Math.PI * r;
  return svg(
    "svg",
    { viewBox: "0 0 64 64", width: 64, height: 64, role: "img", "aria-label": `${label}: ${p}%` },
    svg("circle", { cx: 32, cy: 32, r, fill: "none", "stroke-width": 7, class: "ring-bg" }),
    svg("circle", {
      cx: 32,
      cy: 32,
      r,
      fill: "none",
      "stroke-width": 7,
      class: "ring-fg",
      "stroke-linecap": "round",
      "stroke-dasharray": `${(c * p) / 100} ${c}`,
      transform: "rotate(-90 32 32)"
    }),
    svg("text", { x: 32, y: 36, "text-anchor": "middle", class: "ring-t" }, `${p}%`)
  );
}

export function sparkbars(daily) {
  const W = 560,
    H = 120,
    n = daily.length,
    bw = W / n,
    max = Math.max(1, ...daily.map((d) => Math.max(d.received, d.published, d.failed)));
  const kids = [svg("line", { x1: 0, y1: H - 18, x2: W, y2: H - 18, class: "axis" })];
  daily.forEach((d, i) => {
    const x = i * bw,
      h = (v) => (v / max) * (H - 36);
    kids.push(
      svg(
        "rect",
        { x: x + 3, y: H - 18 - h(d.received), width: bw * 0.38, height: h(d.received), rx: 2, class: "b-rec" },
        svg("title", {}, `${d.day} · recibidas ${d.received}`)
      )
    );
    kids.push(
      svg(
        "rect",
        {
          x: x + 3 + bw * 0.4,
          y: H - 18 - h(d.published),
          width: bw * 0.38,
          height: h(d.published),
          rx: 2,
          class: "b-pub"
        },
        svg("title", {}, `${d.day} · publicadas ${d.published}`)
      )
    );
    if (d.failed)
      kids.push(
        svg(
          "circle",
          { cx: x + bw * 0.5, cy: H - 8, r: 3, class: "b-bad" },
          svg("title", {}, `${d.day} · fallidas ${d.failed}`)
        )
      );
    if (i % Math.ceil(n / 7) === 0)
      kids.push(svg("text", { x: x + bw / 2, y: H - 2, "text-anchor": "middle", class: "tick" }, d.day.slice(5)));
  });
  return svg(
    "svg",
    { viewBox: `0 0 ${W} ${H}`, class: "spark", role: "img", "aria-label": "Recibidas y publicadas por día" },
    kids
  );
}

export const ICONS = {
  revision: "M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5",
  nueva: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v8M8 12h8",
  videos: "M4 5h16v14H4zM10 9l5 3-5 3z",
  noticias: "M5 4h12v16H7a2 2 0 01-2-2zM17 8h3v10a2 2 0 01-2 2M8 8h6M8 12h6M8 16h4",
  producto: "M4 9h16v10a1 1 0 01-1 1H5a1 1 0 01-1-1zM4 9l2-4 2.7 4M8.7 9l2-4 2.7 4M13.4 9l2-4 2.7 4",
  clips: "M4 6h12a2 2 0 012 2v8a2 2 0 01-2 2H4zM18 10l4-2v8l-4-2",
  publicaciones: "M21 3L3 11l7 3 3 7zM10 14l11-11",
  cuentas:
    "M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM17 11a3 3 0 100-6M21 20v-1a4 4 0 00-3-3.8",
  feeds: "M5 5a14 14 0 0114 14M5 11a8 8 0 018 8M6 19a1 1 0 100-2 1 1 0 000 2z",
  panorama: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  retencion: "M3 5c4 0 5 3 8 6s5 6 10 7M3 20h18",
  auditoria: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"
};

/**
 * Barra de progreso de una publicación (estimada con lo que tardaron las anteriores): etiqueta, porcentaje, tiempo transcurrido y estimado.
 * Usa <progress> (accesible y sin estilos en línea). `.update(p)` la actualiza en el sitio, sin repintar.
 */
export function progressBar(p) {
  const label = el("strong", {}),
    stats = el("span", { class: "dim pg-s" }),
    bar = el("progress", { max: 100, class: "pg-b" });
  // las dos cargas de la generación (voz y vídeo), cada una con su barra; solo aparecen mientras se genera
  const phases = el("div", { class: "pg-ph", role: "list", "aria-label": "Las dos cargas: voz y vídeo" });
  const box = el(
    "div",
    { class: "pg", role: "group", "aria-label": "Progreso de la publicación" },
    el("div", { class: "row pg-h" }, label, stats),
    bar,
    phases
  );
  const STATE_ES = {
    pending: "pendiente",
    waiting: "en cola",
    running: "en curso",
    done: "terminada",
    error: "con error"
  };
  const drawPhases = (list) => {
    phases.hidden = !list || !list.length;
    phases.replaceChildren(
      ...(list || []).map((f) => {
        const b = el("progress", { max: 100, class: `pg-b pg-${f.state}` });
        if (f.percent == null) b.removeAttribute("value");
        else b.value = f.percent;
        b.setAttribute(
          "aria-label",
          `${f.label}: ${STATE_ES[f.state] || f.state}${f.percent != null ? `, ${f.percent} %` : ""}`
        );
        const meta = [
          f.percent != null && f.state !== "done" ? `${f.percent} %` : "",
          f.detail,
          f.etaSec != null && f.state === "running" ? `≈ ${f.etaSec} s` : "",
          f.elapsedSec != null && f.state !== "pending" ? `${f.elapsedSec} s` : ""
        ].filter(Boolean);
        return el(
          "div",
          { class: "pg-ph-row", role: "listitem" },
          el("strong", { class: "pg-ph-l" }, f.label),
          b,
          el("span", { class: "dim pg-ph-s" }, meta.join(" · "))
        );
      })
    );
  };
  box.update = (q) => {
    drawPhases(q.phases);
    label.textContent = q.label;
    const parts = [];
    if (q.percent != null) parts.push(`${q.percent} %`);
    if (q.etaSec != null) parts.push(`≈ ${q.etaSec} s restantes`);
    if (q.elapsedSec != null && !q.waitingForYou) parts.push(`${q.elapsedSec} s`);
    stats.textContent = parts.join(" · ");
    if (q.percent == null) bar.removeAttribute("value");
    else bar.value = q.percent;
    bar.setAttribute("aria-label", `${q.label}${q.percent != null ? `: ${q.percent} %` : ""}`);
  };
  box.update(p);
  return box;
}

/**
 * Imagen de vista previa que no se queda en un icono roto: si falla, reintenta una vez a los 6 s y, si sigue sin cargar, muestra «Sin vista
 * previa» con el motivo que dio el servidor (por ejemplo «miniatura: HTTP 429 · original: HTTP 403»). La tarjeta sigue pudiéndose elegir.
 */
export function previewImg(src, props = {}) {
  const img = el("img", { src, loading: "lazy", ...props });
  let retried = false;
  img.addEventListener("error", async () => {
    if (!retried) {
      retried = true;
      await new Promise((r) => setTimeout(r, 6000));
      if (img.isConnected) img.src = `${src}${src.includes("?") ? "&" : "?"}r=1`;
      return;
    }
    let reason = "";
    try {
      const r = await fetch(src);
      if (!r.ok) reason = String((await r.json()).reason || "");
    } catch {
      /* sin motivo */
    }
    img.replaceWith(
      el(
        "div",
        {
          class: "vm-nop",
          role: "img",
          "aria-label": "Sin vista previa",
          title: reason || "No se pudo cargar la vista previa; puedes elegirla igualmente"
        },
        el("span", {}, "Sin vista previa"),
        reason ? el("small", {}, reason.slice(0, 80)) : null
      )
    );
  });
  return img;
}

/**
 * Reproductor con «poster»: si hay portada elegida se ve entera (sin recortar) encima del vídeo, con un botón de play en el centro
 * a modo de previsualización. Al pulsar (o reproducir con los controles) el botón desaparece.
 */
export const player = ({ src, poster, label }) => {
  const video = el("video", {
    controls: "",
    preload: "metadata",
    src,
    poster: poster || null,
    "aria-label": label
  });
  if (!poster) return video;
  const btn = el(
    "button",
    {
      class: "vplay-btn",
      type: "button",
      "aria-label": "Reproducir el vídeo",
      onclick: () => {
        video.play().catch(() => undefined);
      }
    },
    el("span", { class: "vplay-tri", "aria-hidden": "true" })
  );
  video.addEventListener("play", () => {
    btn.hidden = true;
  });
  return el("div", { class: "vplay" }, video, btn);
};

export function table(head, rows, caption) {
  // región con desplazamiento horizontal y foco: en pantallas estrechas la tabla se desliza sin romper la página (WCAG 1.4.10)
  return el(
    "div",
    { class: "tbl-scroll", role: "region", "aria-label": caption || "Tabla", tabindex: "0" },
    el(
      "table",
      {},
      caption ? el("caption", { class: "sr" }, caption) : null,
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          head.map((h) => el("th", { scope: "col" }, h))
        )
      ),
      el(
        "tbody",
        {},
        rows.map((r) =>
          el(
            "tr",
            {},
            r.map((c) => el("td", {}, c))
          )
        )
      )
    )
  );
}
