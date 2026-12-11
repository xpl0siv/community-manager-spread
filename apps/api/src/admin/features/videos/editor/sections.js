import { el, player } from "../../../core/dom.js";
import { tag } from "../../../core/format.js";
import { checkNet } from "../../../core/net.js";
import { deepLink, render, setRoute } from "../../../core/router.js";
import { ui } from "../../../core/state.js";
import { contrastList } from "../../shared.js";
import * as imagesMod from "./images.js";

/** Cabecera: volver, título y estado. */
export const header = (PS, ED, VS, id) =>
  el(
    "div",
    { class: "row vm-head" },
    el(
      "button",
      {
        class: "ghost",
        onclick: () => {
          setRoute("videos", null);
          VS.showList();
        }
      },
      "← Vídeos"
    ),
    VS.from && VS.from.id === id
      ? el(
          "button",
          {
            class: "on",
            onclick: () => {
              deepLink.review = id;
              ui.tab = "revision";
              render({ focus: true });
            }
          },
          "← Volver a la revisión"
        )
      : null,
    el("h2", {}, ED.d.title),
    tag(ED.d.status),
    ED.d.context
      ? el(
          "span",
          { class: "tag PUBLISHED", title: `Contexto de canal aplicado al guion (${ED.d.context.origin})` },
          `Contexto: ${ED.d.context.label} · ${ED.d.context.seconds} s`
        )
      : el("span", { class: "dim", title: "El guion se escribió sin contexto de canal" }, "Sin contexto de canal")
  );

/** Aviso de error del render (con diagnóstico de red). */
export const errorNotice = (PS, ED, VS, id) =>
  ED.d.error
    ? el(
        "div",
        { class: "card attn" },
        el("strong", {}, "Último error: "),
        ED.d.error,
        /(fetch failed|ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|UND_ERR|timeout|tiempo agotado|network|sin conexión)/i.test(
          ED.d.error
        )
          ? el(
              "div",
              { class: "rv-warn net-note", role: "status" },
              "Parece un fallo de conexión (microcorte). Cuando creas que ha vuelto, pulsa «Recrear ahora»: vuelve a generar la voz y el vídeo con el texto actual.",
              el(
                "div",
                { class: "row" },
                el(
                  "button",
                  { class: "on", disabled: !ED.d.canRegenerate, onclick: () => ED.save(true) },
                  "Recrear ahora"
                ),
                el("button", { onclick: checkNet }, "Comprobar conexión")
              )
            )
          : null
      )
    : null;

/** Motivos de revisión. */
export const reasonsNotice = (PS, ED, VS, id) =>
  ED.d.reasons.length ||
  ED.d.notes.length ||
  (ED.d.visualNotes && ED.d.visualNotes.length) ||
  (ED.d.contrast && ED.d.contrast.length)
    ? el(
        "details",
        { class: `card vm-warns ${ED.d.reasons.length ? "has" : ""}` },
        el(
          "summary",
          {},
          "Avisos y datos",
          ED.d.reasons.length
            ? el("span", { class: "vm-wbadge", role: "status" }, `⚠ ${ED.d.reasons.length}`)
            : el("span", { class: "dim" }, ` · ${ED.d.notes.length} notas`),
          ED.d.visualNotes && ED.d.visualNotes.length
            ? el("span", { class: "dim" }, ` · 🎬 ${ED.d.visualNotes.length} del montaje`)
            : null,
          ED.d.contrast && ED.d.contrast.some((c) => c.verdict === "wrong")
            ? el(
                "span",
                { class: "vm-wbadge", role: "status" },
                `✗ ${ED.d.contrast.filter((c) => c.verdict === "wrong").length} cifras corregidas`
              )
            : null
        ),
        ED.d.contrast && ED.d.contrast.length ? contrastList(ED.d.contrast) : null,
        ED.d.reasons.map((r) => el("div", { class: "rv-warn" }, `⚠ ${r}`)),
        ED.d.notes.map((n) => el("div", { class: "dim" }, `ℹ ${n}`)),
        (ED.d.visualNotes ?? []).map((n) => el("div", { class: "dim" }, `🎬 Montaje: ${n}`))
      )
    : null;

/** Cuerpo del editor: guion, escenas, imágenes y tarjetas. */
export const editorBody = (PS, ED, VS, id) =>
  el(
    "div",
    { class: "vm-cols" },
    el(
      "div",
      { class: "vm-left" },
      ED.d.video
        ? el(
            "div",
            { class: "card" },
            player({ src: ED.d.video.url, poster: ED.d.thumbnail?.url, label: `Vídeo: ${ED.d.title}` }),
            el("p", { class: "dim" }, ED.d.video.durationSec ? `${ED.d.video.durationSec} s` : ""),
            PS.lastPhotos()
          )
        : el("div", { class: "card dim" }, "Todavía no hay vídeo."),
      ED.d.status === "AWAITING_VIDEO_REVIEW"
        ? el(
            "div",
            { class: "row" },
            el("button", { class: "ok", onclick: () => ED.decide("approve") }, "Aprobar para publicar"),
            el("button", { class: "no", onclick: () => ED.decide("reject") }, "Rechazar")
          )
        : null,
      ED.publishCard()
    ),
    el(
      "div",
      { class: "vm-right" },
      el(
        "div",
        { class: "card" },
        el("h2", {}, "Contenido"),
        ED.field("Título", PS.ti, "hasta 100 caracteres"),
        ED.field("Texto del vídeo", PS.ta, ""),
        PS.counter,
        ED.field("Categoría", el("div", { class: "row" }, PS.sel, PS.sw), "paleta y gráficos")
      ),
      PS.newsCard(),
      el(
        "div",
        { class: "vm-pair" },
        ED.coverCard(),
        el(
          "div",
          { class: "card" },
          el("h2", {}, "Iconos de las escenas"),
          ED.d.scenes.length
            ? PS.sceneCards
            : el("p", { class: "dim" }, "Este vídeo no tiene escenas propuestas: se infieren del texto al renderizar.")
        )
      ),
      el("div", { class: "card" }, el("h2", {}, "Fondos"), imagesMod.imagesSection(PS, ED, VS, id)),
      ED.overlayCard(),
      !ED.d.editable ? el("p", { class: "dim" }, `El estado ${ED.d.status} no permite editar ahora.`) : null
    )
  );
