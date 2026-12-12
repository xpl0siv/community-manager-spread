import { el } from "../../core/dom.js";

export const paintSel = (FM) => {
  const n = FM.S.selected.size;
  FM.sel.hidden = !n;
  if (!n) return;
  const ids = [...FM.S.selected];
  FM.sel.replaceChildren(
    el("strong", {}, `${n} seleccionado(s)`),
    el(
      "button",
      { class: "ok", onclick: () => FM.subscribe(ids, "add").then(() => FM.S.selected.clear()) },
      "★ Suscribir"
    ),
    el(
      "button",
      { class: "no", onclick: () => FM.subscribe(ids, "remove").then(() => FM.S.selected.clear()) },
      "Quitar"
    ),
    el(
      "button",
      {
        disabled: n > 25 ? "" : null,
        title: n > 25 ? "Máximo 25 por validación" : "Comprueba que respondan y que su texto se pueda tratar",
        onclick: () => FM.validate(ids)
      },
      "Validar" + (n > 25 ? " (máx. 25)" : "")
    ),
    el(
      "button",
      {
        class: "ghost",
        onclick: () => {
          FM.S.selected.clear();
          FM.paint();
        }
      },
      "Limpiar selección"
    )
  );
};
