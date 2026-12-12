import { el } from "../../core/dom.js";
import { keysOn } from "../../core/prefs.js";
import * as kitMod from "./kit.js";
import * as actMod from "./actions.js";
import * as drawerMod from "./drawer.js";
import * as selMod from "./selection.js";
import * as paintMod from "./paint.js";

export async function feeds() {
  const S = {
    q: "",
    grade: "usable",
    group: "",
    lang: "",
    category: "",
    subscribed: "",
    sort: "grade",
    dir: "asc",
    page: 1,
    size: 25,
    selected: new Set(),
    data: null,
    open: null
  };
  const root = el("div", { class: "fm" });
  const kpis = el("div", { class: "kpis" }),
    bar = el("div", { class: "fm-bar card" }),
    sel = el("div", { class: "fm-sel", hidden: "" }),
    holder = el("div", { class: "fm-table card" }),
    pager = el("div", { class: "fm-pager" });
  const drawer = el("aside", {
    class: "fm-drawer",
    "aria-hidden": "true",
    role: "dialog",
    "aria-label": "Detalle del feed"
  });
  let timer;
  const qs = () => kitMod.qs(FM);
  const GR = { A: "Texto completo", B: "Con resumen", C: "Flojo", X: "No responde" };
  const gradeBadge = (g) => kitMod.gradeBadge(FM, g);
  const days = (d) => kitMod.days(FM, d);
  const input = el("input", {
    type: "search",
    class: "fm-search",
    placeholder: "Buscar por título, URL, país, tema…   ( / )",
    "aria-label": "Buscar feeds",
    autocomplete: "off"
  });
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      S.q = input.value.trim();
      S.page = 1;
      load();
    }, 250);
  });
  const onKey = (e) => {
    if (
      e.key === "/" &&
      keysOn() &&
      !document.querySelector("dialog[open]") &&
      !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)
    ) {
      e.preventDefault();
      input.focus();
    }
    if (e.key === "Escape") closeDrawer();
  };
  document.addEventListener("keydown", onKey);
  const select = (key, label, opts) => kitMod.select(FM, key, label, opts);
  const act = (fn, ok) => actMod.act(FM, fn, ok);
  const subscribe = (ids, action, max) => actMod.subscribe(FM, ids, action, max);
  const validate = (ids) => actMod.validate(FM, ids);
  let drawerOpener = null;
  const closeDrawer = () => drawerMod.closeDrawer(FM);
  const openDrawer = (r) => drawerMod.openDrawer(FM, r);
  const th = (key, label, cls) => kitMod.th(FM, key, label, cls);
  const paint = () => paintMod.paint(FM);
  const paintSel = () => selMod.paintSel(FM);
  function load() {
    return actMod.load(FM);
  }
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const FM = {
    S,
    GR,
    load,
    act,
    holder,
    qs,
    paint,
    openDrawer,
    drawer,
    get drawerOpener() {
      return drawerOpener;
    },
    set drawerOpener(v) {
      drawerOpener = v;
    },
    closeDrawer,
    gradeBadge,
    days,
    subscribe,
    validate,
    sel,
    kpis,
    bar,
    input,
    select,
    paintSel,
    th,
    pager
  };
  root.append(kpis, bar, sel, holder, pager, drawer);
  holder.replaceChildren(
    el(
      "div",
      { class: "fm-skel" },
      [1, 2, 3, 4, 5, 6].map(() => el("div", { class: "skel" }))
    )
  );
  load();
  root.cleanup = () => document.removeEventListener("keydown", onKey);
  return root;
}
