import { el } from "../../../core/dom.js";

/** Tarjetas de las escenas del vídeo (orden, icono y texto de cada una). */
export const sceneCards = (ED, VS) =>
  ED.d.scenes.map((s, i) =>
    el(
      "div",
      { class: "vm-scene" },
      el(
        "div",
        { class: "row" },
        el("strong", {}, `Escena ${i + 1}`),
        el("span", { class: "tag" }, s.layout),
        s.keyword ? el("span", { class: "dim" }, `«${s.keyword}»`) : null
      ),
      s.editable
        ? el(
            "div",
            { class: "row vm-chips" },
            ED.D.scenes[i].map((k, ki) =>
              VS.sortable(
                el(
                  "span",
                  { class: "vm-ic", title: "Arrastra para cambiar el orden" },
                  ...(ED.d.editable && ED.D.scenes[i].length > 1
                    ? VS.moveBtns(ED.D.scenes[i], ki, ED.paint, k.replace("emoji:", "")).slice(0, 1)
                    : []),
                  ED.iconSvgs.has(k) ? VS.svgIcon(ED.iconSvgs.get(k)) : null,
                  el("span", {}, k.replace("emoji:", "")),
                  ...(ED.d.editable && ED.D.scenes[i].length > 1
                    ? VS.moveBtns(ED.D.scenes[i], ki, ED.paint, k.replace("emoji:", "")).slice(1)
                    : []),
                  el(
                    "button",
                    {
                      class: "ghost",
                      "aria-label": `Quitar ${k}`,
                      disabled: ED.D.scenes[i].length <= 1 || !ED.d.editable,
                      onclick: () => {
                        ED.D.scenes[i] = ED.D.scenes[i].filter((x) => x !== k);
                        ED.paint();
                      }
                    },
                    "✕"
                  )
                ),
                ED.D.scenes[i],
                ki,
                ED.paint,
                k.replace("emoji:", "")
              )
            ),
            el(
              "button",
              {
                class: "ghost",
                disabled: ED.D.scenes[i].length >= 5 || !ED.d.editable,
                onclick: () => {
                  ED.S.openPicker = ED.S.openPicker === i ? -1 : i;
                  ED.paint();
                }
              },
              ED.S.openPicker === i ? "Cerrar" : "＋ Icono"
            )
          )
        : el("span", { class: "dim" }, "Esta escena muestra una cifra, cita o comparación: no lleva iconos."),
      ED.S.openPicker === i ? ED.iconPicker(i) : null
    )
  );
