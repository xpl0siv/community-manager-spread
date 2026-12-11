/** Panorama 360°: embudo S·P·R·E·A·D, actividad y atención. */
import { api, post } from "../core/api.js";
import { bar, el, ring, sparkbars, table, toast } from "../core/dom.js";
import { mins, pct, tag, when } from "../core/format.js";
import { deepLink, go, render } from "../core/router.js";
import { ui } from "../core/state.js";

export const SPREAD = [
  ["S", "Source", "Recibidas"],
  ["P", "Plan", "Con guion"],
  ["R", "Review", "Aprobadas"],
  ["E", "Encode", "Con vídeo"],
  ["D", "Distribute", "Publicadas"]
];

export const FUNNEL_KEYS = ["received", "planned", "approved", "rendered", "published"];

export async function panorama() {
  const a = await api("/v1/admin/analytics?days=14");
  const f = a.funnel,
    att = a.attention;
  const kpi = (label, value, sub, cls) =>
    el(
      "div",
      { class: `kpi ${cls || ""}` },
      el("span", { class: "kpi-l" }, label),
      el("span", { class: "kpi-v" }, value),
      el("span", { class: "kpi-s dim" }, sub || "")
    );
  const totalPub = a.platforms.reduce((n, p) => n + p.published, 0),
    totalFail = a.platforms.reduce((n, p) => n + p.failed + p.unknown, 0);
  // [texto, cuántos, sección, filtro que se aplica al abrirla, qué se puede «marcar como visto»]
  const todo = [
    ["Guiones por revisar", att.scriptsWaiting, "revision"],
    ["Vídeos por aprobar", att.videosWaiting, "revision"],
    ["Publicaciones en duda (UNKNOWN)", att.unknown, "publicaciones", { pubSt: "UNKNOWN" }],
    ["Publicaciones atascadas > 1 h", att.stuck, "publicaciones"],
    ["Publicaciones fallidas", att.failedPublications, "publicaciones", { pubSt: "FAILED" }, "publications"],
    [
      "Noticias fallidas (no se pudo generar el guion o el vídeo)",
      att.failedArticles,
      "noticias",
      { noticiasSt: "FAILED" },
      "articles"
    ]
  ].filter((x) => x[1] > 0);
  return el(
    "div",
    { class: "pan" },
    el(
      "div",
      { class: "kpis" },
      kpi("Noticias", f.received, "recibidas"),
      kpi("Publicadas", f.published, `${pct(f.published, f.received)}% del total`, "good"),
      kpi(
        "Éxito de publicación",
        `${pct(totalPub, totalPub + totalFail)}%`,
        `${totalPub} ok · ${totalFail} con problemas`,
        totalFail ? "warn" : "good"
      ),
      kpi(
        "Render medio",
        a.render.n ? `${(a.render.avg_ms / 1000).toFixed(1)} s` : "—",
        `${a.render.n} vídeos${a.render.failed ? ` · ${a.render.failed} fallos` : ""}`
      ),
      kpi(
        "IA: revisión pedida",
        a.quality.reviewed ? `${pct(a.quality.flagged, a.quality.reviewed)}%` : "—",
        `${a.quality.flagged} de ${a.quality.reviewed} guiones`
      )
    ),
    el(
      "div",
      { class: "card" },
      el("h2", {}, "Embudo SPREAD"),
      el("p", { class: "dim" }, "Dónde se queda cada noticia: de la fuente a la red social."),
      ...SPREAD.map(([k, name, label], i) => {
        const v = f[FUNNEL_KEYS[i]];
        return el(
          "div",
          { class: "frow" },
          el("span", { class: "fk" }, k),
          el("span", { class: "fn" }, `${name} · ${label}`),
          bar(v, f.received, i === 4 ? "pub" : ""),
          el("span", { class: "fv" }, `${v}`),
          el("span", { class: "dim fp" }, i ? `${pct(v, f[FUNNEL_KEYS[i - 1]])}%` : "")
        );
      })
    ),
    todo.length
      ? el(
          "div",
          { class: "card attn" },
          el("h2", {}, "Requiere tu atención"),
          ...todo.map(([t, n, go, deep, ackKind]) =>
            el(
              "div",
              { class: "row" },
              el("span", { class: "tag UNKNOWN" }, n),
              el("span", {}, t),
              el(
                "button",
                {
                  class: "ghost",
                  onclick: () => {
                    Object.assign(deepLink, deep || {});
                    ui.tab = go;
                    render({ focus: true });
                  }
                },
                deep ? "Ver (filtradas)" : "Ver"
              ),
              ackKind
                ? el(
                    "button",
                    {
                      class: "ghost",
                      "aria-label": `Marcar como vistas: ${t}`,
                      title:
                        "Ya las has revisado: dejan de aparecer aquí (siguen en su lista y reaparecen si cambian de estado)",
                      onclick: async () => {
                        try {
                          const r = await post("/v1/admin/acknowledge", { kind: ackKind, all: true });
                          toast(`Marcadas como vistas: ${r.changed}`);
                          render();
                        } catch (e) {
                          toast(e.message, true);
                        }
                      }
                    },
                    "Marcar como vistas"
                  )
                : null
            )
          ),
          att.acknowledged
            ? el(
                "p",
                { class: "dim" },
                `${att.acknowledged} fallo${att.acknowledged === 1 ? "" : "s"} ya visto${att.acknowledged === 1 ? "" : "s"}: no se cuentan aquí, pero siguen en Noticias y Publicaciones.`
              )
            : null
        )
      : el("div", { class: "card ok-card" }, "✔ Nada pendiente: todo al día."),
    el(
      "div",
      { class: "card" },
      el("h2", {}, "Rendimiento por plataforma"),
      a.platforms.length
        ? el(
            "div",
            { class: "plats" },
            a.platforms.map((p) => {
              const done = p.published + p.failed + p.unknown;
              return el(
                "div",
                { class: "plat" },
                el(
                  "div",
                  { class: "row" },
                  ring(pct(p.published, done), p.platform),
                  el("div", {}, el("strong", {}, p.platform), el("div", { class: "dim" }, `${p.accounts} cuenta(s)`))
                ),
                el(
                  "div",
                  { class: "pstats" },
                  el("span", {}, tag("PUBLISHED"), ` ${p.published}`),
                  el("span", {}, tag("FAILED"), ` ${p.failed}`),
                  el("span", {}, tag("UNKNOWN"), ` ${p.unknown}`),
                  el("span", {}, tag("PENDING"), ` ${p.pending}`)
                ),
                el("div", { class: "dim" }, `Tiempo noticia → publicación: ${mins(p.avg_minutes)}`),
                el("div", { class: "dim" }, p.last_at ? `Última: ${when(p.last_at)}` : "Sin publicaciones todavía")
              );
            })
          )
        : el(
            "div",
            { class: "row" },
            el("span", { class: "dim" }, "Aún no hay cuentas conectadas."),
            el(
              "button",
              {
                onclick: () => {
                  ui.tab = "cuentas";
                  render();
                }
              },
              "Conectar una cuenta"
            )
          )
    ),
    el(
      "div",
      { class: "card" },
      el("h2", {}, `Actividad · últimos ${a.days} días`),
      el(
        "div",
        { class: "legend dim" },
        el("span", { class: "k-rec" }, "■ recibidas"),
        el("span", { class: "k-pub" }, "■ publicadas"),
        el("span", { class: "k-bad" }, "● fallidas")
      ),
      sparkbars(a.daily)
    ),
    el(
      "div",
      { class: "grid2" },
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Fuentes"),
        a.sources.length
          ? table(
              ["Fuente", "Noticias", "Publicadas"],
              a.sources.map((s) => [s.name, s.articles, s.published]),
              "Noticias por fuente"
            )
          : el("p", { class: "dim" }, "Sin datos.")
      ),
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Contenido"),
        el("div", { class: "dim" }, "Categorías"),
        ...a.categories.map((c) =>
          el(
            "div",
            { class: "frow s" },
            el("span", { class: "fn" }, c.category),
            bar(c.n, Math.max(1, ...a.categories.map((x) => x.n))),
            el("span", { class: "fv" }, c.n)
          )
        ),
        el("div", { class: "dim top" }, "Idiomas de origen"),
        el(
          "div",
          { class: "row" },
          a.languages.map((l) => el("span", { class: "tag" }, `${l.language} · ${l.n}`))
        )
      )
    ),
    a.errors.length
      ? el(
          "div",
          { class: "card" },
          el("h2", {}, "Errores más frecuentes"),
          table(
            ["Veces", "Error"],
            a.errors.map((e) => [e.n, e.error]),
            "Errores más frecuentes"
          )
        )
      : null,
    el(
      "p",
      { class: "dim" },
      "Métricas de TU pipeline. Las vistas y los me gusta de cada red social no se consultan aún (requieren su API de analítica)."
    )
  );
}
