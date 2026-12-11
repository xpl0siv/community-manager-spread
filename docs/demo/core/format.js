/** Formato de fechas, estados y cifras. */
import { el } from "./dom.js";

export const when = (s) => new Date(s).toLocaleString();

export const STATUS_ES = {
  RECEIVED: "Recibida",
  ANALYZING: "Analizando",
  AWAITING_REVIEW: "Guion por revisar",
  APPROVED: "En cola de render",
  REJECTED: "Rechazada",
  RENDERING: "Renderizando",
  AWAITING_VIDEO_REVIEW: "Vídeo por aprobar",
  RENDERED: "Lista",
  FAILED: "Fallida",
  PENDING: "Pendiente",
  PROCESSING: "Publicando",
  PUBLISHED: "Publicada",
  UNKNOWN: "En duda",
  CANCELLED: "Cancelada"
};

/** Estado con texto en español (el color es un refuerzo, nunca la única señal). */
export const tag = (s) => el("span", { class: `tag ${s}`, title: s }, STATUS_ES[s] || s);

export const ago = (iso) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1
    ? "ahora"
    : m < 60
      ? `hace ${m} min`
      : m < 1440
        ? `hace ${Math.round(m / 60)} h`
        : `hace ${Math.round(m / 1440)} d`;
};

export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

export const mins = (m) =>
  m == null ? "—" : m < 90 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;

/** Enrutamiento por hash: #/seccion y #/videos/<id>. El botón Atrás/Adelante y los enlaces directos funcionan; los datos siguen pidiéndose con la clave. */
export const UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
