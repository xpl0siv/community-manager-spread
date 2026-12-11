import { el, toast } from "../../../core/dom.js";

// texto completo de la noticia, a mano para añadir datos al guion mientras se edita
export const newsCard = (PT, ED) => {
  const paras = (ED.d.sourceText || "")
    .split(/\r?\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!paras.length) return null;
  const list = el("div", { class: "vm-news-list", role: "list" });
  const q2 = el("input", {
    type: "search",
    placeholder: "Buscar en la noticia…",
    "aria-label": "Buscar en el texto de la noticia"
  });
  const draw = () => {
    const t = q2.value.trim().toLowerCase();
    list.replaceChildren(
      ...paras.flatMap((p, i) =>
        !t || p.toLowerCase().includes(t)
          ? [
              el(
                "div",
                { class: "vm-np", role: "listitem" },
                el("p", {}, p),
                ED.d.editable
                  ? el(
                      "button",
                      {
                        class: "ghost",
                        "aria-label": `Añadir el párrafo ${i + 1} al final del texto del vídeo`,
                        title: "Añadir al final del texto del vídeo",
                        onclick: () => {
                          const next = `${ED.D.script.trim()} ${p}`.trim();
                          if (next.length > 2500)
                            return toast("El texto del vídeo no puede pasar de 2500 caracteres", true);
                          ED.D.script = next;
                          PT.ta.value = next;
                          PT.counter.textContent = `${ED.words()} palabras · ≈ ${Math.round(ED.words() / 2.8)} s de voz`;
                          ED.paintBar();
                          toast("Párrafo añadido al final del texto");
                        }
                      },
                      "＋ al texto"
                    )
                  : null
              )
            ]
          : []
      )
    );
  };
  q2.addEventListener("input", draw);
  draw();
  return el(
    "details",
    { class: "card vm-news" },
    el("summary", {}, `Noticia original · ${(ED.d.sourceText || "").length} caracteres`),
    ED.d.sourceUrl
      ? el(
          "p",
          {},
          el("a", { href: ED.d.sourceUrl, target: "_blank", rel: "noopener noreferrer" }, "Abrir la fuente ↗")
        )
      : null,
    q2,
    el("section", { "aria-label": "Texto completo de la noticia", class: "vm-news-body" }, list)
  );
};
