import { api, post } from "../../../../core/api.js";
import { el, toast } from "../../../../core/dom.js";

// Tutorial de conceptos de bolsa (tema libre SIN contraste de fuentes): se eligen 2-3 conceptos del catálogo (hasta 4) y se crea un vídeo
// explicativo con una escena ilustrada por concepto
export const openTutorial = (TB, NV) =>
  NV.go(async () => {
    if (!NV.W.tutCat) NV.W.tutCat = await api("/v1/admin/topic/concepts");
    NV.W.tut = { sel: [] };
    NV.W.lit = null;
    NV.W.dossier = null;
    NV.W.topicv = null;
  });

export const createTutorial = (TB, NV) =>
  NV.go(async () => {
    if (!NV.W.tut || !NV.W.tut.sel.length) throw new Error("Elige al menos un concepto.");
    if (!(await NV.ensureOllama(TB.createTutorial))) return;
    const r = await post("/v1/admin/topic/tutorial", {
      concepts: NV.W.tut.sel,
      q: TB.u.value.trim(),
      ...(NV.W.tut.example ? { example: NV.W.tut.example } : {}),
      ...NV.ctxBody()
    });
    NV.W.tut = null;
    NV.W.tutCourse = null; // el plan de curso marcará este episodio como hecho la próxima vez
    await NV.startFollow(r.id);
  });

export const tutorialCard = (TB, NV) => {
  if (!NV.W.tut || !NV.W.tutCat) return null;
  const sel = NV.W.tut.sel,
    cat = NV.W.tutCat;
  const items = cat.families.flatMap((f) => f.items);
  const byId = (id) => items.find((c) => c.id === id);
  // prerrequisitos: lo que un concepto elegido da por sabido y no está en la selección (aviso con atajo, no bloquea)
  const missing = sel.flatMap((id) =>
    (byId(id)?.requires ?? [])
      .filter((r) => !sel.includes(r) && byId(r))
      .map((r) => ({ of: byId(id).label, id: r, label: byId(r).label }))
  );
  const realOk = sel.some((id) => byId(id)?.real);
  if (!realOk) NV.W.tut.example = "";
  const exSel = el(
    "select",
    { "aria-label": "Ejemplo real con velas de un valor", disabled: realOk ? null : "" },
    el("option", { value: "" }, "Sin ejemplo real (velas de ilustración)"),
    (cat.examples ?? []).map((e) => el("option", { value: e.id }, e.label))
  );
  exSel.value = NV.W.tut.example ?? "";
  exSel.addEventListener("change", () => (NV.W.tut.example = exSel.value));
  // plan de curso: episodios en orden (se carga al abrirlo); «Usar» rellena la selección con ese episodio
  const course = NV.W.tutCourse;
  const coursePanel = el(
    "details",
    {
      class: "tut-course",
      open: NV.W.tutCourseOpen ? "" : null,
      ontoggle: (ev) => {
        NV.W.tutCourseOpen = ev.target.open;
        // un repintado vuelve a crear el desplegable abierto (y dispara «toggle»): una sola petición a la vez
        if (NV.W.tutCourseOpen && !NV.W.tutCourse && !NV.W.tutCourseLoading) {
          NV.W.tutCourseLoading = true;
          NV.go(async () => {
            try {
              NV.W.tutCourse = await api("/v1/admin/topic/course");
            } finally {
              NV.W.tutCourseLoading = false;
            }
          });
        }
      }
    },
    el(
      "summary",
      {},
      "Plan de curso",
      course ? el("span", { class: "dim" }, ` · ${course.done}/${course.total} hechos`) : null
    ),
    course
      ? el(
          "ol",
          { class: "tut-eps" },
          course.episodes.map((e) =>
            el(
              "li",
              { class: e.done ? "done" : "" },
              el("span", { class: "tut-ep-t" }, e.labels.join(" · ")),
              el("span", { class: "dim" }, ` · ${e.familyLabel}, nivel ${e.level}${e.done ? " · hecho" : ""}`),
              el(
                "button",
                {
                  class: "sm",
                  "aria-label": `Usar el episodio ${e.n}: ${e.labels.join(", ")}`,
                  onclick: () => {
                    NV.W.tut.sel = [...e.ids];
                    NV.paint();
                  }
                },
                "Usar"
              )
            )
          )
        )
      : el("p", { class: "dim" }, "Cargando…")
  );
  const toggle = (id, on) => {
    NV.W.tut.sel = on ? [...sel.filter((x) => x !== id), id].slice(0, cat.maxExtended) : sel.filter((x) => x !== id);
    if (on && sel.length >= cat.maxExtended) toast(`Como máximo ${cat.maxExtended} conceptos por vídeo.`, true);
    NV.paint();
  };
  return el(
    "div",
    { class: "card", role: "group", "aria-label": "Conceptos a explicar" },
    el("h3", {}, "Tutorial de bolsa · elige los conceptos"),
    el(
      "p",
      { class: "dim" },
      `Lo ideal son 2-3 conceptos (hasta ${cat.maxExtended}). Tema libre: no se contrastan fuentes; cada concepto se dibuja como ilustración en su escena. Si escribes algo arriba, será el título del vídeo.`
    ),
    cat.families.map((f) =>
      el(
        "fieldset",
        { class: "tut-fam" },
        el("legend", {}, f.label),
        f.items.map((c) => {
          const cb = el("input", { type: "checkbox", id: `tut-${c.id}` });
          cb.checked = sel.includes(c.id);
          cb.addEventListener("change", () => toggle(c.id, cb.checked));
          return el(
            "label",
            { class: "tut-it", for: `tut-${c.id}`, title: c.def },
            cb,
            el("span", {}, c.label),
            el("span", { class: "dim" }, ` · nivel ${c.level}`)
          );
        })
      )
    ),
    sel.length > 3
      ? el("p", { class: "rv-warn", role: "status" }, "Con 4 conceptos el vídeo se alarga: funciona mejor con 2-3.")
      : null,
    missing.length
      ? el(
          "div",
          { class: "rv-warn tut-pre", role: "status" },
          el("span", {}, "Requisitos previos: "),
          missing.map((m) =>
            el(
              "span",
              { class: "tut-pre-it" },
              `«${m.of}» da por sabido «${m.label}» `,
              sel.length < cat.maxExtended
                ? el("button", { class: "sm", onclick: () => toggle(m.id, true) }, `Añadir «${m.label}»`)
                : null
            )
          ),
          el("span", { class: "dim" }, " Si tu audiencia ya lo conoce, el guion solo lo mencionará.")
        )
      : null,
    el(
      "label",
      { class: "vm-f" },
      el(
        "span",
        { class: "vm-l" },
        "Ejemplo real",
        el(
          "span",
          { class: "dim" },
          realOk
            ? " · velas diarias de verdad en los indicadores (medias, bandas, MACD, RSI, estocástico, volumen)"
            : " · solo para indicadores que se calculan de los precios"
        )
      ),
      exSel
    ),
    coursePanel,
    NV.ctxPicker({ tutorial: true }),
    el(
      "button",
      { class: "on", disabled: sel.length ? null : "", onclick: TB.createTutorial },
      sel.length ? `Crear tutorial (${sel.length})` : "Elige un concepto"
    )
  );
};
