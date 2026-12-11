/** Textos fijos del vídeo por idioma (cierre, llamada a la acción, «siguiente»). */


/** Textos fijos del cierre (resumen → comparación → llamada a la acción). */
export const CLOSING: Record<string, { summary: string; datum: string }> = {
  es: { summary: "EN RESUMEN", datum: "Dato" },
  ca: { summary: "EN RESUM", datum: "Dada" },
  en: { summary: "IN SHORT", datum: "Figure" }
};

export const CTA: Record<string, { q: Record<string, string>; save: string }> = {
  es: {
    save: "Guárdalo · Compártelo",
    q: {
      economy: "¿Te afecta? Cuéntalo en comentarios",
      politics: "¿Qué opinas? Debátelo en comentarios",
      society: "¿Te identificas? Cuéntalo en comentarios",
      local: "¿Pasa lo mismo en tu ciudad?",
      sports: "¿Quién gana? Dilo en comentarios",
      technology: "¿Lo usarías? Cuéntalo en comentarios",
      world: "¿Qué opinas? Comenta",
      culture: "¿Lo verías? Comenta",
      science: "¿Te sorprende? Comenta",
      other: "¿Qué te parece? Comenta"
    }
  },
  ca: {
    save: "Guarda'l · Comparteix-lo",
    q: {
      economy: "T'afecta? Explica-ho als comentaris",
      politics: "Què en penses? Comenta",
      society: "T'hi identifiques? Comenta",
      local: "Passa el mateix a la teva ciutat?",
      sports: "Qui guanya? Digues-ho als comentaris",
      technology: "L'usaries? Comenta",
      world: "Què en penses? Comenta",
      culture: "El miraries? Comenta",
      science: "Et sorprèn? Comenta",
      other: "Què et sembla? Comenta"
    }
  },
  en: {
    save: "Save it · Share it",
    q: {
      economy: "Does this affect you? Tell us below",
      politics: "What do you think? Join the debate",
      society: "Can you relate? Tell us below",
      local: "Is it the same in your city?",
      sports: "Who wins? Tell us below",
      technology: "Would you use it? Tell us below",
      world: "What do you think? Comment",
      culture: "Would you watch it? Comment",
      science: "Surprised? Comment",
      other: "What do you think? Comment"
    }
  }
};

/** Etiqueta del siguiente capítulo en el cierre. */
export const NEXT_LABEL: Record<string, string> = { es: "Siguiente", ca: "Següent", en: "Next" };
