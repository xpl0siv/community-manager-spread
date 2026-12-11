/** Noticias recibidas y su estado. */
import { api, post } from "../core/api.js";
import { el, table, toast } from "../core/dom.js";
import { ago, tag, when } from "../core/format.js";
import { deepLink, render } from "../core/router.js";
import { ui } from "../core/state.js";

export async function noticias() {
  const { items } = await api("/v1/admin/articles?limit=200");
  const S = { q: "", st: deepLink.noticiasSt || "" },
    root = el("div", {}),
    holder = el("div", { class: "card", "aria-live": "polite" });
  deepLink.noticiasSt = null;
  const ack = async (ids, undo) => {
    try {
      const r = await post("/v1/admin/acknowledge", {
        kind: "articles",
        ...(ids ? { ids } : { all: true }),
        undo: !!undo
      });
      toast(undo ? `Vuelven a contar como pendientes: ${r.changed}` : `Marcadas como vistas: ${r.changed}`);
      deepLink.noticiasSt = S.st;
      render();
    } catch (e) {
      toast(e.message, true);
    }
  };
  const groups = [
    ["", "Todas"],
    ["AWAITING_REVIEW", "Guion por revisar"],
    ["AWAITING_VIDEO_REVIEW", "Vídeo por aprobar"],
    ["APPROVED", "En cola"],
    ["RENDERED", "Listas"],
    ["FAILED", "Fallidas"],
    ["REJECTED", "Rechazadas"]
  ];
  const open = (a) => {
    if (a.status === "AWAITING_REVIEW" || a.status === "AWAITING_VIDEO_REVIEW") {
      ui.tab = "revision";
      render({ focus: true });
    } else if (a.has_video) {
      deepLink.video = a.id;
      ui.tab = "videos";
      render({ focus: true });
    }
  };
  const paint = () => {
    paintBulk();
    const q = S.q.toLowerCase(),
      list = items.filter((a) => (!S.st || a.status === S.st) && (!q || a.title.toLowerCase().includes(q)));
    root.querySelector(".chips").replaceChildren(
      ...groups.map(([v, l]) => {
        const n = v ? items.filter((a) => a.status === v).length : items.length;
        return el(
          "button",
          {
            class: `chip ${S.st === v ? "on" : ""}`,
            "aria-pressed": String(S.st === v),
            onclick: () => {
              S.st = v;
              paint();
            }
          },
          l,
          el("span", { class: "chip-n" }, n)
        );
      })
    );
    holder.replaceChildren(
      list.length
        ? table(
            ["Estado", "Título", "Recibida", "Detalle", "Acción"],
            list.map((a) => [
              el(
                "span",
                {},
                tag(a.status),
                a.status === "FAILED" && a.acked
                  ? el("span", { class: "tag", title: "Ya lo has revisado: no cuenta en Panorama 360°" }, "Visto")
                  : null
              ),
              a.title,
              el("span", { title: when(a.received_at) }, ago(a.received_at)),
              a.error || "",
              a.status === "FAILED"
                ? el(
                    "button",
                    {
                      onclick: () => ack([a.id], a.acked),
                      "aria-label": `${a.acked ? "Quitar «visto» de" : "Marcar como visto"}: ${a.title}`
                    },
                    a.acked ? "Quitar «visto»" : "Marcar como visto"
                  )
                : a.status === "AWAITING_REVIEW" || a.status === "AWAITING_VIDEO_REVIEW" || a.has_video
                  ? el(
                      "button",
                      {
                        onclick: () => open(a),
                        "aria-label": `${a.status === "AWAITING_REVIEW" || a.status === "AWAITING_VIDEO_REVIEW" ? "Revisar" : "Abrir"}: ${a.title}`
                      },
                      a.status === "AWAITING_REVIEW" || a.status === "AWAITING_VIDEO_REVIEW" ? "Revisar" : "Abrir vídeo"
                    )
                  : ""
            ]),
            "Noticias del pipeline"
          )
        : el("p", { class: "dim" }, "Ninguna noticia coincide con el filtro.")
    );
  };
  const qin = el("input", {
    type: "search",
    "aria-label": "Buscar noticias por título",
    placeholder: "Buscar por título…"
  });
  qin.addEventListener("input", () => {
    S.q = qin.value.trim();
    paint();
  });
  const bulk = el("span", {});
  const paintBulk = () => {
    const pending = items.filter((a) => a.status === "FAILED" && !a.acked).length;
    bulk.replaceChildren(
      S.st === "FAILED" && pending
        ? el("button", { class: "on", onclick: () => ack(null, false) }, `Marcar las ${pending} fallidas como vistas`)
        : ""
    );
  };
  root.append(
    el(
      "div",
      { class: "card fm-bar-static" },
      el("div", { class: "row" }, qin, bulk),
      el("div", { class: "chips fm-chips", role: "group", "aria-label": "Filtrar por estado" })
    ),
    holder
  );
  paint();
  return root;
}
