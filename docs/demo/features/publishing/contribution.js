import { el } from "../../core/dom.js";

export const contribution = (PB) => {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const mondayOffset = (today.getUTCDay() + 6) % 7;
  const weeks = 17;
  const start = new Date(today.getTime() - (mondayOffset + (weeks - 1) * 7) * 86400000);
  const rows = [
    ["Todas las redes", null],
    ...[...new Set(PB.cal.items.map((r) => r.platform))].sort().map((p) => [p, p])
  ];
  const graph = ([label, plat]) => {
    let ok = 0,
      bad = 0;
    const cells = [];
    for (let k = 0; k < weeks * 7; k++) {
      const d = new Date(start.getTime() + k * 86400000);
      if (d > today) {
        cells.push(el("span", { class: "cg none", "aria-hidden": "true" }));
        continue;
      }
      const dk = PB.key(d);
      let o = 0,
        f = 0;
      if (plat) {
        const c = (PB.data.get(dk) || new Map()).get(plat);
        o = c?.ok || 0;
        f = c?.fail || 0;
      } else {
        const t = PB.total(dk);
        o = t.ok;
        f = t.fail;
      }
      ok += o;
      bad += f;
      cells.push(
        el("span", {
          class: `cg l${PB.lvl(o)} ${f ? "fail" : ""}`,
          "aria-hidden": "true",
          title: `${dk}: ${o} publicada${o === 1 ? "" : "s"}${f ? `, ${f} fallida${f === 1 ? "" : "s"}` : ""}`
        })
      );
    }
    return el(
      "div",
      { class: "cg-row" },
      el("strong", { class: `cg-l ${plat ? "cap" : ""}` }, label),
      el(
        "div",
        {
          class: "cg-grid",
          role: "img",
          "aria-label": `${label}: ${ok} publicadas y ${bad} fallidas en los últimos ${weeks * 7} días`
        },
        cells
      ),
      el("span", { class: "dim cg-n" }, `${ok} publicadas${bad ? ` · ${bad} fallidas` : ""}`)
    );
  };
  return el(
    "div",
    { class: "card" },
    el("h2", {}, "Aportación por red"),
    el(
      "p",
      { class: "dim" },
      `Publicaciones por día en los últimos ${weeks} semanas (de lunes a domingo, de arriba abajo). Cuanto más verde, más publicaciones; contorno rojo = hubo fallos ese día.`
    ),
    ...rows.map(graph),
    el(
      "div",
      { class: "row cg-leg", "aria-hidden": "true" },
      el("span", { class: "dim" }, "Menos"),
      [0, 1, 2, 3, 4].map((n) => el("span", { class: `cg l${n}` })),
      el("span", { class: "dim" }, "Más"),
      el("span", { class: "cg l1 fail" }),
      el("span", { class: "dim" }, "con fallos")
    )
  );
};
