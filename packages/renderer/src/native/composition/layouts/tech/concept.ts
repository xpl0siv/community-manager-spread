import { conceptScene } from "../../../../concepts.js";
import type { SceneLayout } from "../context.js";

/** Escena «concept». */
export const sceneConcept: SceneLayout = (x) => {
  const { pal, W, H, sc, c } = x;
  {
 {
        // concepto de bolsa ilustrado (velas con sus niveles, medias o indicadores); el rótulo es el literal del texto
        const cp = sc.concept;
        if (!cp) return;
        c.add(conceptScene({ W, H, pal }, c.at(0), c.at(0) + c.d, cp));
        return;
      }
  }
};
