/** Piezas de revisión comunes: contraste de cifras y botones de decisión. */
import { act, post } from "../../core/api.js";
import { el } from "../../core/dom.js";

/** Contraste de cifras: lo que dice la noticia frente al dato real (✓ confirmado, ✗ corregido). */
export const contrastList = (checks) =>
  el(
    "div",
    { class: "vm-checks" },
    el("h4", {}, "Contraste de datos"),
    checks.map((c) =>
      el(
        "div",
        { class: c.verdict === "ok" ? "dim" : "rv-warn" },
        `${c.verdict === "ok" ? "✓ Confirmado" : "✗ Corregido"} · ${c.ticker}: la noticia${c.source ? ` (${c.source})` : ""} dice ${c.said} → datos reales: ${c.real}`
      )
    )
  );

export function decideRow(id, kind) {
  const send = (decision) =>
    act(
      () => post(`/v1/articles/${id}/${kind}`, { decision, decidedBy: "admin-panel" }),
      decision === "approve" ? "Aprobado" : "Rechazado"
    );
  return el(
    "div",
    { class: "row" },
    el("button", { class: "ok", onclick: () => send("approve") }, "Aprobar"),
    el("button", { class: "no", onclick: () => send("reject") }, "Rechazar")
  );
}
