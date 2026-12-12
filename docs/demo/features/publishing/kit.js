import { post } from "../../core/api.js";
import { el, toast } from "../../core/dom.js";
import { deepLink, render } from "../../core/router.js";

export const ackPub = async (PB, kind, ids, undo) => {
  try {
    const r = await post("/v1/admin/acknowledge", { kind, ...(ids ? { ids } : { all: true }), undo: !!undo });
    toast(undo ? `Vuelven a contar como pendientes: ${r.changed}` : `Marcadas como vistas: ${r.changed}`);
    deepLink.pubSt = PB.S.st;
    render();
  } catch (e) {
    toast(e.message, true);
  }
};

// Publicada pero sin enlace: TikTok no devuelve enlace a las publicaciones privadas (una app sin auditar solo publica en privado)
export const publishedNote = (PB, p) =>
  p.platform === "tiktok"
    ? "Publicada solo para ti (privada). Ábrela en TikTok: Perfil → pestaña del candado 🔒. TikTok no da enlace a los vídeos privados."
    : "Publicada (esta red no devolvió un enlace).";

export const link = (PB, u) => {
  try {
    const x = new URL(u);
    return x.protocol === "https:"
      ? el("a", { href: x.href, target: "_blank", rel: "noopener noreferrer" }, "Ver publicación")
      : u;
  } catch {
    return u;
  }
};

export const ab = (PB, p) => PB.ABBR[String(p).toLowerCase()] || String(p).slice(0, 2).toUpperCase();

export const key = (PB, d) => d.toISOString().slice(0, 10);

export const total = (PB, day) => {
  const t = { ok: 0, fail: PB.genFail.get(day) || 0, other: 0 };
  for (const c of (PB.data.get(day) || new Map()).values()) {
    t.ok += c.ok;
    t.fail += c.fail;
    t.other += c.other;
  }
  return t;
};

export const lvl = (PB, n) => (n <= 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);
