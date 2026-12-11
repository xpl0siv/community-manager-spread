/** Registro de auditoría. */
import { api } from "../core/api.js";
import { el, table } from "../core/dom.js";
import { ago, when } from "../core/format.js";

export async function auditoria() {
  const { items } = await api("/v1/admin/audit?limit=200");
  const S = { q: "" },
    holder = el("div", { class: "card", "aria-live": "polite" }),
    qin = el("input", {
      type: "search",
      "aria-label": "Filtrar la auditoría por actor, acción u objetivo",
      placeholder: "Filtrar por actor, acción u objetivo…"
    });
  const paint = () => {
    const q = S.q.toLowerCase(),
      l = items.filter((a) => !q || `${a.actor} ${a.action} ${a.target || ""}`.toLowerCase().includes(q));
    holder.replaceChildren(
      l.length
        ? table(
            ["Fecha", "Actor", "Acción", "Objetivo"],
            l.map((a) => [el("span", { title: when(a.at) }, ago(a.at)), a.actor, a.action, a.target || ""]),
            "Registro de auditoría"
          )
        : el("p", { class: "dim" }, "Sin resultados.")
    );
  };
  qin.addEventListener("input", () => {
    S.q = qin.value.trim();
    paint();
  });
  paint();
  return el("div", {}, el("div", { class: "card" }, qin), holder);
}
