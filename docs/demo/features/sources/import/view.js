import { dialog, el } from "../../../core/dom.js";
import * as inputMod from "./input.js";
import * as previewMod from "./preview.js";
import * as checkMod from "./check.js";
import * as resultsMod from "./results.js";

/**
 * Importar una lista de feeds (OPML o una URL por línea): vista previa sin red → comprobación de calidad en el SERVIDOR (de 20 en 20, con las
 * protecciones SSRF) → guardar solo lo comprobado (por defecto notas A y B). `done()` recarga la tabla.
 */
export function importFeeds(done) {
  return dialog("Importar una lista de feeds", (close) => importBody(done, close), { wide: true });
}

const importBody = (done, close) => {
  const ST_ES = { new: "Nuevo", exists: "Ya está", duplicate: "Repetido", unsafe: "No permitida" };
  const GRADE_ES = { A: "A · texto completo", B: "B · resumen", C: "C · flojo", X: "X · no sirve" };
  const box = el("div", { class: "imp" });
  const S = { items: [], results: new Map(), cancel: false, running: false };

  const stepInput = () => inputMod.stepInput(IM, close);

  const stepPreview = () => previewMod.stepPreview(IM);

  const stepCheck = (fresh, deep) => checkMod.stepCheck(IM, fresh, deep);

  const stepResults = (fresh) => resultsMod.stepResults(IM, close, done, fresh);
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const IM = { S, stepPreview, box, ST_ES, stepInput, stepCheck, stepResults, GRADE_ES };

  stepInput();
  return box;
};
