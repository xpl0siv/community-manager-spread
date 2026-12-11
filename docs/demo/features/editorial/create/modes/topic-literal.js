import { post } from "../../../../core/api.js";
import { el } from "../../../../core/dom.js";

export const useScript = (TB, NV) =>
  NV.go(async () => {
    const p = await post("/v1/admin/topic/script/preview", { script: TB.u.value });
    if (p.words < p.range[0] || p.words > p.range[1])
      throw new Error(`El guion debe tener entre ${p.range[0]} y ${p.range[1]} palabras (tiene ${p.words}).`);
    NV.W.lit = { ...p, tutorial: p.concepts.length > 0, titleEdit: "" };
    NV.W.tut = null;
    NV.W.dossier = null;
    NV.W.topicv = null;
  });

export const createLiteral = (TB, NV) =>
  NV.go(async () => {
    const r = await post("/v1/admin/topic/script", {
      script: TB.u.value,
      tutorial: !!NV.W.lit.tutorial,
      ...(NV.W.lit.titleEdit.trim() ? { title: NV.W.lit.titleEdit.trim() } : {}),
      ...NV.ctxBody({ tutorial: NV.W.lit.tutorial && NV.W.lit.concepts.length > 0 }),
      context: "none"
    });
    NV.W.lit = null;
    await NV.startFollow(r.id);
  });

export const literalCard = (TB, NV) => {
  const L = NV.W.lit;
  if (!L) return null;
  const ti = el("input", {
    type: "text",
    maxlength: 100,
    class: "fm-search",
    "aria-label": "Título del vídeo",
    placeholder: L.title
  });
  ti.value = L.titleEdit;
  ti.addEventListener("input", () => (L.titleEdit = ti.value));
  const tut = el("input", { type: "checkbox", id: "lit-tut" });
  tut.checked = L.tutorial;
  tut.addEventListener("change", () => {
    L.tutorial = tut.checked;
    NV.paint();
  });
  return el(
    "div",
    { class: "card", role: "group", "aria-label": "Guion completo" },
    el("h3", {}, "Guion completo · se locuta tal cual"),
    el(
      "p",
      { class: "dim" },
      `${L.words} palabras · ≈ ${L.seconds} s de voz. No pasa por el modelo: ni se reescribe ni se contrasta. Las escenas, cifras y mapas salen del propio guion.`
    ),
    NV.field("Título", ti, "vacío = la primera frase"),
    L.concepts.length
      ? el(
          "label",
          { class: "tt-chk", for: "lit-tut" },
          tut,
          el("span", {}, "Vídeo de clase"),
          el(
            "span",
            { class: "dim" },
            ` · escenas ilustradas de ${L.concepts.map((c) => c.label).join(", ")}, sin fotos de fondo`
          )
        )
      : null,
    // el contexto del canal solo guía al modelo: con un guion literal no aplica (solo quedan los fondos)
    L.tutorial && L.concepts.length > 0 ? null : NV.visualsPicker(),
    el("button", { class: "on", onclick: TB.createLiteral }, "Crear vídeo con este guion")
  );
};
