import { api, post } from "../../../core/api.js";
import { el, progressBar } from "../../../core/dom.js";
import { keysOn } from "../../../core/prefs.js";
import { render } from "../../../core/router.js";
import { ui } from "../../../core/state.js";
import { ollamaPanel } from "../widgets.js";

export const paintBody = (RV) => {
  const it = RV.S.q.items.find((x) => x.id === RV.S.cur);
  if (!it && RV.S.focus) {
    const st = RV.S.fs?.status || "RECEIVED",
      ollamaKind = RV.S.fs?.errorKind,
      // la noticia vuelve a «RECEIVED» con el error guardado mientras se reintenta (máx. 3 intentos): no es un fallo final todavía
      retrying = !!ollamaKind && (st === "RECEIVED" || st === "ANALYZING"),
      fail = !retrying && (st === "FAILED" || (RV.S.fs?.error && (st === "APPROVED" || st === "RECEIVED")));
    if (ollamaKind && st === "FAILED") {
      // fallo final de Ollama: se explica qué pasa, cómo arrancarlo y se puede reintentar sin perder la noticia
      if (!RV.S.olp || RV.S.olp.id !== RV.S.focus) {
        RV.S.olp = { id: RV.S.focus, el: el("div", {}, el("span", { class: "vm-spin" }), " Comprobando Ollama…") };
        api("/v1/admin/ollama/status")
          .then((ost) =>
            RV.S.olp.el.replaceChildren(
              ollamaPanel(ost, {
                retryLabel: "Reintentar el guion",
                onRetry: async () => {
                  await post(`/v1/admin/articles/${RV.S.focus}/retry`, {});
                  RV.S.olp = null;
                  await RV.loadQueue();
                  RV.paintBody();
                  RV.paintHead();
                }
              })
            )
          )
          .catch((e) => RV.S.olp.el.replaceChildren(el("p", { class: "rv-warn" }, e.message)));
      }
      RV.body.replaceChildren(RV.S.olp.el);
      return;
    }
    const phase = {
      RECEIVED: "Ollama está escribiendo el guion con los hechos de la noticia…",
      ANALYZING: "Ollama está escribiendo el guion con los hechos de la noticia…",
      APPROVED: "Generando la voz y el vídeo con el motor nativo…",
      RENDERING: "Generando la voz y el vídeo con el motor nativo…"
    }[st];
    if (retrying) {
      RV.S.pgEl = RV.S.progress ? progressBar(RV.S.progress) : null;
      RV.body.replaceChildren(
        el(
          "div",
          { class: "card rv-empty" },
          el("span", { class: "vm-spin big" }),
          el("h2", {}, "Ollama no responde: reintentando…"),
          RV.S.pgEl,
          el("p", { class: "dim" }, `${RV.S.fs.error} · se prueba hasta 3 veces y después te explico cómo arrancarlo.`)
        )
      );
      return;
    }
    RV.body.replaceChildren(
      ...RV.clean([
        RV.S.flash ? el("div", { class: `rv-flash ${RV.S.flash.ok ? "ok" : "no"}` }, RV.S.flash.text) : null,
        el(
          "div",
          { class: "card rv-empty" },
          phase && !fail
            ? [
                el("span", { class: "vm-spin big" }),
                el("h2", {}, phase),
                (RV.S.pgEl = RV.S.progress ? progressBar(RV.S.progress) : null),
                el(
                  "p",
                  { class: "dim" },
                  "Esta pantalla se actualiza sola: en cuanto haya algo que decidir aparecerá aquí."
                )
              ]
            : st === "REJECTED"
              ? [
                  el("div", { class: "rv-big no" }, "✕"),
                  el("h2", {}, "Rechazado"),
                  el("p", { class: "dim" }, "No se publicará.")
                ]
              : st === "RENDERED"
                ? [
                    el("div", { class: "rv-big" }, "✔"),
                    el("h2", {}, "Aprobado: en cola de publicación"),
                    el(
                      "p",
                      { class: "dim" },
                      "Los envíos se procesan en segundo plano; el resultado de cada red aparece en «Publicaciones»."
                    )
                  ]
                : [
                    el("div", { class: "rv-big no" }, "!"),
                    el("h2", {}, "Algo falló"),
                    el("p", { class: "dim" }, RV.S.fs?.error || "Revisa los registros del servidor.")
                  ],
          phase && !fail
            ? null
            : el(
                "div",
                { class: "row" },
                el(
                  "button",
                  {
                    onclick: () => {
                      ui.tab = "publicaciones";
                      render();
                    }
                  },
                  "Ver publicaciones"
                ),
                el(
                  "button",
                  {
                    class: "on",
                    onclick: () => {
                      ui.tab = "nueva";
                      render();
                    }
                  },
                  "Nueva publicación"
                )
              )
        )
      ])
    );
    RV.keys.textContent = "";
    return;
  }
  if (!it) {
    RV.body.replaceChildren(
      ...RV.clean([
        RV.S.flash ? el("div", { class: `rv-flash ${RV.S.flash.ok ? "ok" : "no"}` }, RV.S.flash.text) : null,
        el(
          "div",
          { class: "card rv-empty" },
          el("div", { class: "rv-big" }, "✔"),
          el("h2", {}, "Todo al día"),
          el(
            "p",
            { class: "dim" },
            RV.S.q.processing.length
              ? `Se están procesando ${RV.S.q.processing.length} noticia(s): aparecerán aquí en cuanto estén listas.`
              : "No hay nada pendiente de aprobar. Las noticias nuevas llegan por n8n, dev.ps1 o la API."
          ),
          el(
            "div",
            { class: "row" },
            el(
              "button",
              {
                onclick: () => {
                  ui.tab = "publicaciones";
                  render();
                }
              },
              "Ver publicaciones"
            ),
            el(
              "button",
              {
                onclick: () => {
                  ui.tab = "videos";
                  render();
                }
              },
              "Todos los vídeos"
            )
          )
        )
      ])
    );
    RV.keys.textContent = "";
    return;
  }
  if (!RV.S.d) {
    RV.body.replaceChildren(
      el(
        "div",
        { class: "fm-skel" },
        [1, 2, 3].map(() => el("div", { class: "skel" }))
      )
    );
    return;
  }
  RV.body.replaceChildren(
    ...RV.clean([
      RV.S.flash ? el("div", { class: `rv-flash ${RV.S.flash.ok ? "ok" : "no"}` }, RV.S.flash.text) : null,
      el(
        "div",
        { class: "rv-kind" },
        it.kind === "script" ? "Revisa el guion" : "Aprueba el vídeo final",
        el(
          "span",
          { class: "dim" },
          it.kind === "script"
            ? " · lo que apruebes se convierte en voz y vídeo"
            : " · lo que apruebes se publica en las redes que marques"
        )
      ),
      it.kind === "script" ? RV.scriptCard(it) : RV.videoCard(it),
      RV.actions(it)
    ])
  );
  RV.keys.textContent = keysOn()
    ? "Atajos: A aprobar · R rechazar (dos veces) · E editor · → saltar · (pulsa ? para la ayuda)"
    : "Atajos de una tecla desactivados (botón «Atajos» de la cabecera).";
};
