import { el } from "../../../core/dom.js";

/** Fotos del último render junto al vídeo (ahorra espacio): un clic las añade a «Fondos» o, con «Cambiar» activo, sustituyen a una. */
export const lastPhotos = (PT, ED) =>
  ED.d.backgrounds.length
    ? el(
        "div",
        { class: "vm-last" },
        el(
          "span",
          { class: "vm-l" },
          "Fotos del último render",
          el("span", { class: "dim" }, " · clic para usarla en Fondos")
        ),
        el(
          "div",
          { class: "vm-lastrow" },
          ED.d.backgrounds.map((b) =>
            el(
              "button",
              {
                class: `vm-lb ${ED.D.pinned.some((p) => p.visual === b.n || (b.src && p.src === b.src)) ? "on" : ""}`,
                disabled: !ED.d.editable || !ED.d.imagesEnabled ? "" : null,
                title: [b.provider, b.creator].filter(Boolean).join(" · ") || "Foto usada",
                "aria-label": `Usar la foto ${b.n + 1} del último render (${[b.provider, b.creator].filter(Boolean).join(", ") || "sin autor"}) como fondo`,
                onclick: () => {
                  ED.addBg({
                    src: b.src,
                    visual: b.n,
                    thumb: b.url,
                    provider: b.provider,
                    creator: b.creator,
                    license: b.license
                  });
                }
              },
              el("img", { src: b.url, alt: `Foto ${b.n + 1} del último render`, loading: "lazy" })
            )
          )
        )
      )
    : ED.d.imagesMode === "none"
      ? el("p", { class: "dim" }, "Sin fotos (solo fondo animado).")
      : null;

export const modeBtn = (PT, ED, m, label) =>
  el(
    "button",
    {
      class: `chip ${ED.D.mode === m ? "on" : ""}`,
      disabled: !ED.d.editable || (m === "pinned" && !ED.D.pinned.length),
      title: m === "pinned" && !ED.D.pinned.length ? "Elige al menos un fondo en la búsqueda" : "",
      onclick: () => {
        ED.D.mode = m;
        ED.paint();
      }
    },
    label
  );
