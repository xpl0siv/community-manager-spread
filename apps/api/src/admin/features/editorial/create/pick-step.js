import { el } from "../../../core/dom.js";
import { netNotice } from "../../../core/net.js";
import { planLine } from "../widgets.js";

export const pickStep = (NV) =>
  el(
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
            NV.W.step = "source";
            NV.paint();
          }
        },
        "← Fuente"
      ),
      el("h2", {}, "2 · Elige la noticia")
    ),
    netNotice(NV.W.netTopic, NV.W.rerunTopic, "Repetir búsqueda"),
    planLine(NV.W.plan),
    el(
      "div",
      { class: "nw-list" },
      NV.W.items.map((h) =>
        el(
          "button",
          { class: "nw-item", onclick: () => NV.openArticle(h.token) },
          el("span", { class: `tag ${h.text === "completo" ? "PUBLISHED" : ""}` }, h.text),
          el("span", { class: "nw-t" }, h.title),
          el(
            "span",
            { class: "dim" },
            [h.source, h.published ? new Date(h.published).toLocaleDateString() : ""].filter(Boolean).join(" · ")
          )
        )
      )
    )
  );
