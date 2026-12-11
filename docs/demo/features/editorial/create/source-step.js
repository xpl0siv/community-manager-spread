import { el } from "../../../core/dom.js";
import * as modeMod from "./modes/index.js";

export const sourceStep = (NV) => {
  const tabs = el(
    "div",
    { class: "fm-chips" },
    NV.MODES.map(([m, l]) =>
      el(
        "button",
        {
          class: `chip ${NV.W.mode === m ? "on" : ""}`,
          onclick: () => {
            NV.W.mode = m;
            NV.W.dossier = null;
            NV.W.topicv = null;
            NV.W.q = "";
            NV.W.err = "";
            if (m === "catalog" || m === "mine") NV.go(NV.loadFeeds);
            else NV.paint();
          }
        },
        l
      )
    )
  );
  let body;
  // cada modo lo pinta su estrategia (modes/)
  const SB = {
    get body() {
      return body;
    },
    set body(v) {
      body = v;
    }
  };
  if (NV.W.mode === "catalog" || NV.W.mode === "mine") {
    modeMod.feedsMode(NV, SB);
  } else if (NV.W.mode === "url") {
    modeMod.urlMode(NV, SB);
  } else if (NV.W.mode === "sports") {
    modeMod.sportsMode(NV, SB);
  } else if (NV.W.mode === "topic") {
    modeMod.topicMode(NV, SB);
  } else {
    modeMod.textMode(NV, SB);
  }
  return el("div", { class: "card" }, el("h2", {}, "1 · Elige la fuente"), tabs, el("div", { class: "nw-body" }, body));
};
