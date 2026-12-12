import { el } from "../../../core/dom.js";

export const stepPreview = (IM) => {
  const m = IM.S.meta,
    fresh = IM.S.items.filter((i) => i.status === "new");
  const check = el("input", { type: "checkbox", id: "imp-deep" });
  IM.box.replaceChildren(
    ...[
      el(
        "p",
        {},
        `Formato detectado: ${m.kind === "opml" ? "OPML" : "lista de URLs"}. `,
        el("strong", {}, `${m.counts.new} nuevos`),
        ` · ${m.counts.exists} ya están · ${m.counts.duplicate} repetidos · ${m.counts.unsafe} no permitidos.`
      ),
      m.truncated
        ? el(
            "p",
            { class: "rv-warn" },
            `La lista tenía más de ${m.limit} feeds: solo se analizan los primeros ${m.limit}.`
          )
        : null,
      el(
        "div",
        { class: "tbl-scroll", tabindex: "0", role: "region", "aria-label": "Vista previa de la lista" },
        el(
          "table",
          {},
          el(
            "thead",
            {},
            el(
              "tr",
              {},
              ["Estado", "Feed", "Carpeta"].map((h) => el("th", { scope: "col" }, h))
            )
          ),
          el(
            "tbody",
            {},
            IM.S.items.map((i) =>
              el(
                "tr",
                { title: i.reason || "" },
                el(
                  "td",
                  {},
                  el(
                    "span",
                    { class: `tag ${i.status === "new" ? "PUBLISHED" : i.status === "unsafe" ? "FAILED" : ""}` },
                    IM.ST_ES[i.status]
                  )
                ),
                el(
                  "td",
                  { class: "imp-url" },
                  i.title ? el("strong", {}, i.title) : null,
                  el("div", { class: "dim" }, i.url)
                ),
                el("td", { class: "dim" }, i.folder || "—")
              )
            )
          )
        )
      ),
      m.counts.unsafe
        ? el(
            "p",
            { class: "dim" },
            "Las URL no permitidas (red interna, localhost, IP, puertos raros o con usuario y clave) no se piden nunca: es una protección del servidor."
          )
        : null,
      fresh.length
        ? el(
            "div",
            { class: "row" },
            el(
              "label",
              { class: "row" },
              check,
              el(
                "span",
                {},
                "Lectura profunda (también lee la noticia más reciente para comprobar que su texto es tratable; más lenta)"
              )
            )
          )
        : el("p", { class: "dim" }, "No hay feeds nuevos que comprobar."),
      el(
        "div",
        { class: "dlg-actions" },
        el("button", { onclick: () => IM.stepInput() }, "← Cambiar la lista"),
        el(
          "button",
          { class: "on", disabled: fresh.length ? null : "", onclick: () => IM.stepCheck(fresh, check.checked) },
          `Comprobar la calidad de ${fresh.length}`
        )
      )
    ].filter(Boolean)
  );
};
