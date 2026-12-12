import { toggleIn } from "../../core/state.js";
import { el, svg } from "../../core/dom.js";
import { importFeeds } from "./import/view.js";

export const paint = (FM) => {
  const d = FM.S.data,
    f = d.facets;
  FM.kpis.replaceChildren(
    el(
      "div",
      { class: "kpi" },
      el("span", { class: "kpi-l" }, "Catálogo"),
      el("span", { class: "kpi-v" }, f.all),
      el("span", { class: "kpi-s dim" }, "feeds en total")
    ),
    el(
      "div",
      { class: "kpi good" },
      el("span", { class: "kpi-l" }, "Utilizables"),
      el("span", { class: "kpi-v" }, f.usable),
      el("span", { class: "kpi-s dim" }, `A ${f.A} · B ${f.B}`)
    ),
    el(
      "div",
      { class: `kpi ${d.facets.subscribed >= d.limit ? "warn" : ""}` },
      el("span", { class: "kpi-l" }, "Suscritos a n8n"),
      el("span", { class: "kpi-v" }, `${f.subscribed}`),
      el("span", { class: "kpi-s dim" }, `de ${d.limit} · ${d.maxItems} noticia(s) por feed y ejecución`)
    ),
    el(
      "div",
      { class: "kpi" },
      el("span", { class: "kpi-l" }, "Última validación"),
      el("span", { class: "kpi-v small" }, d.checkedAt ? new Date(d.checkedAt).toLocaleDateString() : "—"),
      el("span", { class: "kpi-s dim" }, `${f.none} sin validar · ${f.C} flojos · ${f.X} caídos`)
    )
  );
  const chip = (g, label, n) =>
    el(
      "button",
      {
        class: `chip ${FM.S.grade === g ? "on" : ""}`,
        "aria-pressed": String(FM.S.grade === g),
        onclick: () => {
          FM.S.grade = g;
          FM.S.page = 1;
          FM.load();
        }
      },
      label,
      el("span", { class: "chip-n" }, n)
    );
  const max = el("input", {
    type: "number",
    min: 1,
    max: 20,
    value: d.maxItems,
    class: "fm-num",
    "aria-label": "Noticias por feed y ejecución"
  });
  max.addEventListener("change", () => FM.subscribe([], "set_max", Number(max.value)));
  FM.bar.replaceChildren(
    el(
      "div",
      { class: "fm-row" },
      el(
        "div",
        { class: "fm-searchbox" },
        svg(
          "svg",
          { viewBox: "0 0 24 24", width: 16, height: 16, class: "fm-ico", "aria-hidden": "true" },
          svg("circle", { cx: 11, cy: 11, r: 7, fill: "none", "stroke-width": 2, stroke: "currentColor" }),
          svg("path", {
            d: "M20 20l-4-4",
            fill: "none",
            "stroke-width": 2,
            stroke: "currentColor",
            "stroke-linecap": "round"
          })
        ),
        FM.input
      ),
      FM.select(
        "group",
        "País / tema",
        d.groups.map((g) => [g.name, `${g.kind === "country" ? "🌍" : "#"} ${g.name} (${g.count})`])
      ),
      FM.select(
        "lang",
        "Idioma",
        d.langs.map((l) => [l, l])
      ),
      FM.select(
        "category",
        "Categoría",
        d.categories.map((c) => [c, c])
      ),
      FM.select("subscribed", "Suscripción", [
        ["1", "★ Suscritos"],
        ["0", "No suscritos"]
      ]),
      el("label", { class: "dim fm-max" }, "Noticias/feed", max),
      el("button", { onclick: () => importFeeds(() => FM.load()) }, "⬆ Importar lista"),
      el(
        "button",
        {
          class: "ghost",
          onclick: () => {
            Object.assign(FM.S, {
              q: "",
              grade: "usable",
              group: "",
              lang: "",
              category: "",
              subscribed: "",
              page: 1
            });
            FM.input.value = "";
            FM.load();
          }
        },
        "Limpiar"
      )
    ),
    el(
      "div",
      { class: "fm-chips" },
      chip("usable", "Utilizables", f.usable),
      chip("A", "A · texto completo", f.A),
      chip("B", "B · resumen", f.B),
      chip("C", "C · flojo", f.C),
      chip("X", "X · caído", f.X),
      chip("none", "Sin validar", f.none),
      chip("all", "Todos", f.all)
    )
  );
  // tabla
  const pageIds = d.items.map((r) => r.id),
    allSel = pageIds.length && pageIds.every((i) => FM.S.selected.has(i));
  const master = el("input", { type: "checkbox", "aria-label": "Seleccionar la página" });
  master.checked = !!allSel;
  master.addEventListener("change", () => {
    for (const i of pageIds) toggleIn(FM.S.selected, i, master.checked);
    FM.paint();
  });
  const rows = d.items.map((r) => {
    const cb = el("input", { type: "checkbox", "aria-label": `Seleccionar ${r.title}` });
    cb.checked = FM.S.selected.has(r.id);
    cb.addEventListener("click", (e) => e.stopPropagation());
    cb.addEventListener("change", () => {
      toggleIn(FM.S.selected, r.id, cb.checked);
      FM.paintSel();
    });
    const star = el(
      "button",
      {
        class: `star ${r.subscribed ? "on" : ""}`,
        title: r.subscribed ? "Quitar de n8n" : "Suscribir a n8n",
        "aria-pressed": String(r.subscribed),
        onclick: (e) => {
          e.stopPropagation();
          FM.subscribe([r.id], r.subscribed ? "remove" : "add");
        }
      },
      r.subscribed ? "★" : "☆"
    );
    const pct = r.items ? Math.round(((r.fullText || 0) / r.items) * 100) : 0,
      meter = el("span", { class: "meter" }, el("span", { class: "meter-b" }));
    meter.firstChild.style.width = `${pct}%`;
    const tr = el(
      "tr",
      {
        class: r.id === FM.S.open ? "sel" : "",
        tabindex: "0",
        "aria-label": `${r.title}: abrir detalle`,
        onclick: () => FM.openDrawer(r),
        onkeydown: (e) => {
          if (e.key === "Enter") FM.openDrawer(r);
        }
      },
      el("td", { class: "c-chk" }, cb),
      el("td", { class: "c-star" }, star),
      el(
        "td",
        { class: "c-feed" },
        el("div", { class: "ft" }, r.title),
        el("div", { class: "fu dim" }, r.url.replace(/^https?:\/\//, ""))
      ),
      el("td", {}, FM.gradeBadge(r.grade)),
      el("td", {}, r.lang || "?"),
      el("td", {}, r.country || r.groups[0] || "—"),
      el("td", {}, el("span", { class: "tag" }, r.category)),
      el("td", { class: "num" }, r.items ?? "—"),
      el("td", { class: "c-text" }, r.items ? [meter, el("span", { class: "dim" }, ` ${pct}%`)] : "—"),
      el("td", { class: "num" }, FM.days(r.newestDays))
    );
    return tr;
  });
  FM.holder.replaceChildren(
    rows.length
      ? el(
          "div",
          { class: "fm-scroll" },
          el(
            "table",
            { class: "fm-t", "aria-label": "Catálogo de feeds" },
            el(
              "thead",
              {},
              el(
                "tr",
                {},
                el("th", { class: "c-chk", scope: "col" }, master),
                FM.th("subscribed", "★", "c-star"),
                FM.th("title", "Feed"),
                FM.th("grade", "Nota"),
                FM.th("lang", "Idioma"),
                FM.th("country", "País / tema"),
                FM.th("category", "Categoría"),
                FM.th("items", "Entradas", "num"),
                FM.th("fullText", "Texto completo"),
                FM.th("newestDays", "Última", "num")
              )
            ),
            el("tbody", {}, rows)
          )
        )
      : el(
          "div",
          { class: "fm-empty" },
          el("strong", {}, "Ningún feed coincide"),
          el("p", { class: "dim" }, "Prueba con otra búsqueda o quita filtros.")
        )
  );
  const from = d.total ? (d.page - 1) * d.size + 1 : 0,
    to = Math.min(d.total, d.page * d.size);
  const pg = (n, label, dis) =>
    el(
      "button",
      {
        class: n === d.page ? "on" : "",
        disabled: dis ? "" : null,
        onclick: () => {
          FM.S.page = n;
          FM.load();
        }
      },
      label ?? n
    );
  const nums = [];
  for (let n = Math.max(1, d.page - 2); n <= Math.min(d.pages, d.page + 2); n++) nums.push(pg(n));
  const sz = el(
    "select",
    { "aria-label": "Filas por página" },
    [10, 25, 50, 100].map((n) => el("option", { value: n }, `${n} por página`))
  );
  sz.value = String(FM.S.size);
  sz.addEventListener("change", () => {
    FM.S.size = Number(sz.value);
    FM.S.page = 1;
    FM.load();
  });
  FM.pager.replaceChildren(
    el("span", { class: "dim" }, `${from}–${to} de ${d.total}`),
    el(
      "div",
      { class: "row" },
      pg(Math.max(1, d.page - 1), "‹", d.page === 1),
      nums,
      pg(Math.min(d.pages, d.page + 1), "›", d.page === d.pages),
      sz
    )
  );
  FM.paintSel();
};
