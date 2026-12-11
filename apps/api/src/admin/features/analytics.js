/** Retención real y ley de potencia de la audiencia. */
import { api } from "../core/api.js";
import { el, svg, table } from "../core/dom.js";

export async function retencion() {
  const r = await api("/v1/admin/retention?days=30");
  const ins = r.insights;
  const P = (x) => (x == null ? "—" : `${Math.round(x * 100)} %`);
  const S = (x) => (x == null ? "—" : `${Number(x).toFixed(1)} s`);
  const N = (x) => (x == null ? "—" : Number(x).toLocaleString("es-ES"));
  // curva (línea) sobre las escenas del vídeo (franjas; magenta = con clip) y los 3 peores segundos (puntos rojos)
  const chart = (it) => {
    if (!it.curve || !it.durationSec) return el("span", { class: "dim" }, "sin curva");
    const W = 420,
      H = 110,
      top = 8,
      band = 10,
      ch = H - top - band - 14;
    const max = Math.max(1, ...it.curve.map((p) => p.ratio));
    const X = (at) => (at * W).toFixed(1),
      Y = (ratio) => (top + ch - (Math.min(max, ratio) / max) * ch).toFixed(1);
    const kids = [
      svg("line", { x1: 0, x2: W, y1: Y(1), y2: Y(1), class: "ret-grid" }),
      svg("line", { x1: 0, x2: W, y1: Y(0.5), y2: Y(0.5), class: "ret-grid" }),
      svg("polyline", { points: it.curve.map((p) => `${X(p.at)},${Y(p.ratio)}`).join(" "), class: "ret-line" }),
      svg("text", { x: 2, y: Number(Y(1)) - 2, class: "ret-axis" }, "100 %"),
      svg("text", { x: 2, y: Number(Y(0.5)) - 2, class: "ret-axis" }, "50 %")
    ];
    for (const sc of it.report?.scenes ?? []) {
      const x0 = (sc.start / it.durationSec) * W,
        x1 = (sc.end / it.durationSec) * W;
      kids.push(
        svg(
          "rect",
          {
            x: x0.toFixed(1),
            y: H - band - 12,
            width: Math.max(1, x1 - x0 - 1).toFixed(1),
            height: band,
            class: `ret-scene${sc.clip ? " clip" : ""}`
          },
          svg(
            "title",
            {},
            `${sc.layout}${sc.clip ? " + clip" : ""} · ${S(sc.start)}–${S(sc.end)} · pierde ${P(sc.from - sc.to)}`
          )
        )
      );
    }
    for (const l of it.report?.leaks ?? [])
      kids.push(
        svg(
          "circle",
          { cx: X((l.t + 0.5) / it.durationSec), cy: H - 4, r: 3.5, class: "ret-leak" },
          svg("title", {}, `${S(l.t)}: «${l.text}»`)
        )
      );
    return svg(
      "svg",
      { viewBox: `0 0 ${W} ${H}`, class: "ret-svg", role: "img", "aria-label": `Curva de retención de ${it.title}` },
      ...kids
    );
  };
  return el(
    "div",
    { class: "card" },
    el(
      "p",
      { class: "dim" },
      "Datos que dan las propias redes (nada estimado). YouTube y Facebook dan curva de retención; Instagram solo tiempo medio; TikTok solo contadores. El worker mide cada publicación como mucho cada 6 h durante 30 días (METRICS_INTERVAL_MIN). Hace falta conectar las cuentas con permisos de estadísticas."
    ),
    el(
      "div",
      { class: "row" },
      el("div", {}, el("strong", {}, String(r.items.length)), " publicaciones medidas"),
      el("div", {}, el("strong", {}, String(ins.videos)), " con curva"),
      el("div", {}, "Gancho medio (3 s): ", el("strong", {}, P(ins.hook3s)))
    ),
    el("h3", {}, "Conclusiones"),
    el(
      "ul",
      { class: "ret-notes" },
      ...(ins.notes.length ? ins.notes : ["Sin conclusiones todavía."]).map((n) => el("li", {}, n))
    ),
    el("h3", {}, "Ley de potencia (qué tema y qué canal traen las vistas)"),
    el("ul", { class: "ret-notes" }, ...(r.powerLaw?.notes ?? []).map((n) => el("li", {}, n))),
    ins.byLayout.length
      ? table(
          ["Escena", "Fuga relativa (1 = media)", "Escenas"],
          ins.byLayout.map((g) => [g.layout, g.rel.toFixed(2), String(g.n)]),
          "Pérdida de audiencia por tipo de escena (sin portada ni cierre)"
        )
      : null,
    el("h3", {}, "Por publicación"),
    r.items.length
      ? table(
          ["Red", "Vídeo", "Vistas", "Tiempo medio", "Gancho 3 s", "Al 95 %", "Curva", "Peor momento"],
          r.items.map((it) => [
            it.platform,
            it.url ? el("a", { href: it.url, target: "_blank", rel: "noopener noreferrer" }, it.title) : it.title,
            N(it.views),
            it.avgViewSec != null && it.durationSec ? `${S(it.avgViewSec)} de ${S(it.durationSec)}` : S(it.avgViewSec),
            P(it.report?.hook3s),
            P(it.report?.end),
            it.error ? el("span", { class: "bad" }, it.error) : chart(it),
            it.report?.leaks[0]
              ? `${S(it.report.leaks[0].t)} · «${it.report.leaks[0].text}»`
              : it.unavailable?.includes("retention")
                ? "la red no da curva"
                : "—"
          ])
        )
      : el("p", { class: "dim" }, "Aún no hay mediciones.")
  );
}
