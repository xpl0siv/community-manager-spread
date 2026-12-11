import { api, post } from "../../../core/api.js";
import { el, previewImg, toast } from "../../../core/dom.js";
import { go } from "../../../core/router.js";

export const field = (ED, label, node, hint) =>
  el(
    "label",
    { class: "vm-f" },
    el("span", { class: "vm-l" }, label, hint ? el("span", { class: "dim" }, ` · ${hint}`) : null),
    node
  );

export const input = (ED, key, max) => {
  const i = el("input", { type: "text", maxlength: max, value: ED.D[key] });
  i.addEventListener("input", () => {
    ED.D[key] = i.value;
    ED.paintBar();
  });
  return i;
};

export const iconPicker = (ED, VS, si) => {
  const q = el("input", {
    type: "search",
    placeholder: "Buscar icono (bici, ciudad, dinero…)",
    class: "vm-iq",
    autocomplete: "off"
  });
  const grid = el("div", { class: "vm-icons" });
  const show = (items) => {
    for (const i of items) ED.iconSvgs.set(i.key, i.svg);
    grid.replaceChildren(
      ...(items.length
        ? items.map((i) =>
            el(
              "button",
              {
                class: "vm-ib",
                title: i.key,
                onclick: () => {
                  if (!ED.D.scenes[si].includes(i.key) && ED.D.scenes[si].length < 5) ED.D.scenes[si].push(i.key);
                  ED.paint();
                }
              },
              VS.svgIcon(i.svg),
              el("span", {}, i.key.replace("emoji:", ""))
            )
          )
        : [el("span", { class: "dim" }, "Sin resultados")])
    );
  };
  let t;
  const run = async () => {
    try {
      show((await api(`/v1/admin/icons?q=${encodeURIComponent(q.value)}`)).items);
    } catch (e) {
      toast(e.message, true);
    }
  };
  q.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(run, 200);
  });
  run();
  return el("div", { class: "vm-picker" }, q, grid);
};

export const searchBox = (ED) => {
  const q = el("input", {
    type: "search",
    placeholder: "Buscar fondos (p. ej. city street, parlamento…)",
    value: ED.S.q || ED.D.imageQueries[0] || "",
    class: "vm-iq",
    autocomplete: "off"
  });
  const go = async () => {
    ED.S.q = q.value.trim();
    if (ED.S.q.length < 2) return;
    ED.S.results = "loading";
    ED.paint();
    try {
      const r = await post("/v1/admin/images/search", { q: ED.S.q });
      ED.S.results = r.items;
      ED.S.warn = r.warnings;
    } catch (e) {
      ED.S.results = [];
      ED.S.warn = [e.message];
    }
    ED.paint();
  };
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") go();
  });
  const res =
    ED.S.results === "loading"
      ? el(
          "div",
          { class: "fm-skel vm-skel" },
          [1, 2, 3, 4].map(() => el("div", { class: "skel" }))
        )
      : Array.isArray(ED.S.results)
        ? el(
            "div",
            { class: "vm-res" },
            ED.S.results.length
              ? ED.S.results.map((r) => {
                  const on = ED.D.pinned.some((p) => p.token === r.token || (r.src && p.src === r.src));
                  return el(
                    "button",
                    {
                      class: `vm-r ${on ? "on" : ""}`,
                      title: `${r.title || "Sin título"} — ${r.creator || "autor desconocido"} (${r.license})`,
                      onclick: () => {
                        if (on) {
                          ED.D.pinned = ED.D.pinned.filter((p) => p.token !== r.token && !(r.src && p.src === r.src));
                          ED.paint();
                        } else
                          ED.addBg({
                            src: r.src,
                            token: r.token,
                            thumb: r.thumb,
                            provider: r.provider,
                            creator: r.creator,
                            license: r.license
                          });
                      }
                    },
                    previewImg(r.thumb, { alt: "" }),
                    el("span", { class: "vm-badge" }, r.provider),
                    on ? el("span", { class: "vm-check" }, "✓") : null
                  );
                })
              : el("p", { class: "dim" }, "Sin resultados.")
          )
        : null;
  return el(
    "div",
    { class: "vm-search" },
    el(
      "span",
      { class: "vm-l" },
      "Buscar otros fondos",
      el("span", { class: "dim" }, " · Openverse y Pixabay (Enter)")
    ),
    el("div", { class: "row" }, q, el("button", { onclick: go }, "Buscar")),
    ED.S.warn.length ? el("p", { class: "dim" }, ED.S.warn.join(" · ")) : null,
    res
  );
};
