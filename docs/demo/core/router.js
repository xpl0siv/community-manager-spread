/** Rutas y navegación: secciones, enlace profundo, insignias y `render` (delegado: lo registra shell, así core y features no dependen de shell). */
import { UUID_RE } from "./format.js";
import { ui } from "./state.js";

/** Pinta la sección actual. Lo registra shell/navigation al cargar (inversión de dependencias). */
let renderer = null;
export const onRender = (fn) => {
  renderer = fn;
};
export const render = (opts) => renderer(opts);

/** Secciones agrupadas por intención: lo que hay que hacer, el contenido, la distribución, las fuentes, el análisis y el sistema. */
export const NAV = [
  [
    "Trabajo",
    [
      ["revision", "Revisión"],
      ["nueva", "Nueva publicación"]
    ]
  ],
  [
    "Contenido",
    [
      ["videos", "Vídeos"],
      ["noticias", "Noticias"],
      ["producto", "Guion de producto"],
      ["clips", "Clips de vídeo"]
    ]
  ],
  [
    "Distribución",
    [
      ["publicaciones", "Publicaciones"],
      ["cuentas", "Cuentas"]
    ]
  ],
  ["Fuentes", [["feeds", "Feeds"]]],
  [
    "Análisis",
    [
      ["panorama", "Panorama 360°"],
      ["retencion", "Retención real"]
    ]
  ],
  ["Sistema", [["auditoria", "Auditoría"]]]
];

export const LABEL = Object.fromEntries(NAV.flatMap(([, it]) => it));

export const deepLink = { video: null, back: null, review: null, noticiasSt: null, pubSt: null };

export const routeOf = (h) => {
  const m = String(h).match(new RegExp(`^#/([a-z]+)(?:/(${UUID_RE}))?$`, "i"));
  return m && Object.hasOwn(LABEL, m[1]) ? { t: m[1], id: m[2] || null } : null;
};

export function setRoute(t, id, replace = false) {
  const h = `#/${t}${id ? `/${id}` : ""}`;
  if (location.hash === h) {
    ui.curHash = h;
    return;
  }
  ui.curHash = h;
  try {
    history[replace ? "replaceState" : "pushState"](null, "", h);
  } catch {
    /* sin historial */
  }
}

export const badges = { revision: 0, publicaciones: 0 };

export const setBadge = (id, n) => {
  badges[id] = n;
  const b = document.querySelector(`#side [data-tab="${id}"] .nbadge`);
  if (b) {
    b.textContent = n || "";
    b.hidden = !n;
    b.setAttribute("aria-label", n ? `${n} pendientes` : "");
  }
};

export const badge = (n) => setBadge("revision", n);

export const go = (t) => {
  ui.tab = t;
  render({ focus: true });
};
