import { el } from "../../core/dom.js";
import { tag } from "../../core/format.js";

export const calendar = (PB) => {
  const now = new Date();
  if (!PB.S.month) PB.S.month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const y = PB.S.month.getUTCFullYear(),
    m = PB.S.month.getUTCMonth();
  const first = new Date(Date.UTC(y, m, 1)),
    lead = (first.getUTCDay() + 6) % 7,
    dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(),
    todayKey = PB.key(now);
  const oldest = new Date(now.getTime() - PB.cal.days * 86400000);
  const canPrev = new Date(Date.UTC(y, m, 0)) >= oldest,
    canNext = new Date(Date.UTC(y, m + 1, 1)) <= now;
  const cells = [];
  for (let k = 0; k < lead; k++) cells.push(el("td", { class: "cal-e" }));
  for (let d = 1; d <= dim; d++) {
    const dk = PB.key(new Date(Date.UTC(y, m, d)));
    const t = PB.total(dk),
      has = t.ok + t.fail + t.other > 0,
      per = [...(PB.data.get(dk) || new Map()).entries()];
    const chips = per.slice(0, 3).map(([p, c]) =>
      el(
        "span",
        {
          class: `cal-c ${c.fail ? "fail" : c.ok ? "ok" : ""}`,
          title: `${p}: ${c.ok} publicadas, ${c.fail} fallidas, ${c.other} en curso`
        },
        `${PB.ab(p)} ${c.ok + c.fail + c.other}`
      )
    );
    cells.push(
      el(
        "td",
        { class: `cal-d ${dk === todayKey ? "today" : ""} ${PB.S.day === dk ? "sel" : ""}` },
        el(
          "button",
          {
            class: "cal-b",
            disabled: has ? null : "",
            "aria-pressed": String(PB.S.day === dk),
            "aria-label": `${d} de ${PB.MES[m]}: ${t.ok} publicadas, ${t.fail} fallidas${t.other ? `, ${t.other} en curso` : ""}`,
            onclick: () => {
              PB.S.day = PB.S.day === dk ? null : dk;
              PB.paint();
            }
          },
          el("span", { class: "cal-n" }, d),
          ...chips,
          per.length > 3 ? el("span", { class: "dim" }, `+${per.length - 3}`) : null,
          PB.genFail.get(dk)
            ? el(
                "span",
                { class: "cal-c fail", title: "Noticias que no se pudieron generar" },
                `✕ ${PB.genFail.get(dk)}`
              )
            : null
        )
      )
    );
  }
  const trs = [];
  for (let k = 0; k < cells.length; k += 7)
    trs.push(
      el(
        "tr",
        {},
        ...cells.slice(k, k + 7),
        ...Array.from({ length: Math.max(0, k + 7 - cells.length) }, () => el("td", { class: "cal-e" }))
      )
    );
  const detail = () => {
    if (!PB.S.day) return null;
    const per = [...(PB.data.get(PB.S.day) || new Map()).entries()];
    const gf = PB.genFail.get(PB.S.day) || 0;
    return el(
      "div",
      { class: "card" },
      el("h3", {}, `Actividad del ${PB.S.day}`),
      per.length || gf
        ? el(
            "ul",
            { class: "cal" },
            ...per.map(([p, c]) =>
              el(
                "li",
                {},
                el("strong", {}, p),
                ` · `,
                c.ok ? tag("PUBLISHED") : null,
                c.ok ? ` ×${c.ok} ` : "",
                c.fail ? tag("FAILED") : null,
                c.fail ? ` ×${c.fail} ` : "",
                c.other ? `en curso ×${c.other}` : ""
              )
            ),
            gf
              ? el(
                  "li",
                  {},
                  el("strong", {}, "Sin generar"),
                  " · ",
                  tag("FAILED"),
                  ` ×${gf} (noticias cuyo guion o vídeo no se pudo crear)`
                )
              : null
          )
        : el("p", { class: "dim" }, "Sin actividad.")
    );
  };
  return el(
    "div",
    {},
    el(
      "div",
      { class: "card" },
      el(
        "div",
        { class: "row cal-nav" },
        el(
          "button",
          {
            class: "ghost",
            disabled: canPrev ? null : "",
            "aria-label": "Mes anterior",
            onclick: () => {
              PB.S.month = new Date(Date.UTC(y, m - 1, 1));
              PB.S.day = null;
              PB.paint();
            }
          },
          "‹"
        ),
        el("h2", { class: "cal-h", "aria-live": "polite" }, `${PB.MES[m]} ${y}`),
        el(
          "button",
          {
            class: "ghost",
            disabled: canNext ? null : "",
            "aria-label": "Mes siguiente",
            onclick: () => {
              PB.S.month = new Date(Date.UTC(y, m + 1, 1));
              PB.S.day = null;
              PB.paint();
            }
          },
          "›"
        ),
        el(
          "span",
          { class: "dim" },
          `Datos de los últimos ${PB.cal.days} días · fechas en UTC · todavía no hay programación a futuro`
        )
      ),
      el(
        "div",
        { class: "tbl-scroll", tabindex: "0", role: "region", "aria-label": "Calendario del mes" },
        el(
          "table",
          { class: "cal-t" },
          el("caption", { class: "sr" }, `Publicaciones de ${PB.MES[m]} ${y}`),
          el(
            "thead",
            {},
            el(
              "tr",
              {},
              PB.DOW.map((x) => el("th", { scope: "col" }, x))
            )
          ),
          el("tbody", {}, trs)
        )
      )
    ),
    detail(),
    PB.contribution()
  );
};
