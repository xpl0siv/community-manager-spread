import { el } from "../../../core/dom.js";

export const paintBar = (ED) => {
  const dis = !ED.d.editable || ED.S.busy || ED.d.busy;
  ED.bar.replaceChildren(
    el("span", { class: ED.dirty() ? "vm-dirty" : "dim" }, ED.dirty() ? "● Cambios sin guardar" : "Sin cambios"),
    el(
      "div",
      { class: "row" },
      el(
        "button",
        {
          disabled: !ED.dirty() || dis,
          onclick: () => {
            ED.fresh();
            ED.S.results = null;
            ED.paint();
          }
        },
        "Descartar"
      ),
      el("button", { disabled: !ED.dirty() || dis, onclick: () => ED.save(false) }, "Guardar"),
      el(
        "button",
        {
          class: "on",
          disabled: dis || !ED.d.canRegenerate,
          title: ED.d.canRegenerate ? "Guarda los cambios y vuelve a generar la voz y el vídeo" : ED.d.regenerateReason,
          onclick: () => ED.save(true)
        },
        "Guardar y regenerar"
      )
    )
  );
};
