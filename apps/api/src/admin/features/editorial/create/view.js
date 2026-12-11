import { api } from "../../../core/api.js";
import { el } from "../../../core/dom.js";
import { go } from "../../../core/router.js";
import { ollamaPanel } from "../widgets.js";
import * as feedMod from "./feeds.js";
import * as ctxMod from "./context.js";
import * as sourceMod from "./source-step.js";
import * as pickMod from "./pick-step.js";
import * as confirmMod from "./confirm-step.js";

export async function nueva() {
  const root = el("div", { class: "nw" });
  // cuentas con contexto guardado: se elige cuál se aplica al guion de ESTE vídeo (por defecto, la marcada como predeterminada)
  const ctxAccounts = await api("/v1/admin/accounts").then(
    (r) => r.items.filter((a) => a.context),
    () => []
  );
  const W = {
    ctx: "",
    // casillas de la creación: sin imágenes de fondo (marcada por defecto) y parallax (desmarcada; solo con imágenes)
    noImages: true,
    parallax: false,
    dossier: null,
    topicv: null,
    step: "source",
    mode: "catalog",
    q: "",
    feeds: [],
    cats: [],
    category: "",
    sort: "grade",
    items: null,
    art: null,
    busy: "",
    err: "",
    created: null,
    child: null,
    ollama: null,
    draft: { url: "", topic: "", title: "", body: "", lang: "" }
  };
  root.cleanup = () => {
    W.child?.cleanup?.();
  };
  const STEPS = [
    ["S", "Fuente"],
    ["P", "Guion IA"],
    ["R", "Revisar"],
    ["E", "Renderizar"],
    ["A", "Aprobar"],
    ["D", "Publicar"]
  ];
  const cur = () => (W.step === "source" ? 0 : W.step === "pick" ? 0 : W.step === "confirm" ? 0 : 1);
  const clean = (a) => a.filter((x) => x != null && x !== false);
  const track = () =>
    el(
      "div",
      { class: "rv-track" },
      STEPS.map(([k, n], i) =>
        el(
          "div",
          {
            class: `rv-step ${i === cur() && !W.created ? "on" : ""} ${W.created ? "done" : i < cur() ? "done" : ""}`
          },
          el("span", { class: "rv-k" }, W.created ? "✓" : k),
          el("span", { class: "rv-n" }, n)
        )
      )
    );
  const go = async (fn) => {
    W.busy = "x";
    W.err = "";
    paint();
    try {
      await fn();
    } catch (e) {
      W.err = e.message;
    }
    W.busy = "";
    paint();
  };
  const MODES = feedMod.MODES();

  const SORTS = feedMod.SORTS();
  const CAT_ES = feedMod.CAT_ES();
  const catName = (c) => feedMod.catName(NV, c);
  const loadFeeds = () => feedMod.loadFeeds(NV);
  const openFeed = (body) => feedMod.openFeed(NV, body);
  const openArticle = (token) => feedMod.openArticle(NV, token);
  // Antes de crear: si Ollama no responde se explica aquí (con cómo arrancarlo) en vez de crear un vídeo que fallará.
  const ensureOllama = (again) => ctxMod.ensureOllama(NV, again);
  /** Selector del contexto del canal para este vídeo. Vacío = el predeterminado. */
  const ctxPicker = (o) => ctxMod.ctxPicker(NV, o);
  const ctxBody = (o) => ctxMod.ctxBody(NV, o);
  /** Casillas de fondos para ESTE vídeo. Se pueden cambiar luego en el editor (Fondos). */
  const visualsPicker = () => ctxMod.visualsPicker(NV);
  const create = () => ctxMod.create(NV);
  const startFollow = (id) => ctxMod.startFollow(NV, id);

  const sourceStep = () => sourceMod.sourceStep(NV);
  const field = (label, node, hint) =>
    el(
      "label",
      { class: "vm-f" },
      el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null),
      node
    );

  const pickStep = () => pickMod.pickStep(NV);

  const confirmStep = () => confirmMod.confirmStep(NV);

  const stage = el("div"),
    head = el("div", { class: "rv-head" });
  function paint() {
    head.replaceChildren(...(W.step === "follow" ? [] : [track()]));
    if (W.step === "follow") {
      stage.replaceChildren(
        el(
          "div",
          { class: "row" },
          el(
            "button",
            {
              class: "ghost",
              onclick: () => {
                W.child?.cleanup?.();
                W.created = null;
                W.child = null;
                W.step = "source";
                W.items = null;
                paint();
              }
            },
            "＋ Nueva publicación"
          )
        ),
        W.child
      );
      return;
    }
    stage.replaceChildren(
      ...clean([
        W.busy
          ? el("div", { class: "card rv-proc" }, el("span", { class: "vm-spin" }), el("span", {}, "Trabajando…"))
          : null,
        W.err ? el("div", { class: "rv-warn" }, `⚠ ${W.err}`) : null,
        W.ollama && !W.busy
          ? ollamaPanel(W.ollama.st, {
              retryLabel: "Crear el vídeo",
              onRetry: async () => {
                const again = W.ollama.again;
                W.ollama = null;
                again();
              }
            })
          : null,
        W.step === "source" ? sourceStep() : W.step === "pick" ? pickStep() : confirmStep()
      ])
    );
  }
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const NV = {
    CAT_ES,
    W,
    go,
    ctxAccounts,
    visualsPicker,
    ensureOllama,
    create,
    ctxBody,
    startFollow,
    MODES,
    loadFeeds,
    paint,
    catName,
    SORTS,
    openFeed,
    field,
    ctxPicker,
    openArticle
  };
  paint();
  if (W.mode === "catalog") go(loadFeeds);
  root.append(head, stage);
  return root;
}
