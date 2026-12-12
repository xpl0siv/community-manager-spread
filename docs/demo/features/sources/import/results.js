import { post } from "../../../core/api.js";
import { el, toast } from "../../../core/dom.js";

export const stepResults = (IM, close, done, fresh) => {
  const rows = fresh.map((f) => ({ f, r: IM.S.results.get(f.url) })).filter((x) => x.r);
  const by = (g) => rows.filter((x) => x.r.grade === g).length;
  const pick = new Map(rows.map((x) => [x.f.url, x.r.grade === "A" || x.r.grade === "B"]));
  const sub = el("input", { type: "checkbox", id: "imp-sub" });
  const go = el(
    "button",
    {
      class: "on",
      onclick: async () => {
        const urls = [...pick].filter(([, v]) => v).map(([u]) => u);
        if (!urls.length) return toast("No hay ningún feed marcado", true);
        go.disabled = true;
        try {
          const r = await post("/v1/admin/feeds/import/commit", {
            urls,
            includeC: rows.some((x) => pick.get(x.f.url) && x.r.grade === "C"),
            subscribe: sub.checked
          });
          toast(
            `Importados ${r.imported}${r.subscribed ? ` · suscritos ${r.subscribed}` : ""}${r.redirected ? ` · ${r.redirected} redirigen a otro sitio (sin suscribir)` : ""}${r.skipped ? ` · descartados ${r.skipped}` : ""}`
          );
          close(true);
          done?.();
        } catch (e) {
          toast(e.message, true);
          go.disabled = false;
        }
      }
    },
    "Importar los marcados"
  );
  const count = () => {
    const n = [...pick.values()].filter(Boolean).length;
    go.textContent = `Importar ${n} marcado${n === 1 ? "" : "s"}`;
  };
  count();
  IM.box.replaceChildren(
    el(
      "p",
      {},
      `Comprobados ${rows.length} de ${fresh.length}: `,
      ["A", "B", "C", "X"].map((g) => el("span", { class: `gb g-${g}`, title: IM.GRADE_ES[g] }, `${g} ${by(g)}`)),
      IM.S.cancel ? " (parado)" : ""
    ),
    el(
      "div",
      { class: "tbl-scroll", tabindex: "0", role: "region", "aria-label": "Resultados de la comprobación" },
      el(
        "table",
        {},
        el(
          "thead",
          {},
          el(
            "tr",
            {},
            ["", "Nota", "Feed", "Entradas", "Texto completo", "Última", "Detalle"].map((h) =>
              el("th", { scope: "col" }, h)
            )
          )
        ),
        el(
          "tbody",
          {},
          rows.map(({ f, r }) => {
            const cb = el("input", {
              type: "checkbox",
              disabled: r.grade === "X" ? "" : null,
              "aria-label": `Importar ${f.title || f.url}`
            });
            cb.checked = pick.get(f.url);
            cb.addEventListener("change", () => {
              pick.set(f.url, cb.checked);
              count();
            });
            return el(
              "tr",
              {},
              el("td", {}, cb),
              el("td", {}, el("span", { class: `gb g-${r.grade}`, title: IM.GRADE_ES[r.grade] }, r.grade)),
              el(
                "td",
                { class: "imp-url" },
                f.title ? el("strong", {}, f.title) : null,
                el("div", { class: "dim" }, f.url)
              ),
              el("td", { class: "num" }, String(r.items)),
              el("td", { class: "num" }, String(r.fullText)),
              el("td", {}, r.newestDays == null ? "—" : r.newestDays === 0 ? "hoy" : `${r.newestDays} d`),
              el(
                "td",
                { class: "dim" },
                [
                  r.error ||
                    (r.text
                      ? {
                          full: "texto en el feed",
                          page: "se lee la web",
                          summary: "solo resumen",
                          none: "sin texto"
                        }[r.text]
                      : ""),
                  r.redirect ? `⚠ redirige a ${r.redirect}: no se suscribe solo` : ""
                ]
                  .filter(Boolean)
                  .join(" · ")
              )
            );
          })
        )
      )
    ),
    el(
      "p",
      { class: "dim" },
      "Por defecto se marcan las notas A y B (utilizables sin problemas). Puedes marcar también las C (flojas); las X no responden o no son un feed y no se pueden importar."
    ),
    el(
      "div",
      { class: "row" },
      el("label", { class: "row" }, sub, el("span", {}, "Suscribir los importados al flujo de n8n"))
    ),
    el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(false) }, "Cerrar sin importar"), go)
  );
};
