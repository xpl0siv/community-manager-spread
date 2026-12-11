import { el, toast } from "../../../core/dom.js";

/** Imagen propia «quemada» sobre el vídeo (logotipo, marca de agua…): posición, tamaño y transparencia. */
export const overlayCard = (ED, VS, id) => {
  const o = ED.D.overlay,
    sel = (label, key, opts) => {
      const sl = el(
        "select",
        { "aria-label": label, disabled: ED.d.editable ? null : "" },
        opts.map(([v, t]) => el("option", { value: String(v) }, t))
      );
      sl.value = String(o[key] ?? (key === "opacity" ? (o.position === "center" ? 0.4 : 1) : ""));
      sl.addEventListener("change", () => {
        o[key] = key === "opacity" ? Number(sl.value) : sl.value;
        if (key === "position" && o.opacity === undefined) o.opacity = undefined;
        ED.paint();
      });
      return ED.field(label, sl);
    };
  const f = el("input", {
    type: "file",
    accept: "image/jpeg,image/png,image/webp",
    class: "sr",
    id: "up-ov",
    "aria-label": "Subir imagen para superponer"
  });
  f.addEventListener("change", async () => {
    try {
      const r = await VS.uploadImage(id, f.files[0]);
      if (!r) return;
      ED.D.overlay = { file: r.file, position: "tr", size: "m", opacity: undefined, preview: r.preview };
      toast("Imagen lista: ajusta posición y tamaño; se guarda con «Guardar»");
      ED.paint();
    } catch (e) {
      toast(e.message, true);
    }
  });
  const pickBtn = ED.d.editable
    ? el(
        "label",
        {
          class: "btn",
          for: "up-ov",
          tabindex: "0",
          onkeydown: (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              f.click();
            }
          }
        },
        o ? "Cambiar imagen" : "⬆ Subir logotipo o imagen"
      )
    : null;
  return el(
    "div",
    { class: "card" },
    el("h2", {}, "Imagen propia superpuesta"),
    el(
      "p",
      { class: "dim" },
      "Un logotipo o marca que se queman sobre el vídeo (PNG con transparencia recomendado). En las esquinas desplaza la etiqueta de categoría o de lugar; en el centro queda semitransparente. Solo con el motor de render nativo."
    ),
    f,
    o
      ? el(
          "div",
          { class: "vm-ov" },
          el("img", { src: o.preview, alt: "Imagen superpuesta", class: "vm-ovp" }),
          el(
            "div",
            {},
            sel("Posición", "position", [
              ["tl", "Arriba a la izquierda"],
              ["tr", "Arriba a la derecha"],
              ["center", "Centro (semitransparente)"]
            ]),
            sel("Tamaño", "size", [
              ["s", "Pequeño"],
              ["m", "Mediano"],
              ["l", "Grande"]
            ]),
            sel("Transparencia", "opacity", [
              [1, "Sin transparencia"],
              [0.7, "Ligera (70 %)"],
              [0.4, "Media (40 %)"]
            ]),
            el(
              "div",
              { class: "row" },
              pickBtn,
              ED.d.editable
                ? el(
                    "button",
                    {
                      class: "no",
                      onclick: () => {
                        ED.D.overlay = null;
                        ED.paint();
                      }
                    },
                    "Quitar"
                  )
                : null
            )
          )
        )
      : el("div", { class: "row" }, pickBtn)
  );
};
