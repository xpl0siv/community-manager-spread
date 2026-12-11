import { el, previewImg, toast } from "../../../core/dom.js";

/** Imágenes del vídeo: fondos, búsqueda, fotos propias y superpuesta (o el aviso de vídeo sin imágenes). */
export const imagesSection = (PS, ED, VS, id) =>
  ED.d.imagesEnabled
    ? [
        el(
          "div",
          { class: "row vm-chips" },
          PS.modeBtn("auto", "Automático"),
          PS.modeBtn("pinned", `Elegidos a mano (${ED.D.pinned.length})`),
          PS.modeBtn("none", "Sin fotos")
        ),
        ED.D.mode === "auto" ? ED.field("Búsqueda automática", PS.q, "separa con comas, hasta 3") : null,
        ED.D.mode !== "none"
          ? el(
              "div",
              { class: "vm-par" },
              (() => {
                const c = el("input", { type: "checkbox", disabled: !ED.d.editable });
                c.checked = ED.D.parallax;
                c.addEventListener("change", () => {
                  ED.D.parallax = c.checked;
                  ED.paint();
                });
                return el(
                  "label",
                  { class: "tt-chk" },
                  c,
                  el("span", {}, "Parallax"),
                  el("span", { class: "dim" }, " · profundidad y luz en movimiento sobre las fotos")
                );
              })(),
              ED.D.parallax
                ? el(
                    "p",
                    { class: ED.d.parallaxReady ? "dim" : "rv-warn", role: "status" },
                    ED.d.parallaxReady
                      ? "Solo con el motor nativo (cms-render). Cada foto tarda ≈ 1 s más en prepararse y el render algo más. Se aplica al regenerar el vídeo."
                      : "Falta el modelo de profundidad: ejecuta «npm run parallax:setup» en el equipo (con Docker: PARALLAX=true en docker.env y reconstruye la imagen con --build). Mientras tanto las fotos irán planas."
                  )
                : null
            )
          : null,
        ED.S.replace >= 0
          ? el(
              "p",
              { class: "rv-warn", role: "status" },
              `Elige la foto que sustituirá al fondo ${ED.S.replace + 1}: en la búsqueda de abajo o entre las del último render (junto al vídeo).`
            )
          : null,
        ED.D.pinned.length
          ? el(
              "div",
              { class: "vm-bgs", role: "list", "aria-label": "Fondos elegidos, en orden de aparición" },
              ED.D.pinned.map((p, i) =>
                VS.sortable(
                  el(
                    "figure",
                    { class: "vm-bgf", role: "listitem", title: "Arrastra para cambiar el orden" },
                    previewImg(p.thumb, { alt: `Fondo ${i + 1}${p.own ? " (imagen propia)" : ""}` }),
                    el(
                      "figcaption",
                      { class: "vm-cap" },
                      el(
                        "span",
                        {
                          class: "dim vm-src",
                          title: [p.provider, p.creator].filter(Boolean).join(" · ")
                        },
                        p.own ? "Imagen propia" : [p.provider, p.creator].filter(Boolean).join(" · ")
                      ),
                      el(
                        "div",
                        { class: "vm-ctl" },
                        ...(ED.d.editable ? VS.moveBtns(ED.D.pinned, i, ED.paint, `fondo ${i + 1}`) : []),
                        ED.d.editable
                          ? el(
                              "button",
                              {
                                class: ED.S.replace === i ? "on" : "ghost",
                                "aria-pressed": String(ED.S.replace === i),
                                "aria-label": `Cambiar el fondo ${i + 1} por otra foto`,
                                title:
                                  "Cambiar solo este fondo: después elige la nueva foto en la búsqueda o en las del último render",
                                onclick: () => {
                                  ED.S.replace = ED.S.replace === i ? -1 : i;
                                  ED.paint();
                                }
                              },
                              "↻"
                            )
                          : null,
                        el(
                          "button",
                          {
                            class: "ghost",
                            "aria-label": `Quitar el fondo ${i + 1}`,
                            onclick: () => {
                              ED.D.pinned.splice(i, 1);
                              if (ED.S.replace === i) ED.S.replace = -1;
                              if (!ED.D.pinned.length && ED.D.mode === "pinned") ED.D.mode = "auto";
                              ED.paint();
                            }
                          },
                          "✕"
                        )
                      )
                    )
                  ),
                  ED.D.pinned,
                  i,
                  ED.paint,
                  `Fondo ${i + 1}`
                )
              )
            )
          : null,
        ED.d.editable
          ? el(
              "div",
              { class: "row" },
              ED.D.mode === "auto" && ED.d.backgrounds.length
                ? el(
                    "button",
                    {
                      onclick: () => {
                        ED.D.mode = "pinned";
                        ED.D.pinned = ED.d.backgrounds.map((b, n) => ({
                          visual: n,
                          thumb: b.url,
                          provider: b.provider,
                          creator: b.creator,
                          license: b.license
                        }));
                        ED.paint();
                        toast("Fondos fijados: ya puedes reordenarlos o quitarlos");
                      }
                    },
                    "📌 Fijar los fondos actuales para reordenarlos"
                  )
                : null,
              (() => {
                const f = el("input", {
                  type: "file",
                  accept: "image/jpeg,image/png,image/webp",
                  class: "sr",
                  id: "up-bg",
                  "aria-label": "Subir mi imagen como fondo"
                });
                f.addEventListener("change", async () => {
                  try {
                    const r = await VS.uploadImage(id, f.files[0]);
                    if (!r) return;
                    if (ED.D.pinned.length >= 3) throw new Error("Máximo 3 fondos: quita alguno.");
                    ED.D.pinned.push({
                      file: r.file,
                      own: true,
                      thumb: r.preview,
                      provider: "own",
                      creator: "Imagen propia",
                      license: "propia"
                    });
                    ED.D.mode = "pinned";
                    toast("Imagen añadida como fondo (se guarda con «Guardar»)");
                    ED.paint();
                  } catch (e) {
                    toast(e.message, true);
                  }
                });
                return el(
                  "span",
                  {},
                  f,
                  el(
                    "label",
                    {
                      class: "btn",
                      for: "up-bg",
                      tabindex: "0",
                      onkeydown: (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          f.click();
                        }
                      }
                    },
                    "⬆ Subir mi imagen como fondo"
                  )
                );
              })()
            )
          : null,
        ED.d.editable ? ED.searchBox() : null,
        el(
          "p",
          { class: "dim" },
          "Las imágenes vienen de los servicios activos (Openverse, y Pixabay si está activo). Se descargan al regenerar y el vídeo cita su autor y licencia."
        )
      ]
    : el("p", { class: "dim" }, "Las fotos están desactivadas (IMAGES_ENABLED=false).");
