import { act, post } from "../../core/api.js";
import { dialog, el } from "../../core/dom.js";

/** Resolver a mano una publicación en duda: se indica si SE PUBLICÓ (con su ID remoto) o no, tras comprobarlo en la red. */
export async function resolveManual(id) {
  const r = await dialog("Resolver publicación en duda", (close) => {
    const sel = el(
      "select",
      { id: "rs-o", "aria-label": "Resultado" },
      el("option", { value: "published" }, "Sí, se publicó"),
      el("option", { value: "failed" }, "No, no se publicó")
    );
    const rid = el("input", { id: "rs-id", type: "text", maxlength: 200, autocomplete: "off" });
    const idRow = el(
      "div",
      { class: "vm-f" },
      el("label", { for: "rs-id", class: "vm-l" }, "ID remoto de la publicación"),
      rid
    );
    sel.addEventListener("change", () => {
      idRow.hidden = sel.value !== "published";
    });
    return el(
      "form",
      {
        onsubmit: (e) => {
          e.preventDefault();
          if (sel.value === "published" && !rid.value.trim()) {
            rid.setAttribute("aria-invalid", "true");
            rid.focus();
            return;
          }
          close({ outcome: sel.value, remoteId: rid.value.trim() });
        }
      },
      el(
        "p",
        { class: "dim" },
        "Comprueba en la red social si el vídeo está publicado. Nunca se reintenta a ciegas para no duplicar."
      ),
      el("div", { class: "vm-f" }, el("label", { for: "rs-o", class: "vm-l" }, "¿Se publicó?"), sel),
      idRow,
      el(
        "div",
        { class: "dlg-actions" },
        el("button", { type: "button", onclick: () => close(null) }, "Cancelar"),
        el("button", { type: "submit", class: "on" }, "Guardar")
      )
    );
  });
  if (!r) return;
  await act(
    () =>
      post(
        `/v1/publications/${id}/resolve`,
        r.outcome === "published" ? { outcome: "published", remoteId: r.remoteId } : { outcome: "failed" }
      ),
    "Resuelto"
  );
}
