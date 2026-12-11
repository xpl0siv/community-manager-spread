import { el } from "../../../../core/dom.js";

/** Catálogo de feeds y «Mis feeds». */
export function feedsMode(NV, SB) {
  const q = el("input", {
    type: "search",
    placeholder: NV.W.mode === "mine" ? "Filtrar tus feeds suscritos…" : "Buscar feed por nombre, país o tema…",
    "aria-label": NV.W.mode === "mine" ? "Filtrar tus feeds suscritos" : "Buscar feed por nombre, país o tema",
    value: NV.W.q,
    class: "fm-search",
    autocomplete: "off"
  });
  // Búsqueda «en el sitio»: solo se rehace la lista. El campo no se vuelve a crear (no pierde el foco ni lo escrito) y la pantalla no
  // se bloquea; si llegan respuestas fuera de orden, solo vale la última.
  const status = el("span", { class: "dim fm-status", role: "status" });
  const listBox = el("div", {});
  let t,
    seq = 0;
  const draw = () =>
    listBox.replaceChildren(
      NV.W.feeds.length
        ? el("div", { class: "nw-list" }, rowsOf())
        : el(
            "p",
            { class: "dim" },
            NV.W.mode === "mine"
              ? "Aún no tienes feeds suscritos (pestaña Feeds)."
              : "Ningún feed coincide: prueba otra categoría o búsqueda."
          )
    );
  const refresh = async () => {
    const mine = ++seq;
    status.textContent = "Buscando…";
    try {
      await NV.loadFeeds();
    } catch (e) {
      if (mine === seq) status.textContent = e.message;
      return;
    }
    if (mine !== seq) return;
    status.textContent = "";
    draw();
  };
  q.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(() => {
      NV.W.q = q.value.trim();
      refresh();
    }, 250);
  });
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      clearTimeout(t);
      NV.W.q = q.value.trim();
      refresh();
    }
  });
  const catSel = el(
    "select",
    { "aria-label": "Filtrar por categoría" },
    el("option", { value: "" }, "Todas las categorías"),
    NV.W.cats.map((c) => el("option", { value: c }, NV.catName(c)))
  );
  catSel.value = NV.W.category;
  catSel.addEventListener("change", () => {
    NV.W.category = catSel.value;
    refresh();
  });
  const sortSel = el(
    "select",
    { "aria-label": "Ordenar los feeds por" },
    NV.SORTS.map(([v, l]) => el("option", { value: v }, `Ordenar: ${l}`))
  );
  sortSel.value = NV.W.sort;
  sortSel.addEventListener("change", () => {
    NV.W.sort = sortSel.value;
    refresh();
  });
  // ordenado por categoría, la lista se agrupa con un encabezado por categoría
  const rowsOf = () => {
    const out = [];
    let last = null;
    for (const f of NV.W.feeds) {
      if (NV.W.sort === "category" && f.category !== last) {
        last = f.category;
        out.push(el("h3", { class: "nw-grp" }, NV.catName(f.category)));
      }
      out.push(
        el(
          "button",
          { class: "nw-item", onclick: () => NV.openFeed({ feedId: f.id }) },
          el(
            "span",
            { class: `gb g-${f.grade || "none"}`, title: f.grade ? `Nota ${f.grade}` : "Sin validar" },
            f.grade || "—"
          ),
          el("span", { class: "nw-t" }, f.subscribed ? "★ " : "", f.title),
          el(
            "span",
            { class: "dim nw-m" },
            el("span", { class: "tag" }, NV.catName(f.category)),
            ` ${f.lang || "?"} · ${f.country || f.groups[0] || ""}`
          )
        )
      );
    }
    return out;
  };
  draw();
  SB.body = el(
    "div",
    {},
    el("div", { class: "row" }, el("div", { class: "fm-searchbox" }, q), catSel, sortSel),
    status,
    listBox
  );
}
