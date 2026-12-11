import { post } from "../../../../core/api.js";
import { el } from "../../../../core/dom.js";

/** Deportes: resumen con datos reales. */
export function sportsMode(NV, SB) {
  // Previa (con estimación propia de probabilidades) o resumen de la jornada: el guion lo escribe el código con los datos de la fuente y la
  // persona lo revisa/edita ANTES de crear el vídeo; las escenas de datos (previa, jornada, resultados) salen del propio guion.
  const S = (NV.W.sp = NV.W.sp || { kind: "previa", league: "La Liga", brief: null, titleEdit: "" });
  const lg = el("input", {
    type: "text",
    class: "fm-search",
    maxlength: 60,
    "aria-label": "Liga o competición",
    placeholder: "La Liga, Premier League, NBA, Euroliga…"
  });
  lg.value = S.league;
  lg.addEventListener("input", () => (S.league = lg.value));
  const kinds = el(
    "div",
    { class: "fm-chips" },
    [
      ["previa", "Previa con probabilidades"],
      ["resumen", "Resumen de la jornada"]
    ].map(([k, l]) =>
      el(
        "button",
        {
          class: `chip ${S.kind === k ? "on" : ""}`,
          "aria-pressed": String(S.kind === k),
          onclick: () => {
            S.kind = k;
            S.brief = null;
            NV.paint();
          }
        },
        l
      )
    )
  );
  const propose = () =>
    NV.go(async () => {
      if (S.league.trim().length < 3) throw new Error("Escribe la liga (mínimo 3 letras).");
      S.brief = await post("/v1/admin/sports/brief", { kind: S.kind, league: S.league.trim() });
      S.titleEdit = S.brief.title;
    });
  const createSports = (ta, ti) =>
    NV.go(async () => {
      const r = await post("/v1/admin/topic/script", {
        script: ta.value,
        ...(ti.value.trim() ? { title: ti.value.trim() } : {}),
        ...NV.ctxBody(),
        context: "none"
      });
      S.brief = null;
      await NV.startFollow(r.id);
    });
  let card = null;
  if (S.brief) {
    const ta = el("textarea", {
      rows: 12,
      class: "fm-search fm-topic",
      "aria-label": "Guion propuesto (editable)"
    });
    ta.value = S.brief.script;
    const ti = el("input", {
      type: "text",
      class: "fm-search",
      maxlength: 100,
      "aria-label": "Título del vídeo"
    });
    ti.value = S.titleEdit;
    card = el(
      "div",
      { class: "card", role: "group", "aria-label": "Guion propuesto" },
      el("h3", {}, S.kind === "previa" ? "Previa · estimación propia, no son cuotas" : "Resumen de la jornada"),
      el(
        "p",
        { class: "dim" },
        `${S.brief.words} palabras · ≈ ${S.brief.seconds} s de voz. Escrito por plantillas con los datos de la fuente (sin modelo): puedes editarlo; el vídeo lo locuta tal cual. No habla de VAR, lesiones ni cuotas porque la fuente no los trae.`
      ),
      el("label", { class: "vm-f" }, el("span", { class: "vm-l" }, "Título"), ti),
      ta,
      NV.visualsPicker(),
      el("button", { class: "on", onclick: () => createSports(ta, ti) }, "Crear vídeo con este guion")
    );
  }
  SB.body = el(
    "div",
    { class: "nw-text" },
    kinds,
    el("div", { class: "row" }, lg, el("button", { class: "on", onclick: propose }, "Proponer guion")),
    el(
      "p",
      { class: "dim" },
      "Datos de ESPN y Euroliga (fuentes no oficiales). La previa es una estimación de este sistema, no una predicción fiable."
    ),
    card
  );
}
