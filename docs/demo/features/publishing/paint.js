import { post } from "../../core/api.js";
import { el, toast } from "../../core/dom.js";
import { deepLink, render } from "../../core/router.js";

export const paint = (PB) => {
  const counts = (v) =>
    (v ? PB.items.filter((p) => p.status === v).length : PB.items.length) +
    (!v || v === "FAILED" ? PB.fails.items.length : 0);
  PB.bar.replaceChildren(
    el(
      "div",
      { class: "row" },
      ...[
        ["list", "Lista"],
        ["cal", "Calendario"]
      ].map(([m, l]) =>
        el(
          "button",
          {
            class: `chip ${PB.S.mode === m ? "on" : ""}`,
            "aria-pressed": String(PB.S.mode === m),
            onclick: () => {
              PB.S.mode = m;
              PB.paint();
            }
          },
          l
        )
      ),
      PB.S.mode === "list"
        ? [
            el("span", { class: "dim" }, "·"),
            ...[
              ["", "Todas"],
              ["PENDING", "Pendientes"],
              ["PUBLISHED", "Publicadas"],
              ["FAILED", "Fallidas"],
              ["UNKNOWN", "En duda"]
            ].map(([v, l]) =>
              el(
                "button",
                {
                  class: `chip ${PB.S.st === v ? "on" : ""}`,
                  "aria-pressed": String(PB.S.st === v),
                  onclick: () => {
                    PB.S.st = v;
                    PB.paint();
                  }
                },
                l,
                el("span", { class: "chip-n" }, counts(v))
              )
            ),
            PB.S.st === "FAILED" &&
            PB.items.filter((p) => p.status === "FAILED" && !p.acked).length +
              PB.fails.items.filter((f) => !f.acked).length >
              0
              ? el(
                  "button",
                  {
                    class: "on",
                    onclick: async () => {
                      try {
                        const [a, b] = await Promise.all([
                          post("/v1/admin/acknowledge", { kind: "publications", all: true }),
                          post("/v1/admin/acknowledge", { kind: "articles", all: true })
                        ]);
                        toast(`Marcadas como vistas: ${a.changed + b.changed}`);
                        deepLink.pubSt = PB.S.st;
                        render();
                      } catch (e) {
                        toast(e.message, true);
                      }
                    }
                  },
                  "Marcar todas como vistas"
                )
              : null,
            PB.platforms.length > 1
              ? (() => {
                  const sl = el(
                    "select",
                    { "aria-label": "Filtrar por red" },
                    el("option", { value: "" }, "Todas las redes"),
                    PB.platforms.map((x) => el("option", { value: x }, x))
                  );
                  sl.value = PB.S.platform;
                  sl.addEventListener("change", () => {
                    PB.S.platform = sl.value;
                    PB.paint();
                  });
                  return sl;
                })()
              : null
          ]
        : null
    )
  );
  PB.body.replaceChildren(PB.S.mode === "list" ? PB.list() : PB.calendar());
};
