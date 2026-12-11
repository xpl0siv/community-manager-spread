import { el } from "../../../core/dom.js";
import * as photoMod from "./photos.js";
import * as newsMod from "./news-card.js";
import * as sectionMod from "./sections.js";
import * as sceneMod from "./scene-cards.js";

export const paint = (ED, VS, id) => {
  // la portada elegida es el «poster» del reproductor de la izquierda
  if (ED.CV.data) {
    ED.d.thumbnail = ED.CV.data.thumbUrl
      ? {
          url: ED.CV.data.thumbUrl,
          format: ED.CV.data.selected?.format ?? "wide",
          variant: ED.CV.data.selected?.variant ?? ""
        }
      : null;
  }
  const sceneCards = sceneMod.sceneCards(ED, VS);
  /** Fotos del último render junto al vídeo (ahorra espacio): un clic las añade a «Fondos» o, con «Cambiar» activo, sustituyen a una. */
  const lastPhotos = () => photoMod.lastPhotos(PT, ED);
  const modeBtn = (m, label) => photoMod.modeBtn(PT, ED, m, label);
  const q = el("input", {
    type: "text",
    value: ED.D.imageQueries.join(", "),
    placeholder: "city street, parlamento",
    disabled: !ED.d.editable
  });
  q.addEventListener("change", () => {
    ED.D.imageQueries = q.value
      .split(",")
      .map((x) => x.trim())
      .filter((x) => x.length >= 2)
      .slice(0, 3);
    ED.paintBar();
  });
  const ta = el("textarea", { rows: 8, maxlength: 2500, disabled: !ED.d.editable });
  ta.value = ED.D.script;
  ta.addEventListener("input", () => {
    ED.D.script = ta.value;
    counter.textContent = `${ED.words()} palabras · ≈ ${Math.round(ED.words() / 2.8)} s de voz`;
    ED.paintBar();
  });
  const counter = el("span", { class: "dim" }, `${ED.words()} palabras · ≈ ${Math.round(ED.words() / 2.8)} s de voz`);
  const sel = el(
    "select",
    { disabled: !ED.d.editable },
    ED.d.categories.map((c) => el("option", { value: c }, c))
  );
  sel.value = ED.D.category;
  sel.addEventListener("change", () => {
    ED.D.category = sel.value;
    ED.paintBar();
  });
  // paleta del vídeo (según la categoría) en pequeño junto al selector
  const sw = el("span", { class: "vm-pal", role: "img" });
  const paintSw = () => {
    const p = ED.d.palettes?.[ED.D.category];
    sw.hidden = !p;
    if (!p) return;
    sw.style.background = `linear-gradient(135deg, ${p.bg0}, ${p.bg1})`;
    sw.title = `Paleta «${p.name}»: cambia con la categoría`;
    sw.setAttribute("aria-label", `Paleta ${p.name}`);
    const dots = [el("i"), el("i")];
    dots[0].style.background = p.a;
    dots[1].style.background = p.b;
    sw.replaceChildren(...dots);
  };
  paintSw();
  sel.addEventListener("change", paintSw);
  // texto completo de la noticia, a mano para añadir datos al guion mientras se edita
  const newsCard = () => newsMod.newsCard(PT, ED);
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const PT = { ta, counter };
  const ti = ED.input("title", 100);
  ti.disabled = !ED.d.editable;
  // secciones del pintado (módulo aparte)
  const PS = { lastPhotos, ti, ta, counter, sel, sw, newsCard, sceneCards, modeBtn, q };
  VS.root.replaceChildren(
    ...[
      sectionMod.header(PS, ED, VS, id),
      ED.d.busy
        ? el(
            "div",
            { class: "card vm-busy" },
            el("span", { class: "vm-spin" }),
            VS.from && VS.from.id === id
              ? " Regenerando el vídeo… (voz + render). Puedes volver a la revisión: te lo mostrará al terminar."
              : " Regenerando el vídeo… (voz + render). Esta pantalla se actualiza sola."
          )
        : null,
      sectionMod.errorNotice(PS, ED, VS, id),
      sectionMod.reasonsNotice(PS, ED, VS, id),
      sectionMod.editorBody(PS, ED, VS, id),
      ED.bar
    ].filter((x) => x != null)
  );
  ED.paintBar();
};
