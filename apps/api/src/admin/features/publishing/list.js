import { act, post } from "../../core/api.js";
import { el, table, toast } from "../../core/dom.js";
import { ago, tag, when } from "../../core/format.js";
import { render } from "../../core/router.js";
import { ui } from "../../core/state.js";
import { resolveManual } from "./resolve.js";

// Noticias que fallaron ANTES de publicar (guion o vídeo sin generar): también son «Fallidas»
export const genRows = (PB) =>
  PB.S.platform || (PB.S.st && PB.S.st !== "FAILED")
    ? []
    : PB.fails.items.map((f) => [
        el(
          "span",
          {},
          tag("FAILED"),
          f.acked
            ? el("span", { class: "tag", title: "Ya lo has revisado: no cuenta en Panorama 360°" }, "Visto")
            : null
        ),
        f.title || "—",
        "— (generación del vídeo)",
        "—",
        f.errorKind ? `${f.error} · Ollama no respondió` : f.error || "Sin detalle",
        f.at ? el("span", { title: when(f.at) }, ago(f.at)) : "",
        el(
          "span",
          { class: "row" },
          el(
            "button",
            {
              class: "ghost",
              onclick: () => PB.ackPub("articles", [f.id], f.acked),
              "aria-label": `${f.acked ? "Quitar «visto» de" : "Marcar como visto"}: ${f.title}`
            },
            f.acked ? "Quitar «visto»" : "Marcar como visto"
          ),
          f.errorKind
            ? el(
                "button",
                {
                  "aria-label": `Reintentar el guion de ${f.title}`,
                  onclick: async () => {
                    try {
                      await post(`/v1/admin/articles/${f.id}/retry`, {});
                      toast("Reencolado: el guion se vuelve a generar");
                      render();
                    } catch (e) {
                      toast(
                        e.message === "ollama_unavailable"
                          ? "Ollama sigue sin responder: arráncalo (ollama serve) y vuelve a intentarlo."
                          : e.message,
                        true
                      );
                    }
                  }
                },
                "Reintentar"
              )
            : null
        )
      ]);

export const list = (PB) => {
  const rows = PB.items.filter(
    (p) => (!PB.S.st || p.status === PB.S.st) && (!PB.S.platform || p.platform === PB.S.platform)
  );
  const extra = PB.genRows();
  return el(
    "div",
    { class: "card" },
    rows.length || extra.length
      ? table(
          ["Estado", "Noticia", "Red", "Intentos", "Resultado", "Actualizada", "Acciones"],
          [
            ...rows.map((p) => [
              el(
                "span",
                {},
                tag(p.status),
                p.status === "FAILED" && p.acked
                  ? el("span", { class: "tag", title: "Ya lo has revisado: no cuenta en Panorama 360°" }, "Visto")
                  : null
              ),
              p.article_title || "—",
              `${p.platform} · ${p.label}`,
              p.attempts,
              p.remote_url
                ? PB.link(p.remote_url)
                : p.last_error || (p.status === "PUBLISHED" ? PB.publishedNote(p) : ""),
              p.updated_at ? el("span", { title: when(p.updated_at) }, ago(p.updated_at)) : "",
              p.status === "FAILED"
                ? el(
                    "span",
                    { class: "row" },
                    el(
                      "button",
                      {
                        onclick: () => act(() => post(`/v1/publications/${p.id}/retry`), "Reencolado"),
                        "aria-label": `Reintentar publicación en ${p.platform}`
                      },
                      "Reintentar"
                    ),
                    el(
                      "button",
                      {
                        class: "ghost",
                        onclick: () => PB.ackPub("publications", [p.id], p.acked),
                        "aria-label": `${p.acked ? "Quitar «visto» de" : "Marcar como visto"}: publicación en ${p.platform}`
                      },
                      p.acked ? "Quitar «visto»" : "Marcar como visto"
                    )
                  )
                : p.status === "UNKNOWN"
                  ? el(
                      "span",
                      { class: "row" },
                      el(
                        "button",
                        {
                          onclick: () => act(() => post(`/v1/publications/${p.id}/reconcile`), "Reconciliación pedida"),
                          "aria-label": `Reconciliar publicación en ${p.platform}`
                        },
                        "Reconciliar"
                      ),
                      el(
                        "button",
                        {
                          onclick: () => resolveManual(p.id),
                          "aria-label": `Resolver a mano la publicación en ${p.platform}`
                        },
                        "Resolver a mano"
                      )
                    )
                  : ""
            ]),
            ...extra
          ],
          "Publicaciones por red"
        )
      : el(
          "div",
          { class: "row" },
          el("span", { class: "dim" }, "Ninguna publicación coincide con este filtro."),
          el(
            "button",
            {
              onclick: () => {
                ui.tab = "videos";
                render();
              }
            },
            "Ver vídeos listos"
          )
        )
  );
};
