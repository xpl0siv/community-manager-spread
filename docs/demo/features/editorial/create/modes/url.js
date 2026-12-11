import { post } from "../../../../core/api.js";
import { el } from "../../../../core/dom.js";

/** Una URL concreta. */
export function urlMode(NV, SB) {
  const u = el("input", {
    type: "url",
    placeholder: "https://… (URL de una noticia o de un feed RSS/Atom)",
    "aria-label": "URL de una noticia o de un feed",
    class: "fm-search",
    autocomplete: "off",
    value: NV.W.draft.url
  });
  u.addEventListener("input", () => (NV.W.draft.url = u.value));
  const run = () =>
    NV.go(async () => {
      const r = await post("/v1/admin/sources/url", { url: u.value.trim() });
      if (r.kind === "feed") {
        NV.W.items = r.items;
        NV.W.step = "pick";
      } else {
        NV.W.art = r;
        NV.W.step = "confirm";
      }
    });
  u.addEventListener("keydown", (e) => {
    if (e.key === "Enter") run();
  });
  SB.body = el("div", { class: "row" }, u, el("button", { class: "on", onclick: run }, "Cargar"));
}
