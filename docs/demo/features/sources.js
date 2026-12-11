/** Contexto de fuentes: feeds RSS, catálogo e importación. */
import { act, api, post } from "../core/api.js";
import { bar, dialog, el, svg, toast } from "../core/dom.js";
import { pct } from "../core/format.js";
import { keysOn } from "../core/prefs.js";
import { go } from "../core/router.js";

/**
 * Importar una lista de feeds (OPML o una URL por línea): vista previa sin red → comprobación de calidad en el SERVIDOR (de 20 en 20, con las
 * protecciones SSRF) → guardar solo lo comprobado (por defecto notas A y B). `done()` recarga la tabla.
 */
export function importFeeds(done) {
  const ST_ES = { new: "Nuevo", exists: "Ya está", duplicate: "Repetido", unsafe: "No permitida" };
  const GRADE_ES = { A: "A · texto completo", B: "B · resumen", C: "C · flojo", X: "X · no sirve" };
  return dialog(
    "Importar una lista de feeds",
    (close) => {
      const box = el("div", { class: "imp" });
      const S = { items: [], results: new Map(), cancel: false, running: false };

      const stepInput = () => {
        const ta = el("textarea", {
          rows: 9,
          maxlength: 1000000,
          placeholder:
            "https://ejemplo.com/rss\nhttps://otro.com/feed.xml\n…o pega aquí el contenido de un archivo OPML",
          "aria-label": "Lista de feeds (URLs o contenido OPML)"
        });
        const file = el("input", {
          type: "file",
          accept: ".opml,.xml,.txt,text/*",
          class: "sr",
          id: "imp-file",
          "aria-label": "Elegir un archivo OPML o de texto"
        });
        file.addEventListener("change", async () => {
          const f = file.files[0];
          if (!f) return;
          if (f.size > 1000000) return toast("El archivo supera 1 MB", true);
          ta.value = await f.text();
        });
        const go = el(
          "button",
          {
            class: "on",
            onclick: async () => {
              if (!ta.value.trim()) return toast("Pega una lista o elige un archivo", true);
              go.disabled = true;
              try {
                const r = await post("/v1/admin/feeds/import/preview", { text: ta.value });
                S.items = r.items;
                S.meta = r;
                stepPreview();
              } catch (e) {
                toast(e.message, true);
                go.disabled = false;
              }
            }
          },
          "Analizar la lista"
        );
        box.replaceChildren(
          el(
            "p",
            { class: "dim" },
            "Acepta un archivo OPML (el formato estándar de los lectores RSS: Feedly, Inoreader, NetNewsWire…, con extensión .opml) o texto con una URL por línea. Antes de guardar nada se comprueba cada feed."
          ),
          ta,
          el(
            "div",
            { class: "row" },
            el(
              "label",
              {
                class: "btn",
                for: "imp-file",
                tabindex: "0",
                onkeydown: (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    file.click();
                  }
                }
              },
              "⬆ Elegir archivo OPML"
            ),
            file,
            go
          ),
          el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(false) }, "Cancelar"))
        );
        ta.focus();
      };

      const stepPreview = () => {
        const m = S.meta,
          fresh = S.items.filter((i) => i.status === "new");
        const check = el("input", { type: "checkbox", id: "imp-deep" });
        box.replaceChildren(
          ...[
            el(
              "p",
              {},
              `Formato detectado: ${m.kind === "opml" ? "OPML" : "lista de URLs"}. `,
              el("strong", {}, `${m.counts.new} nuevos`),
              ` · ${m.counts.exists} ya están · ${m.counts.duplicate} repetidos · ${m.counts.unsafe} no permitidos.`
            ),
            m.truncated
              ? el(
                  "p",
                  { class: "rv-warn" },
                  `La lista tenía más de ${m.limit} feeds: solo se analizan los primeros ${m.limit}.`
                )
              : null,
            el(
              "div",
              { class: "tbl-scroll", tabindex: "0", role: "region", "aria-label": "Vista previa de la lista" },
              el(
                "table",
                {},
                el(
                  "thead",
                  {},
                  el(
                    "tr",
                    {},
                    ["Estado", "Feed", "Carpeta"].map((h) => el("th", { scope: "col" }, h))
                  )
                ),
                el(
                  "tbody",
                  {},
                  S.items.map((i) =>
                    el(
                      "tr",
                      { title: i.reason || "" },
                      el(
                        "td",
                        {},
                        el(
                          "span",
                          { class: `tag ${i.status === "new" ? "PUBLISHED" : i.status === "unsafe" ? "FAILED" : ""}` },
                          ST_ES[i.status]
                        )
                      ),
                      el(
                        "td",
                        { class: "imp-url" },
                        i.title ? el("strong", {}, i.title) : null,
                        el("div", { class: "dim" }, i.url)
                      ),
                      el("td", { class: "dim" }, i.folder || "—")
                    )
                  )
                )
              )
            ),
            m.counts.unsafe
              ? el(
                  "p",
                  { class: "dim" },
                  "Las URL no permitidas (red interna, localhost, IP, puertos raros o con usuario y clave) no se piden nunca: es una protección del servidor."
                )
              : null,
            fresh.length
              ? el(
                  "div",
                  { class: "row" },
                  el(
                    "label",
                    { class: "row" },
                    check,
                    el(
                      "span",
                      {},
                      "Lectura profunda (también lee la noticia más reciente para comprobar que su texto es tratable; más lenta)"
                    )
                  )
                )
              : el("p", { class: "dim" }, "No hay feeds nuevos que comprobar."),
            el(
              "div",
              { class: "dlg-actions" },
              el("button", { onclick: () => stepInput() }, "← Cambiar la lista"),
              el(
                "button",
                { class: "on", disabled: fresh.length ? null : "", onclick: () => stepCheck(fresh, check.checked) },
                `Comprobar la calidad de ${fresh.length}`
              )
            )
          ].filter(Boolean)
        );
      };

      const stepCheck = async (fresh, deep) => {
        S.cancel = false;
        S.running = true;
        const status = el("p", { role: "status", "aria-live": "polite" }, "Preparando…");
        const track = el("div", { class: "track" }, el("div", { class: "bar" }));
        track.firstChild.style.width = "0%"; // CSSOM: la CSP del panel no admite el atributo style
        const stop = el(
          "button",
          {
            onclick: () => {
              S.cancel = true;
              stop.disabled = true;
            }
          },
          "Parar"
        );
        box.replaceChildren(
          el(
            "p",
            { class: "dim" },
            "Cada feed se pide desde el servidor, de uno en uno por dominio y con tiempo máximo. Puedes parar cuando quieras: lo ya comprobado se conserva."
          ),
          track,
          status,
          el("div", { class: "dlg-actions" }, stop)
        );
        const bar = track.firstChild;
        let n = 0;
        for (let i = 0; i < fresh.length && !S.cancel; i += 20) {
          const batch = fresh.slice(i, i + 20);
          status.textContent = `Comprobando ${Math.min(i + batch.length, fresh.length)} de ${fresh.length}…`;
          try {
            const r = await post("/v1/admin/feeds/import/check", {
              entries: batch.map((b) => ({ url: b.url, title: b.title, folder: b.folder })),
              deep
            });
            for (const x of r.results) S.results.set(x.url, x);
            n += r.results.length;
          } catch (e) {
            toast(e.message, true);
            break;
          }
          bar.style.width = `${Math.round((n / fresh.length) * 100)}%`;
        }
        S.running = false;
        stepResults(fresh);
      };

      const stepResults = (fresh) => {
        const rows = fresh.map((f) => ({ f, r: S.results.get(f.url) })).filter((x) => x.r);
        const by = (g) => rows.filter((x) => x.r.grade === g).length;
        const pick = new Map(rows.map((x) => [x.f.url, x.r.grade === "A" || x.r.grade === "B"]));
        const sub = el("input", { type: "checkbox", id: "imp-sub" });
        const go = el(
          "button",
          {
            class: "on",
            onclick: async () => {
              const urls = [...pick].filter(([, v]) => v).map(([u]) => u);
              if (!urls.length) return toast("No hay ningún feed marcado", true);
              go.disabled = true;
              try {
                const r = await post("/v1/admin/feeds/import/commit", {
                  urls,
                  includeC: rows.some((x) => pick.get(x.f.url) && x.r.grade === "C"),
                  subscribe: sub.checked
                });
                toast(
                  `Importados ${r.imported}${r.subscribed ? ` · suscritos ${r.subscribed}` : ""}${r.redirected ? ` · ${r.redirected} redirigen a otro sitio (sin suscribir)` : ""}${r.skipped ? ` · descartados ${r.skipped}` : ""}`
                );
                close(true);
                done?.();
              } catch (e) {
                toast(e.message, true);
                go.disabled = false;
              }
            }
          },
          "Importar los marcados"
        );
        const count = () => {
          const n = [...pick.values()].filter(Boolean).length;
          go.textContent = `Importar ${n} marcado${n === 1 ? "" : "s"}`;
        };
        count();
        box.replaceChildren(
          el(
            "p",
            {},
            `Comprobados ${rows.length} de ${fresh.length}: `,
            ["A", "B", "C", "X"].map((g) => el("span", { class: `gb g-${g}`, title: GRADE_ES[g] }, `${g} ${by(g)}`)),
            S.cancel ? " (parado)" : ""
          ),
          el(
            "div",
            { class: "tbl-scroll", tabindex: "0", role: "region", "aria-label": "Resultados de la comprobación" },
            el(
              "table",
              {},
              el(
                "thead",
                {},
                el(
                  "tr",
                  {},
                  ["", "Nota", "Feed", "Entradas", "Texto completo", "Última", "Detalle"].map((h) =>
                    el("th", { scope: "col" }, h)
                  )
                )
              ),
              el(
                "tbody",
                {},
                rows.map(({ f, r }) => {
                  const cb = el("input", {
                    type: "checkbox",
                    disabled: r.grade === "X" ? "" : null,
                    "aria-label": `Importar ${f.title || f.url}`
                  });
                  cb.checked = pick.get(f.url);
                  cb.addEventListener("change", () => {
                    pick.set(f.url, cb.checked);
                    count();
                  });
                  return el(
                    "tr",
                    {},
                    el("td", {}, cb),
                    el("td", {}, el("span", { class: `gb g-${r.grade}`, title: GRADE_ES[r.grade] }, r.grade)),
                    el(
                      "td",
                      { class: "imp-url" },
                      f.title ? el("strong", {}, f.title) : null,
                      el("div", { class: "dim" }, f.url)
                    ),
                    el("td", { class: "num" }, String(r.items)),
                    el("td", { class: "num" }, String(r.fullText)),
                    el("td", {}, r.newestDays == null ? "—" : r.newestDays === 0 ? "hoy" : `${r.newestDays} d`),
                    el(
                      "td",
                      { class: "dim" },
                      [
                        r.error ||
                          (r.text
                            ? {
                                full: "texto en el feed",
                                page: "se lee la web",
                                summary: "solo resumen",
                                none: "sin texto"
                              }[r.text]
                            : ""),
                        r.redirect ? `⚠ redirige a ${r.redirect}: no se suscribe solo` : ""
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    )
                  );
                })
              )
            )
          ),
          el(
            "p",
            { class: "dim" },
            "Por defecto se marcan las notas A y B (utilizables sin problemas). Puedes marcar también las C (flojas); las X no responden o no son un feed y no se pueden importar."
          ),
          el(
            "div",
            { class: "row" },
            el("label", { class: "row" }, sub, el("span", {}, "Suscribir los importados al flujo de n8n"))
          ),
          el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(false) }, "Cerrar sin importar"), go)
        );
      };

      stepInput();
      return box;
    },
    { wide: true }
  );
}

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
  const qs = () => {
    const u = new URLSearchParams({ grade: S.grade, sort: S.sort, dir: S.dir, page: S.page, size: S.size });
    for (const k of ["q", "group", "lang", "category", "subscribed"]) if (S[k]) u.set(k, S[k]);
    return u.toString();
  };
  const GR = { A: "Texto completo", B: "Con resumen", C: "Flojo", X: "No responde" };
  const gradeBadge = (g) => el("span", { class: `gb g-${g || "none"}`, title: g ? GR[g] : "Sin validar" }, g || "—");
  const days = (d) =>
    d == null
      ? "—"
      : d === 0
        ? "hoy"
        : d < 60
          ? `${d} d`
          : d < 700
            ? `${Math.round(d / 30)} m`
            : `${(d / 365).toFixed(1)} a`;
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
  const select = (key, label, opts) => {
    const sl = el(
      "select",
      { "aria-label": label },
      el("option", { value: "" }, label),
      opts.map(([v, t]) => el("option", { value: v }, t))
    );
    sl.value = S[key];
    sl.addEventListener("change", () => {
      S[key] = sl.value;
      S.page = 1;
      load();
    });
    return sl;
  };
  const act = async (fn, ok) => {
    try {
      const r = await fn();
      if (ok) toast(ok);
      await load();
      return r;
    } catch (e) {
      toast(e.message, true);
    }
  };
  const subscribe = (ids, action, max) =>
    act(
      () => post("/v1/admin/feeds/subscribe", { ids, action, ...(max ? { maxItems: max } : {}) }),
      action === "add" ? "Suscrito" : action === "remove" ? "Suscripción quitada" : "Guardado"
    );
  const validate = (ids) => {
    toast(`Validando ${ids.length} feed(s)…`);
    return act(() => post("/v1/admin/feeds/check", { ids, deep: true }), "Validación terminada");
  };
  let drawerOpener = null;
  const closeDrawer = () => {
    const was = S.open;
    S.open = null;
    drawer.classList.remove("on");
    drawer.setAttribute("aria-hidden", "true");
    if (was) {
      try {
        drawerOpener?.focus?.();
      } catch {
        /* ya no existe */
      }
    }
  };
  const openDrawer = (r) => {
    const first = !S.open;
    if (first) drawerOpener = document.activeElement;
    S.open = r.id;
    drawer.setAttribute("aria-hidden", "false");
    drawer.classList.add("on");
    const kv = (k, v) => el("div", { class: "kv" }, el("span", { class: "dim" }, k), el("span", {}, v));
    drawer.replaceChildren(
      el(
        "div",
        { class: "row" },
        el("h2", {}, r.title),
        el("button", { class: "ghost", "aria-label": "Cerrar", onclick: closeDrawer }, "✕")
      ),
      el(
        "div",
        { class: "row" },
        gradeBadge(r.grade),
        el("span", { class: "dim" }, r.grade ? GR[r.grade] : "Sin validar")
      ),
      el("code", { class: "fm-url" }, r.url),
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            onclick: () => {
              try {
                navigator.clipboard.writeText(r.url);
                toast("URL copiada");
              } catch {
                toast("No se pudo copiar");
              }
            }
          },
          "Copiar URL"
        ),
        el("a", { class: "btn", href: r.url, target: "_blank", rel: "noopener noreferrer" }, "Abrir")
      ),
      el(
        "div",
        { class: "fm-kvs" },
        kv("Idioma", r.lang || "?"),
        kv("País", r.country || "—"),
        kv("Categoría", r.category),
        kv("Origen", r.source),
        kv("Entradas", r.items ?? "—"),
        kv("Con texto completo", r.fullText ?? "—"),
        kv("Última entrada", days(r.newestDays)),
        kv("Texto", r.text || "—")
      ),
      el("div", { class: "dim" }, "Grupos"),
      el(
        "div",
        { class: "row" },
        r.groups.map((g) => el("span", { class: "tag" }, g))
      ),
      el(
        "div",
        { class: "row fm-actions" },
        el(
          "button",
          { class: r.subscribed ? "no" : "ok", onclick: () => subscribe([r.id], r.subscribed ? "remove" : "add") },
          r.subscribed ? "Quitar de n8n" : "Suscribir a n8n"
        ),
        el("button", { onclick: () => validate([r.id]) }, "Validar ahora")
      )
    );
    if (first) drawer.querySelector("button")?.focus();
  };
  const th = (key, label, cls) => {
    const on = S.sort === key;
    return el(
      "th",
      { class: cls || "", scope: "col", "aria-sort": on ? (S.dir === "asc" ? "ascending" : "descending") : "none" },
      el(
        "button",
        {
          class: "ghost thb",
          onclick: () => {
            if (S.sort === key) S.dir = S.dir === "asc" ? "desc" : "asc";
            else {
              S.sort = key;
              S.dir = "asc";
            }
            S.page = 1;
            load();
          }
        },
        label,
        el("span", { class: "arrow" }, on ? (S.dir === "asc" ? "▲" : "▼") : "↕")
      )
    );
  };
  const paint = () => {
    const d = S.data,
      f = d.facets;
    kpis.replaceChildren(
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
          class: `chip ${S.grade === g ? "on" : ""}`,
          "aria-pressed": String(S.grade === g),
          onclick: () => {
            S.grade = g;
            S.page = 1;
            load();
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
    max.addEventListener("change", () => subscribe([], "set_max", Number(max.value)));
    bar.replaceChildren(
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
          input
        ),
        select(
          "group",
          "País / tema",
          d.groups.map((g) => [g.name, `${g.kind === "country" ? "🌍" : "#"} ${g.name} (${g.count})`])
        ),
        select(
          "lang",
          "Idioma",
          d.langs.map((l) => [l, l])
        ),
        select(
          "category",
          "Categoría",
          d.categories.map((c) => [c, c])
        ),
        select("subscribed", "Suscripción", [
          ["1", "★ Suscritos"],
          ["0", "No suscritos"]
        ]),
        el("label", { class: "dim fm-max" }, "Noticias/feed", max),
        el("button", { onclick: () => importFeeds(() => load()) }, "⬆ Importar lista"),
        el(
          "button",
          {
            class: "ghost",
            onclick: () => {
              Object.assign(S, {
                q: "",
                grade: "usable",
                group: "",
                lang: "",
                category: "",
                subscribed: "",
                page: 1
              });
              input.value = "";
              load();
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
      allSel = pageIds.length && pageIds.every((i) => S.selected.has(i));
    const master = el("input", { type: "checkbox", "aria-label": "Seleccionar la página" });
    master.checked = !!allSel;
    master.addEventListener("change", () => {
      for (const i of pageIds) master.checked ? S.selected.add(i) : S.selected.delete(i);
      paint();
    });
    const rows = d.items.map((r) => {
      const cb = el("input", { type: "checkbox", "aria-label": `Seleccionar ${r.title}` });
      cb.checked = S.selected.has(r.id);
      cb.addEventListener("click", (e) => e.stopPropagation());
      cb.addEventListener("change", () => {
        cb.checked ? S.selected.add(r.id) : S.selected.delete(r.id);
        paintSel();
      });
      const star = el(
        "button",
        {
          class: `star ${r.subscribed ? "on" : ""}`,
          title: r.subscribed ? "Quitar de n8n" : "Suscribir a n8n",
          "aria-pressed": String(r.subscribed),
          onclick: (e) => {
            e.stopPropagation();
            subscribe([r.id], r.subscribed ? "remove" : "add");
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
          class: r.id === S.open ? "sel" : "",
          tabindex: "0",
          "aria-label": `${r.title}: abrir detalle`,
          onclick: () => openDrawer(r),
          onkeydown: (e) => {
            if (e.key === "Enter") openDrawer(r);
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
        el("td", {}, gradeBadge(r.grade)),
        el("td", {}, r.lang || "?"),
        el("td", {}, r.country || r.groups[0] || "—"),
        el("td", {}, el("span", { class: "tag" }, r.category)),
        el("td", { class: "num" }, r.items ?? "—"),
        el("td", { class: "c-text" }, r.items ? [meter, el("span", { class: "dim" }, ` ${pct}%`)] : "—"),
        el("td", { class: "num" }, days(r.newestDays))
      );
      return tr;
    });
    holder.replaceChildren(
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
                  th("subscribed", "★", "c-star"),
                  th("title", "Feed"),
                  th("grade", "Nota"),
                  th("lang", "Idioma"),
                  th("country", "País / tema"),
                  th("category", "Categoría"),
                  th("items", "Entradas", "num"),
                  th("fullText", "Texto completo"),
                  th("newestDays", "Última", "num")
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
            S.page = n;
            load();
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
    sz.value = String(S.size);
    sz.addEventListener("change", () => {
      S.size = Number(sz.value);
      S.page = 1;
      load();
    });
    pager.replaceChildren(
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
    paintSel();
  };
  const paintSel = () => {
    const n = S.selected.size;
    sel.hidden = !n;
    if (!n) return;
    const ids = [...S.selected];
    sel.replaceChildren(
      el("strong", {}, `${n} seleccionado(s)`),
      el("button", { class: "ok", onclick: () => subscribe(ids, "add").then(() => S.selected.clear()) }, "★ Suscribir"),
      el("button", { class: "no", onclick: () => subscribe(ids, "remove").then(() => S.selected.clear()) }, "Quitar"),
      el(
        "button",
        {
          disabled: n > 25 ? "" : null,
          title: n > 25 ? "Máximo 25 por validación" : "Comprueba que respondan y que su texto se pueda tratar",
          onclick: () => validate(ids)
        },
        "Validar" + (n > 25 ? " (máx. 25)" : "")
      ),
      el(
        "button",
        {
          class: "ghost",
          onclick: () => {
            S.selected.clear();
            paint();
          }
        },
        "Limpiar selección"
      )
    );
  };
  async function load() {
    holder.classList.add("busy");
    try {
      S.data = await api(`/v1/admin/feeds?${qs()}`);
      S.page = S.data.page;
      paint();
      if (S.open) {
        const r = S.data.items.find((x) => x.id === S.open);
        if (r) openDrawer(r);
      }
    } catch (e) {
      holder.replaceChildren(el("p", { class: "FAILED" }, e.message));
    } finally {
      holder.classList.remove("busy");
    }
  }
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
