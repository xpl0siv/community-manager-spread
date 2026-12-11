import { api } from "../../core/api.js";
import { el } from "../../core/dom.js";
import { tag } from "../../core/format.js";
import { render } from "../../core/router.js";
import { ui } from "../../core/state.js";

export const showList = async (VS) => {
  clearInterval(VS.timer);
  const { items } = await api("/v1/admin/videos");
  VS.root.replaceChildren(
    el(
      "div",
      { class: "row vm-head vm-head-list" },
      el(
        "span",
        { class: "dim" },
        "Pulsa uno para ver y cambiar su título, texto, categoría, iconos y fondos, y mandarlo a regenerar."
      )
    ),
    items.length
      ? el(
          "div",
          { class: "vm-grid" },
          items.map((v) =>
            el(
              "button",
              {
                class: `vm-card ${v.status === "AWAITING_VIDEO_REVIEW" ? "attn" : ""}`,
                onclick: () => VS.showEditor(v.id)
              },
              v.thumb
                ? el("img", { src: v.thumb, alt: "", loading: "lazy", class: "vm-thumb" })
                : el("div", { class: "vm-thumb ph" }, "Sin imagen"),
              el(
                "div",
                { class: "vm-card-b" },
                el("strong", { class: "vm-t" }, v.title),
                el(
                  "div",
                  { class: "row" },
                  tag(v.status),
                  el("span", { class: "tag" }, v.category),
                  v.durationMs ? el("span", { class: "dim" }, `${Math.round(v.durationMs / 1000)} s`) : null
                ),
                el("span", { class: "dim" }, VS.STATUS[v.status] || v.status)
              )
            )
          )
        )
      : el(
          "div",
          { class: "row" },
          el("span", { class: "dim" }, "Aún no hay vídeos."),
          el(
            "button",
            {
              onclick: () => {
                ui.tab = "nueva";
                render();
              }
            },
            "Crear el primero"
          )
        )
  );
};
