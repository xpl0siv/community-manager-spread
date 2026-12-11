import { post } from "../../../../core/api.js";
import { el } from "../../../../core/dom.js";

/** Mi propio texto. */
export function textMode(NV, SB) {
  const ti = el("input", {
      type: "text",
      maxlength: 300,
      placeholder: "Título",
      "aria-label": "Título",
      class: "fm-search",
      value: NV.W.draft.title
    }),
    ta = el("textarea", {
      rows: 9,
      "aria-label": "Texto del vídeo",
      placeholder: "Pega o escribe el texto del vídeo (mínimo 80 caracteres)…"
    }),
    lg = el("input", {
      type: "text",
      maxlength: 2,
      placeholder: "es",
      class: "fm-num",
      "aria-label": "Idioma ISO",
      value: NV.W.draft.lang
    });
  // lo escrito se conserva aunque la pantalla se repinte (un error, el aviso de Ollama…)
  ta.value = NV.W.draft.body;
  ti.addEventListener("input", () => (NV.W.draft.title = ti.value));
  ta.addEventListener("input", () => (NV.W.draft.body = ta.value));
  lg.addEventListener("input", () => (NV.W.draft.lang = lg.value));
  const submit = () =>
    NV.go(async () => {
      if (!(await NV.ensureOllama(submit))) return;
      const r = await post("/v1/admin/sources/text", {
        title: NV.W.draft.title,
        content: NV.W.draft.body,
        language: NV.W.draft.lang.trim(),
        ...NV.ctxBody()
      });
      await NV.startFollow(r.id);
    });
  SB.body = el(
    "div",
    { class: "nw-text" },
    NV.field("Título", ti),
    NV.field("Texto", ta, "el vídeo usará solo esto"),
    NV.field("Idioma", lg, "ISO de 2 letras; vacío = el de tus publicaciones"),
    NV.ctxPicker(),
    el("button", { class: "on", onclick: submit }, "Crear vídeo con este texto")
  );
}
