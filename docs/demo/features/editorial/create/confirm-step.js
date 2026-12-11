import { el } from "../../../core/dom.js";

export const confirmStep = (NV) => {
  const a = NV.W.art;
  return el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "row" },
      el(
        "button",
        {
          class: "ghost",
          onclick: () => {
            NV.W.step = NV.W.items ? "pick" : "source";
            NV.paint();
          }
        },
        "← Noticias"
      ),
      el("h2", {}, "3 · Confirma")
    ),
    el("h3", { class: "nw-h" }, a.title),
    el(
      "div",
      { class: "row" },
      a.siteName ? el("span", { class: "tag" }, a.siteName) : null,
      el("span", { class: "dim" }, `${a.chars} caracteres · idioma ${a.language || "?"}`),
      el("a", { class: "btn", href: a.url, target: "_blank", rel: "noopener noreferrer" }, "Abrir fuente")
    ),
    el("p", { class: "nw-ex" }, a.excerpt + (a.chars > 700 ? "…" : "")),
    a.translate
      ? el("div", { class: "rv-fix" }, `Traducción: ${a.language || "?"} → ${a.target} (${a.targetName}) con Ollama.`)
      : el("p", { class: "dim" }, `Sin traducción (la fuente ya está en ${a.target}).`),
    a.limited
      ? el(
          "div",
          { class: "rv-warn" },
          `⚠ Fuente limitada: la web no se pudo leer (${a.reason}); solo hay el resumen del RSS.`
        )
      : null,
    el(
      "p",
      { class: "dim" },
      "Usa solo fuentes que permitan reutilizar su contenido; el vídeo cita la fuente en el pie."
    ),
    NV.ctxPicker(),
    el(
      "div",
      { class: "row" },
      el("button", { class: "rv-go", onclick: NV.create }, "Crear vídeo con esta noticia"),
      el(
        "button",
        {
          class: "ghost",
          onclick: () => {
            NV.W.step = NV.W.items ? "pick" : "source";
            NV.paint();
          }
        },
        "Elegir otra"
      )
    )
  );
};
