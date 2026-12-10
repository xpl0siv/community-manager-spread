import type { Pal } from "./design.js";
import type { N, Tw } from "./native.js";
import { CONCEPT_SPECS } from "./concept-specs.js";

/**
 * REGISTRO DE CONCEPTOS DE BOLSA. Cada concepto sabe: cómo se llama, a qué familia y nivel pedagógico pertenece, qué conceptos
 * presupone, una definición breve (para que el guionista la explique con palabras propias), cómo se reconoce en un texto
 * (siempre con el literal de la fuente) y cómo se dibuja: velas ILUSTRATIVAS generadas de forma determinista que cumplen la
 * definición del concepto (no son datos de mercado y la escena se rotula «ILUSTRACIÓN»).
 *
 * Rendimiento: la escena entera son ~6 nodos (un SVG con velas y panel que se revela con un barrido, un SVG de líneas, anillos y
 * textos); nada se anima vela a vela.
 */
export type ConceptFamily =
  "tendencia" | "niveles" | "figuras" | "velas" | "medias" | "osciladores" | "gestion" | "volatilidad";
export const FAMILY_LABEL: Record<ConceptFamily, string> = {
  tendencia: "Tendencia",
  niveles: "Niveles y huecos",
  figuras: "Figuras de precio",
  velas: "Velas japonesas",
  medias: "Medias y bandas",
  osciladores: "Osciladores",
  gestion: "Gestión del riesgo",
  volatilidad: "Volatilidad"
};

export interface ConceptDef {
  id: string;
  label: string;
  family: ConceptFamily;
  /** 1 (base) … 5: un vídeo ordena los conceptos de menos a más nivel. */
  level: 1 | 2 | 3 | 4 | 5;
  requires?: string[];
  /** Definición breve para el guionista (con palabras propias, sin cifras de mercado). */
  def: string;
  /** Cómo se reconoce en un texto: sobre el texto en minúsculas y sin tildes. Sin regex = solo se usa si se elige a mano. */
  rx?: RegExp;
}

const W = (s: string) => new RegExp(`(?<![a-z0-9])(?:${s})(?![a-z0-9])`);
export const CONCEPTS: ConceptDef[] = [
  // tendencia
  {
    id: "uptrend",
    label: "Tendencia alcista",
    family: "tendencia",
    level: 1,
    def: "El precio hace máximos y mínimos cada vez más altos; se traza una recta bajo los mínimos.",
    rx: W("(?:tendencia|mercado)\\s+alcista")
  },
  {
    id: "downtrend",
    label: "Tendencia bajista",
    family: "tendencia",
    level: 1,
    def: "El precio hace máximos y mínimos cada vez más bajos; se traza una recta sobre los máximos.",
    rx: W("(?:tendencia|mercado)\\s+bajista")
  },
  {
    id: "sideways",
    label: "Mercado lateral",
    family: "tendencia",
    level: 1,
    def: "El precio oscila entre un suelo y un techo sin tendencia clara; abundan las señales falsas.",
    rx: W("(?:mercado|tendencia|movimiento|rango)\\s+lateral|lateralizacion")
  },
  {
    id: "channel",
    label: "Canal de tendencia",
    family: "tendencia",
    level: 2,
    requires: ["uptrend"],
    def: "Dos rectas paralelas, una bajo los mínimos y otra sobre los máximos, encierran el movimiento del precio.",
    rx: W("canal(?:es)?\\s+(?:alcista|bajista|lateral|de\\s+tendencia)|lineas?\\s+de\\s+canal")
  },
  // niveles
  {
    id: "support",
    label: "Soporte",
    family: "niveles",
    level: 2,
    def: "Nivel de precio donde las compras han frenado varias veces las caídas.",
    rx: W("soportes?")
  },
  {
    id: "resistance",
    label: "Resistencia",
    family: "niveles",
    level: 2,
    def: "Nivel de precio donde las ventas han frenado varias veces las subidas.",
    rx: W("resistencias?")
  },
  {
    id: "breakout",
    label: "Rotura",
    family: "niveles",
    level: 3,
    requires: ["resistance"],
    def: "El precio atraviesa un soporte o una resistencia; es más fiable si lo acompaña un volumen alto.",
    rx: W("rotura|ruptura|breakout")
  },
  {
    id: "role_reversal",
    label: "Cambio de papel",
    family: "niveles",
    level: 3,
    requires: ["support", "resistance"],
    def: "Una resistencia rota se convierte en soporte (y al revés) cuando el precio vuelve a visitarla.",
    rx: W("(?:cambio|inversion)\\s+de\\s+papel")
  },
  {
    id: "retracement",
    label: "Retroceso",
    family: "niveles",
    level: 3,
    requires: ["uptrend"],
    def: "Tras un movimiento fuerte el precio suele devolver parte del recorrido (cerca de un tercio, la mitad o dos tercios) antes de seguir.",
    rx: W("retrocesos?(?:\\s+de\\s+fibonacci)?|fibonacci")
  },
  {
    id: "gap",
    label: "Gap",
    family: "niveles",
    level: 3,
    def: "Un hueco entre el cierre de una sesión y la apertura de la siguiente en el que no se ha negociado nada.",
    rx: W("gaps?|huecos?\\s+de\\s+precios?")
  },
  // figuras
  {
    id: "head_shoulders",
    label: "Cabeza y hombros",
    family: "figuras",
    level: 4,
    requires: ["uptrend", "support"],
    def: "Figura de cambio de tendencia: tres máximos, el central más alto; al romperse la línea del cuello se anticipa una caída.",
    rx: W("cabeza\\s+y\\s+hombros")
  },
  {
    id: "inv_head_shoulders",
    label: "Cabeza y hombros invertido",
    family: "figuras",
    level: 4,
    requires: ["downtrend", "resistance"],
    def: "Figura de cambio al alza: tres mínimos, el central más bajo; al romperse la línea del cuello se anticipa una subida.",
    rx: W("cabeza\\s+y\\s+hombros\\s+(?:invertido|inversa|inverso|a\\s+la\\s+inversa)")
  },
  {
    id: "double_top",
    label: "Doble techo",
    family: "figuras",
    level: 4,
    requires: ["resistance"],
    def: "El precio toca dos veces el mismo máximo y no lo supera; si pierde el valle intermedio se anticipa una caída.",
    rx: W("doble\\s+(?:techo|maximo)")
  },
  {
    id: "double_bottom",
    label: "Doble suelo",
    family: "figuras",
    level: 4,
    requires: ["support"],
    def: "El precio toca dos veces el mismo mínimo y rebota; si supera el pico intermedio se anticipa una subida.",
    rx: W("doble\\s+(?:suelo|piso|minimo)")
  },
  {
    id: "triangle_asc",
    label: "Triángulo ascendente",
    family: "figuras",
    level: 4,
    requires: ["resistance"],
    def: "Techo plano y mínimos cada vez más altos: la presión compradora aumenta y suele romper al alza.",
    rx: W("triangulo\\s+ascendente")
  },
  {
    id: "triangle_desc",
    label: "Triángulo descendente",
    family: "figuras",
    level: 4,
    requires: ["support"],
    def: "Suelo plano y máximos cada vez más bajos: la presión vendedora aumenta y suele romper a la baja.",
    rx: W("triangulo\\s+descendente")
  },
  {
    id: "triangle_sym",
    label: "Triángulo simétrico",
    family: "figuras",
    level: 4,
    def: "Máximos más bajos y mínimos más altos: el rango se estrecha hasta una rotura en cualquier dirección.",
    rx: W("triangulo(?:\\s+simetrico)?")
  },
  {
    id: "flag",
    label: "Bandera",
    family: "figuras",
    level: 4,
    requires: ["uptrend"],
    def: "Tras un impulso fuerte, una pausa inclinada contra la tendencia; al romperse el movimiento suele continuar.",
    rx: W("banderas?")
  },
  // velas
  {
    id: "hanging",
    label: "Hombre colgado",
    family: "velas",
    level: 3,
    requires: ["uptrend"],
    def: "Vela de cuerpo pequeño arriba y sombra inferior larga tras una subida; avisa de un posible cambio y exige confirmación.",
    rx: W("hombre\\s+colgado|colgado")
  },
  {
    id: "hammer",
    label: "Martillo",
    family: "velas",
    level: 3,
    requires: ["downtrend"],
    def: "Vela de cuerpo pequeño arriba y sombra inferior larga tras una bajada; sugiere que los compradores recuperan el control.",
    rx: W("martillo")
  },
  {
    id: "shooting",
    label: "Estrella fugaz",
    family: "velas",
    level: 3,
    requires: ["uptrend"],
    def: "Vela de cuerpo pequeño abajo y sombra superior larga tras una subida; el rechazo de los máximos avisa de debilidad.",
    rx: W("estrella\\s+fugaz")
  },
  {
    id: "doji",
    label: "Doji",
    family: "velas",
    level: 3,
    def: "Vela cuya apertura y cierre casi coinciden: indecisión del mercado; importa lo que ocurre en la vela siguiente.",
    rx: W("doji")
  },
  {
    id: "engulfing_bull",
    label: "Envolvente alcista",
    family: "velas",
    level: 3,
    requires: ["downtrend"],
    def: "Una vela alcista grande cubre por completo el cuerpo de la vela bajista anterior tras una caída.",
    rx: W("envolvente(?:\\s+alcista)?")
  },
  {
    id: "engulfing_bear",
    label: "Envolvente bajista",
    family: "velas",
    level: 3,
    requires: ["uptrend"],
    def: "Una vela bajista grande cubre por completo el cuerpo de la vela alcista anterior tras una subida.",
    rx: W("envolvente\\s+bajista")
  },
  {
    id: "morning_star",
    label: "Estrella de la mañana",
    family: "velas",
    level: 4,
    requires: ["downtrend"],
    def: "Tres velas: una bajista grande, una pequeña de indecisión y una alcista grande; anticipa un suelo.",
    rx: W("estrella\\s+(?:de\\s+la\\s+manana|del\\s+amanecer)")
  },
  {
    id: "evening_star",
    label: "Estrella de la tarde",
    family: "velas",
    level: 4,
    requires: ["uptrend"],
    def: "Tres velas: una alcista grande, una pequeña de indecisión y una bajista grande; anticipa un techo.",
    rx: W("estrella\\s+(?:de\\s+la\\s+tarde|del\\s+anochecer)")
  },
  {
    id: "harami",
    label: "Harami",
    family: "velas",
    level: 4,
    def: "Una vela pequeña queda dentro del cuerpo de la vela grande anterior: el impulso se detiene.",
    rx: W("harami")
  },
  {
    id: "three_soldiers",
    label: "Tres soldados",
    family: "velas",
    level: 4,
    requires: ["downtrend"],
    def: "Tres velas alcistas seguidas, cada una cerrando más alto, tras una bajada: fuerza compradora sostenida.",
    rx: W("tres\\s+soldados(?:\\s+blancos)?")
  },
  // medias y bandas
  {
    id: "ma",
    label: "Media móvil",
    family: "medias",
    level: 2,
    def: "Promedio de los últimos precios que se desplaza con cada vela y suaviza el ruido para ver la tendencia.",
    rx: W("medias?\\s+mov(?:il|iles)")
  },
  {
    id: "ema",
    label: "Media exponencial",
    family: "medias",
    level: 3,
    requires: ["ma"],
    def: "Media móvil que da más peso a los precios recientes y por eso reacciona antes que la simple.",
    rx: W("medias?\\s+exponencial(?:es)?|ema")
  },
  {
    id: "ma_cross",
    label: "Cruce de medias",
    family: "medias",
    level: 3,
    requires: ["ma"],
    def: "Cuando una media corta cruza por encima de una larga se interpreta como cambio al alza (y al revés).",
    rx: W("cruce\\s+de\\s+medias|cruce\\s+dorado|cruz\\s+dorada|cruce\\s+de\\s+la\\s+muerte|cruz\\s+de\\s+la\\s+muerte")
  },
  {
    id: "bollinger",
    label: "Bandas de Bollinger",
    family: "medias",
    level: 3,
    requires: ["ma"],
    def: "Una media móvil rodeada de dos bandas a distancia de desviaciones típicas: se abren con volatilidad y se cierran en calma.",
    rx: W("bollinger")
  },
  // osciladores
  {
    id: "macd",
    label: "MACD",
    family: "osciladores",
    level: 4,
    requires: ["ema"],
    def: "Resta de dos medias exponenciales (rápida menos lenta) con su línea de señal y un histograma; los cruces señalan cambios de impulso.",
    rx: W("macd")
  },
  {
    id: "rsi",
    label: "RSI",
    family: "osciladores",
    level: 4,
    def: "Índice de fuerza relativa entre 0 y 100: por encima de 70 se habla de sobrecompra y por debajo de 30 de sobreventa.",
    rx: W("rsi|indice\\s+de\\s+fuerza\\s+relativa")
  },
  {
    id: "stochastic",
    label: "Estocástico",
    family: "osciladores",
    level: 4,
    def: "Compara el cierre con el rango reciente: valores altos indican cierres cerca de máximos, bajos cerca de mínimos.",
    rx: W("estocastico")
  },
  // gestión
  {
    id: "stop_loss",
    label: "Stop loss",
    family: "gestion",
    level: 5,
    def: "Orden que cierra la posición si el precio llega a un nivel de pérdida fijado de antemano para limitar el riesgo.",
    rx: W("stop[\\s-]?loss|orden\\s+stop")
  },
  {
    id: "risk_reward",
    label: "Riesgo y beneficio",
    family: "gestion",
    level: 5,
    requires: ["stop_loss"],
    def: "Relación entre lo que se arriesga hasta el stop y lo que se espera ganar hasta el objetivo; conviene que el beneficio supere al riesgo.",
    rx: W("riesgo(?:\\s+y\\s+|[\\s/-]+)(?:beneficio|recompensa)|ratio\\s+riesgo")
  },
  {
    id: "volume",
    label: "Volumen",
    family: "gestion",
    level: 2,
    def: "Cantidad de títulos negociados; un movimiento acompañado de mucho volumen tiene más peso."
  },
  // volatilidad
  {
    id: "volatility",
    label: "Volatilidad",
    family: "volatilidad",
    level: 2,
    def: "Cuánto se mueve el precio: rangos grandes y cambios bruscos son volatilidad alta; velas pequeñas, calma.",
    rx: W("volatilidad")
  }
];
export const CONCEPT_BY_ID = new Map(CONCEPTS.map((c) => [c.id, c]));
export type ConceptId = string;

const strip = (s: string) => s.normalize("NFC").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");

/** Conceptos nombrados en el texto, en orden de aparición, con el literal; gana el más largo cuando uno contiene a otro («cabeza y hombros invertido» frente a «cabeza y hombros»). */
function detectWithPos(text: string, max: number): { kind: ConceptId; label: string; at: number }[] {
  const t = text.normalize("NFC");
  const flat = strip(t);
  if (flat.length !== t.length) return [];
  const hits: { kind: string; label: string; at: number; end: number }[] = [];
  for (const c of CONCEPTS) {
    if (!c.rx) continue;
    const m = c.rx.exec(flat);
    if (m)
      hits.push({
        kind: c.id,
        label: t.slice(m.index, m.index + m[0].length),
        at: m.index,
        end: m.index + m[0].length
      });
  }
  const kept = hits.filter(
    (h) => !hits.some((o) => o !== h && o.at <= h.at && o.end >= h.end && o.end - o.at > h.end - h.at)
  );
  return kept
    .sort((x, y) => x.at - y.at)
    .slice(0, max)
    .map(({ kind, label, at }) => ({ kind, label, at }));
}
/**
 * Movimientos macro (euríbor, IPC, Ibex, petróleo…) nombrados con un verbo de subida o bajada: reutilizan la ilustración de tendencia alcista/bajista de
 * los tutoriales de bolsa (la dirección sale del texto, el literal es la propia frase). NO forman parte de `detectConcepts`: solo se usan en vídeos de
 * economía, para que «el mercado sube» no convierta cualquier noticia en un tutorial.
 */
const MACRO = {
  uptrend: W(
    "(?:euribor|ipc|inflacion|ibex(?:\\s*35)?|bolsa|bolsas|mercados?|tipos(?:\\s+de\\s+interes)?|bonos?|petroleo|brent|oro|dolar|euro|bitcoin|acciones|cotizacion|prima\\s+de\\s+riesgo)\\s+(?:\\S+\\s+){0,2}(?:sube|suben|subio|subida|repunta|repuntan|escala|escalan|se\\s+dispara|se\\s+disparan|rebota|rebotan|avanza|avanzan|al\\s+alza)"
  ),
  downtrend: W(
    "(?:euribor|ipc|inflacion|ibex(?:\\s*35)?|bolsa|bolsas|mercados?|tipos(?:\\s+de\\s+interes)?|bonos?|petroleo|brent|oro|dolar|euro|bitcoin|acciones|cotizacion|prima\\s+de\\s+riesgo)\\s+(?:\\S+\\s+){0,2}(?:baja|bajan|bajo|bajada|cae|caen|cayo|caida|se\\s+desploma|se\\s+desploman|desplome|retrocede|retroceden|cede|ceden|pierde|pierden|a\\s+la\\s+baja)"
  )
} as const;
export function detectMacroMoves(text: string, max = 2): { kind: ConceptId; label: string }[] {
  const t = text.normalize("NFC");
  const flat = strip(t);
  if (flat.length !== t.length) return [];
  const hits: { kind: ConceptId; label: string; at: number }[] = [];
  for (const kind of ["uptrend", "downtrend"] as const) {
    const m = MACRO[kind].exec(flat);
    if (m) hits.push({ kind, label: t.slice(m.index, m.index + m[0].length), at: m.index });
  }
  return hits
    .sort((a, b) => a.at - b.at)
    .slice(0, max)
    .map(({ kind, label }) => ({ kind, label }));
}

export function detectConcepts(text: string, max = 3): { kind: ConceptId; label: string }[] {
  return detectWithPos(text, max).map(({ kind, label }) => ({ kind, label }));
}
/** Compatibilidad: el primer concepto nombrado. */
export const detectCandleConcepts = detectConcepts;
export const detectCandlePattern = (text: string) => detectConcepts(text, 1)[0];

/**
 * Qué conceptos lleva un vídeo. Si la persona los eligió (ids válidos), esos (hasta 4), ordenados de menos a más nivel y con el literal
 * del texto si aparece (si no, el nombre del catálogo); si no, los que nombre el texto (hasta 3, en orden de aparición).
 */
export function selectConcepts(text: string, chosen?: string[]): { kind: ConceptId; label: string }[] {
  const ids = [...new Set((chosen ?? []).filter((id) => CONCEPT_BY_ID.has(id)))].slice(0, 4);
  if (!ids.length) return detectConcepts(text, 3);
  // las escenas siguen el orden en que la voz los nombra; los que no aparecen en el texto van al final, de menos a más nivel
  const found = new Map(detectWithPos(text, 40).map((d) => [d.kind, d]));
  return ids
    .map((id, k) => ({ id, k, c: CONCEPT_BY_ID.get(id)!, f: found.get(id) }))
    .sort((a, b) => (a.f && b.f ? a.f.at - b.f.at : a.f ? -1 : b.f ? 1 : a.c.level - b.c.level || a.k - b.k))
    .map(({ id, c, f }) => ({ kind: id, label: f?.label ?? c.label }));
}

/** Texto para el guionista: qué conceptos explicar, con su definición; sin cifras de mercado. */
export function conceptBrief(ids: string[]): string {
  const defs = ids.map((id) => CONCEPT_BY_ID.get(id)).filter((c): c is ConceptDef => !!c);
  return defs.map((c) => `- ${c.label}: ${c.def}`).join("\n");
}
/** Como `conceptBrief`, más la ficha didáctica de cada concepto (analogía, cómo se ve, cómo se lee, cuándo falla y regla): el «spec» que amplía la petición. */
export function conceptBriefFull(ids: string[]): string {
  const defs = ids.map((id) => CONCEPT_BY_ID.get(id)).filter((c): c is ConceptDef => !!c);
  return defs
    .map((c) => {
      const f = CONCEPT_SPECS[c.id];
      return [
        `- ${c.label} [${c.id}]: ${c.def}`,
        ...(f
          ? [
              `  · Analogía: ${f.analogy}`,
              `  · Cómo se ve: ${f.see}`,
              `  · Cómo se lee: ${f.read}`,
              `  · Cuándo falla: ${f.fail}`,
              `  · Regla práctica: ${f.tip}`
            ]
          : []),
        `  · En pantalla (habla solo de esto, en este orden): ${conceptScreen(c.id)}`
      ].join("\n");
    })
    .join("\n");
}

export const TUTORIAL_MARK = "TUTORIAL DE BOLSA";
/** Título del vídeo de un tutorial: una sola idea → «Qué es …»; varias → «… explicado fácil». */
export function tutorialTitle(ids: string[]): string {
  const labels = ids
    .filter((id) => CONCEPT_BY_ID.has(id))
    .sort((a, b) => CONCEPT_BY_ID.get(a)!.level - CONCEPT_BY_ID.get(b)!.level)
    .map((id) => CONCEPT_BY_ID.get(id)!.label);
  if (labels.length === 1) return `Qué es ${labels[0]}`.slice(0, 100);
  return `${labels.slice(0, -1).join(", ")} y ${labels.at(-1)}: explicado fácil`.slice(0, 100);
}
/**
 * Texto base de un vídeo tutorial (tema libre SIN contraste de fuentes): el guionista recibe qué conceptos explicar (de menos a más nivel),
 * su definición y las reglas. Lleva una línea `CONCEPTOS_IDS:` que lee el worker para dibujar las escenas del registro.
 */
export function tutorialContent(ids: string[], extra?: string, example?: { id: string; name: string }): string {
  const valid = [...new Set(ids.filter((id) => CONCEPT_BY_ID.has(id)))].slice(0, 4);
  const sorted = [...valid].sort((a, b) => CONCEPT_BY_ID.get(a)!.level - CONCEPT_BY_ID.get(b)!.level);
  const e = (extra ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  return [
    `${TUTORIAL_MARK} (tema libre, sin contraste de fuentes: es una explicación didáctica, no una noticia).`,
    `CONCEPTOS_IDS: ${valid.join(",")}`,
    "OBJETIVO: explica con palabras sencillas, para quien empieza, los conceptos siguientes y en este orden. Di el nombre exacto de cada concepto (tal como figura abajo) justo cuando empieces a explicarlo.",
    "CONCEPTOS:",
    conceptBriefFull(sorted),
    "REGLAS: no inventes precios, cifras de mercado ni fechas; no recomiendes comprar ni vender; explica cómo se lee, cuándo falla (señales falsas, confirmar con otras herramientas) y termina con una pregunta a la audiencia.",
    e ? `TEMA ADICIONAL (libre): ${e}` : "",
    // ejemplo real: el vídeo enseña las velas de verdad de un valor; el guion NO describe lo que muestran (no las ve: no se inventa nada)
    example
      ? `EJEMPLO_REAL: ${example.id}\nEJEMPLO REAL: el vídeo mostrará velas reales de ${example.name.replace(/\s+/g, " ").slice(0, 60)} con los indicadores; puedes decir «lo vemos con datos reales de ${example.name.replace(/\s+/g, " ").slice(0, 60)}», pero no describas precios, subidas ni señales de ese gráfico.`
      : "",
    prereqNote(valid)
  ]
    .filter(Boolean)
    .join("\n");
}
/** Ids de conceptos de un texto base de tutorial (vacío si no lo es). */
export function parseTutorial(content: string): { ids: string[]; example?: string } | undefined {
  if (!content.includes(TUTORIAL_MARK)) return undefined;
  const m = /^CONCEPTOS_IDS:\s*([a-z_,\s]*)$/m.exec(content);
  const ids = (m?.[1] ?? "")
    .split(/[\s,]+/)
    .filter((id) => CONCEPT_BY_ID.has(id))
    .slice(0, 4);
  const ex = /^EJEMPLO_REAL:\s*([A-Za-z0-9_.^=-]{1,40})$/m.exec(content)?.[1];
  return ex ? { ids, example: ex } : { ids };
}

/** Requisitos previos que faltan en una selección: lo que cada concepto da por sabido y no se ha elegido (directos, sin repetir). */
export function missingPrereqs(
  ids: string[]
): { id: string; label: string; missing: { id: string; label: string }[] }[] {
  const chosen = new Set(ids);
  return ids.flatMap((id) => {
    const c = CONCEPT_BY_ID.get(id);
    const miss = (c?.requires ?? []).filter((r) => !chosen.has(r) && CONCEPT_BY_ID.has(r));
    return c && miss.length
      ? [{ id, label: c.label, missing: miss.map((r) => ({ id: r, label: CONCEPT_BY_ID.get(r)!.label })) }]
      : [];
  });
}
/** Línea para el guionista: lo que se da por sabido (se menciona en una frase, no se explica). */
function prereqNote(ids: string[]): string {
  const miss = [...new Set(missingPrereqs(ids).flatMap((m) => m.missing.map((x) => x.label)))];
  return miss.length
    ? `SE DA POR SABIDO (de otro vídeo; menciónalo en una frase si hace falta, sin explicarlo): ${miss.join(", ")}.`
    : "";
}

/**
 * Plan de curso (serie de vídeos): todos los conceptos del catálogo en episodios de hasta 3, de menos a más nivel y agrupados por familia.
 * Cada episodio solo da por sabido lo de episodios ANTERIORES (o lo explica antes dentro del mismo). Determinista: sin modelo.
 */
export function coursePlan(
  max = 3
): { n: number; level: number; family: ConceptFamily; ids: string[]; title: string }[] {
  const famOrder = Object.keys(FAMILY_LABEL) as ConceptFamily[];
  const out: { n: number; level: number; family: ConceptFamily; ids: string[]; title: string }[] = [];
  const done = new Set<string>();
  const levels = [...new Set(CONCEPTS.map((c) => c.level))].sort((a, b) => a - b);
  for (const lv of levels)
    for (const fam of famOrder) {
      // dentro del grupo, primero lo que otros del grupo necesitan (orden topológico estable)
      let pend = CONCEPTS.filter((c) => c.level === lv && c.family === fam);
      const ordered: ConceptDef[] = [];
      while (pend.length) {
        const ready = pend.filter((c) =>
          (c.requires ?? []).every(
            (r) => done.has(r) || ordered.some((o) => o.id === r) || !pend.some((p) => p.id === r)
          )
        );
        const next = ready.length ? ready : pend; // un ciclo (no debería haberlo) no bloquea el plan
        ordered.push(next[0]!);
        pend = pend.filter((p) => p !== next[0]);
      }
      for (let k = 0; k < ordered.length; k += max) {
        const ids = ordered.slice(k, k + max).map((c) => c.id);
        out.push({ n: out.length + 1, level: lv, family: fam, ids, title: tutorialTitle(ids) });
      }
      ordered.forEach((c) => done.add(c.id));
    }
  return out;
}

// ───────────────────────── matemática de indicadores (sobre las velas ilustrativas) ─────────────────────────
export interface Candle {
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}
/** Media móvil exponencial (semilla: el primer valor). */
export function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  values.forEach((v, i) => out.push(i === 0 ? v : v * k + out[i - 1]! * (1 - k)));
  return out;
}
/** Media móvil simple; undefined hasta tener `period` valores. */
export function sma(values: number[], period: number): (number | undefined)[] {
  return values.map((_, i) =>
    i + 1 < period ? undefined : values.slice(i + 1 - period, i + 1).reduce((a, b) => a + b, 0) / period
  );
}
/** MACD estándar: línea = EMA(12) − EMA(26); señal = EMA(9) de la línea; histograma = línea − señal. */
export function macdSeries(closes: number[], fast = 12, slow = 26, sig = 9) {
  const f = ema(closes, fast),
    sl = ema(closes, slow);
  const line = f.map((v, i) => v - sl[i]!);
  const signal = ema(line, sig);
  return { line, signal, hist: line.map((v, i) => v - signal[i]!) };
}
/** Primer cruce alcista de la línea sobre la señal (tras la fase de calentamiento), o -1. */
export function bullishCross(line: number[], signal: number[], from = 15): number {
  for (let i = Math.max(1, from); i < line.length; i++)
    if (line[i - 1]! <= signal[i - 1]! && line[i]! > signal[i]!) return i;
  return -1;
}
/** RSI de Wilder (período 14 por defecto); undefined hasta tener datos. */
export function rsiSeries(closes: number[], period = 14): (number | undefined)[] {
  const out: (number | undefined)[] = closes.map(() => undefined);
  if (closes.length <= period) return out;
  let g = 0,
    l = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) g += d;
    else l -= d;
  }
  g /= period;
  l /= period;
  const val = () => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
  out[period] = val();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    g = (g * (period - 1) + Math.max(d, 0)) / period;
    l = (l * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = val();
  }
  return out;
}
/** Estocástico: %K sobre `period` velas y %D = media simple de 3 de %K. */
export function stochSeries(cs: Candle[], period = 14) {
  const k = cs.map((c, i) => {
    if (i + 1 < period) return undefined;
    const w = cs.slice(i + 1 - period, i + 1);
    const hi = Math.max(...w.map((x) => x.h)),
      lo = Math.min(...w.map((x) => x.l));
    return hi === lo ? 50 : ((c.c - lo) / (hi - lo)) * 100;
  });
  const d = k.map((_, i) => {
    const w = k.slice(Math.max(0, i - 2), i + 1);
    return w.length === 3 && w.every((x) => x !== undefined)
      ? (w as number[]).reduce((a, b) => a + b, 0) / 3
      : undefined;
  });
  return { k, d };
}
/** Bandas de Bollinger: media de `period` ± `mult` desviaciones típicas (poblacionales). */
export function bollinger(closes: number[], period = 20, mult = 2) {
  const mid = sma(closes, period);
  const sd = closes.map((_, i) => {
    if (i + 1 < period) return undefined;
    const w = closes.slice(i + 1 - period, i + 1),
      m = mid[i]!;
    return Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / period);
  });
  return {
    mid,
    upper: mid.map((m, i) => (m === undefined ? undefined : m + mult * sd[i]!)),
    lower: mid.map((m, i) => (m === undefined ? undefined : m - mult * sd[i]!))
  };
}

// ───────────────────────── formas ─────────────────────────
export interface Seg {
  i0: number;
  p0: number;
  i1: number;
  p1: number;
  dashed?: boolean;
}
export interface Series {
  pts: (number | undefined)[];
  color: "a" | "c" | "dim";
  dashed?: boolean;
}
export interface Zone {
  i0: number;
  i1: number;
  p0: number;
  p1: number;
  color: "good" | "bad" | "a";
}
export type PanelKind = "volume" | "macd" | "rsi" | "stoch";
export interface ConceptShape {
  candles: Candle[];
  /** Rangos de velas [desde, hasta] que se rodean con un anillo (la vela o las velas clave). */
  rings: [number, number][];
  hlines: number[];
  segs: Seg[];
  series: Series[];
  zones: Zone[];
  panel: PanelKind;
  /** Vela del panel inferior donde se marca el cruce o el extremo (−1 = ninguna). */
  panelMark: number;
  /** Compatibilidad con las pruebas anteriores. */
  at: number;
  trend?: [number, number, number, number];
  ma?: boolean;
  macd?: boolean;
  /** Velas reales (ejemplo real): el margen de precios es proporcional y el rótulo dice de dónde salen. */
  real?: boolean;
  /** Puntos donde el precio toca la recta (tendencias/canales): se marcan cuando la voz habla de «toques» o «mínimos». */
  touches?: { i: number; p: number }[];
  /** Máximos y mínimos alternos (la «escalera» de una tendencia): se unen cuando la voz los define. */
  swings?: { i: number; p: number }[];
  /** Series del panel ya calculadas con el histórico completo (ejemplo real); si faltan, se calculan de las velas dibujadas. */
  pre?: {
    macd?: { line: number[]; signal: number[]; hist: number[] };
    rsi?: (number | undefined)[];
    stoch?: { k: (number | undefined)[]; d: (number | undefined)[] };
  };
}

const rng = (seed: number) => {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
};
const r2 = (x: number) => +x.toFixed(2);
const empty = (candles: Candle[]): ConceptShape => ({
  candles,
  rings: [],
  hlines: [],
  segs: [],
  series: [],
  zones: [],
  panel: "volume",
  panelMark: -1,
  at: -1
});

/** Velas que siguen una poligonal de cierres (waypoints [índice, precio]) con ruido; cada vela abre donde cerró la anterior. */
function fromPath(wp: [number, number][], n: number, rnd: () => number, noise = 1.6, wick = 1.2): Candle[] {
  const closes: number[] = [];
  for (let i = 0; i < n; i++) {
    let k = 0;
    while (k < wp.length - 2 && wp[k + 1]![0] < i) k++;
    const [i0, p0] = wp[k]!,
      [i1, p1] = wp[k + 1]!;
    const t = i1 === i0 ? 1 : Math.min(1, Math.max(0, (i - i0) / (i1 - i0)));
    closes.push(p0 + (p1 - p0) * t + (rnd() - 0.5) * noise);
  }
  return closesToCandles(closes, rnd, wick);
}
function closesToCandles(closes: number[], rnd: () => number, wick = 1.2, first = closes[0]!): Candle[] {
  return closes.map((c, i) => {
    const o = i === 0 ? first : closes[i - 1]!;
    return {
      o: r2(o),
      c: r2(c),
      h: r2(Math.max(o, c) + rnd() * wick),
      l: r2(Math.min(o, c) - rnd() * wick),
      v: r2(26 + rnd() * 22)
    };
  });
}
const cd = (o: number, c: number, h: number, l: number, v: number): Candle => ({
  o: r2(o),
  c: r2(c),
  h: r2(h),
  l: r2(l),
  v: r2(v)
});

/** Refleja una forma sobre el precio medio (alcista ↔ bajista): una sola definición sirve para las dos direcciones. */
export function mirrorShape(s: ConceptShape): ConceptShape {
  const all = s.candles.flatMap((c) => [c.h, c.l]);
  const mid = (Math.max(...all) + Math.min(...all)) / 2;
  const m = (p: number) => r2(2 * mid - p);
  return {
    ...s,
    candles: s.candles.map((c) => ({ ...c, o: m(c.o), c: m(c.c), h: m(c.l), l: m(c.h) })),
    hlines: s.hlines.map(m),
    segs: s.segs.map((g) => ({ ...g, p0: m(g.p0), p1: m(g.p1) })),
    zones: s.zones.map((z) => ({
      ...z,
      p0: m(z.p1),
      p1: m(z.p0),
      color: z.color === "good" ? "bad" : z.color === "bad" ? "good" : z.color
    })),
    series: s.series.map((x) => ({ ...x, pts: x.pts.map((p) => (p === undefined ? undefined : m(p))) })),
    trend: s.trend ? [s.trend[0], m(s.trend[1]), s.trend[2], m(s.trend[3])] : undefined,
    touches: s.touches?.map((x) => ({ i: x.i, p: m(x.p) })),
    swings: s.swings?.map((x) => ({ i: x.i, p: m(x.p) }))
  };
}

/** Velas ILUSTRATIVAS (no son datos de mercado) que cumplen la definición del concepto. Determinista por (concepto, semilla). */
export function patternCandles(kind: string, n = defaultN(kind), seed = 11): ConceptShape {
  const rnd = rng(seed);
  const walk = (count: number, drift: number, noise = 3.2, start = 100, wick = 1.6) => {
    const closes: number[] = [];
    let p = start;
    for (let i = 0; i < count; i++) {
      p += drift + (rnd() - 0.5) * noise;
      closes.push(p);
    }
    return closesToCandles(closes, rnd, wick, start);
  };
  const last = (cs: Candle[]) => cs[cs.length - 1]!.c;
  switch (kind) {
    case "hanging":
    case "hammer":
    case "shooting":
    case "doji": {
      const at = n - 6,
        up = kind !== "hammer";
      const cs = walk(at, up ? 1.1 : -1.1, 3.2, up ? 100 : 140);
      const o = last(cs),
        v = (26 + rnd() * 22) * 2.4;
      cs.push(
        kind === "doji"
          ? cd(o, o + (rnd() - 0.5) * 0.25, o + 3.4, o - 3.4, v)
          : kind === "shooting"
            ? cd(o, o + 0.35, o + 5.55, o - 0.2, v)
            : cd(o, o + (kind === "hammer" ? 0.5 : 0.35), o + 0.7, o - 5.4, v)
      );
      const dir = kind === "hammer" ? 1 : -1;
      for (let k = 1; k <= n - at - 1; k++) {
        const oo = last(cs),
          c = oo + dir * (k === 1 ? 2.6 : 1.5) + (rnd() - 0.5) * 2.2;
        cs.push(
          cd(
            oo,
            c,
            Math.max(oo, c) + rnd() * 1.4,
            Math.min(oo, c) - rnd() * 1.4,
            (26 + rnd() * 22) * (k === 1 ? 1.6 : 1.1)
          )
        );
      }
      return { ...empty(cs), rings: [[at, at]], at };
    }
    case "uptrend":
    case "downtrend": {
      // escalera de máximos y mínimos crecientes cuyos MÍNIMOS tocan la recta en 4 puntos (la regla dice «al menos tres»: con dos no se
      // confirma nada); entre toque y toque el precio sube y retrocede sin cruzar la recta. La bajista es el reflejo exacto.
      const L = (i: number) => 100 + 1.45 * i;
      const T = [2, 10, 18, 25].filter((i) => i < n - 1);
      const wp: [number, number][] = [[0, L(0) + 5]];
      T.forEach((ti, k) => {
        wp.push([ti, L(ti) + 1.6]);
        const nx = T[k + 1] ?? n - 1;
        wp.push([Math.round((ti + nx) / 2), L((ti + nx) / 2) + 9]);
      });
      wp.push([n - 1, L(n - 1) + 6]);
      const cs = fromPath(wp, n, rnd, 1.4, 1.0).map((c, i) => {
        const floor = L(i) + 0.35; // nada perfora la recta
        const l = T.includes(i) ? r2(L(i)) : r2(Math.max(c.l, floor));
        const o = Math.max(c.o, l + 0.2),
          cl = Math.max(c.c, l + 0.2);
        return { ...c, o: r2(o), c: r2(cl), l, h: r2(Math.max(c.h, o, cl) + 0.1) };
      });
      const s = empty(cs);
      s.segs = [{ i0: T[0]!, p0: L(T[0]!), i1: n - 1, p1: L(n - 1) }];
      s.trend = [T[0]!, L(T[0]!), T[T.length - 1]!, L(T[T.length - 1]!)];
      s.touches = T.map((i) => ({ i, p: L(i) }));
      // escalera: mínimo (toque) → máximo del tramo → siguiente mínimo… (máximos y mínimos cada vez más altos)
      s.swings = T.flatMap((ti, k) => {
        const nx = T[k + 1];
        if (nx === undefined) return [{ i: ti, p: cs[ti]!.l }];
        let hi = ti;
        for (let j = ti; j <= nx; j++) if (cs[j]!.h > cs[hi]!.h) hi = j;
        return [
          { i: ti, p: cs[ti]!.l },
          { i: hi, p: cs[hi]!.h }
        ];
      });
      return kind === "uptrend" ? s : mirrorShape(s);
    }
    case "sideways": {
      const closes = Array.from({ length: n }, (_, i) => 106 + 4.5 * Math.sin(i * 0.75) + (rnd() - 0.5) * 2);
      const cs = closesToCandles(closes, rnd, 1.0);
      const s = empty(cs);
      s.hlines = [r2(Math.max(...cs.map((c) => c.h)) - 0.4), r2(Math.min(...cs.map((c) => c.l)) + 0.4)];
      return s;
    }
    case "channel": {
      const base = (i: number) => 100 + 1.25 * i;
      const closes = Array.from({ length: n }, (_, i) => base(i) + 3.2 * Math.sin(i * 0.9) + (rnd() - 0.5) * 1.2);
      const s = empty(closesToCandles(closes, rnd, 0.8));
      s.segs = [
        { i0: 0, p0: base(0) - 5.5, i1: n - 1, p1: base(n - 1) - 5.5 },
        { i0: 0, p0: base(0) + 5.5, i1: n - 1, p1: base(n - 1) + 5.5 }
      ];
      return s;
    }
    case "support":
    case "resistance": {
      let p = 106;
      const cs: Candle[] = [];
      for (let i = 0; i < n; i++) {
        const c = 106 + 7 * Math.sin(i * 0.85 + (kind === "support" ? 0 : 1.6)) + (rnd() - 0.5) * 2;
        cs.push(cd(p, c, Math.max(p, c) + rnd() * 1.1, Math.min(p, c) - rnd() * 1.1, 26 + rnd() * 22));
        p = c;
      }
      const s = empty(cs);
      s.hlines = [
        r2(kind === "support" ? Math.min(...cs.map((c) => c.l)) + 0.6 : Math.max(...cs.map((c) => c.h)) - 0.6)
      ];
      return s;
    }
    case "volume": {
      // movimiento con volumen alto frente a la calma: barras bajas en el rango y una barra enorme en la rotura, que además se rodea en el panel
      const b = patternCandles("breakout", n, seed);
      const at = b.at;
      const cs = b.candles.map((c, i) => ({
        ...c,
        v: r2(i === at ? 100 : i > at ? 38 + (i % 3) * 6 : 12 + (i % 5) * 3)
      }));
      return { ...b, candles: cs, rings: [[at, at]], panelMark: at };
    }
    case "breakout": {
      const at = n - 7;
      const cs: Candle[] = [];
      let p = 104;
      for (let i = 0; i < at; i++) {
        const c = Math.min(104 + 5 * Math.sin(i * 0.8) + (rnd() - 0.5) * 1.6, 109.2);
        cs.push(cd(p, c, Math.max(p, c) + rnd(), Math.min(p, c) - rnd(), 26 + rnd() * 22));
        p = c;
      }
      const res = Math.max(...cs.map((c) => c.h)) + 0.4;
      cs.push(cd(p, res + 6.5, res + 7.1, p - 0.6, (26 + rnd() * 22) * 3));
      for (let k = 0; k < n - at - 1; k++) {
        const o = last(cs),
          c = o + 1.3 + (rnd() - 0.4) * 2;
        cs.push(cd(o, c, Math.max(o, c) + rnd() * 1.2, Math.min(o, c) - rnd() * 1.2, (26 + rnd() * 22) * 1.4));
      }
      return { ...empty(cs), hlines: [r2(res)], rings: [[at, at]], at };
    }
    case "role_reversal": {
      const R = 110;
      const cs = fromPath(
        [
          [0, 100],
          [4, 109],
          [8, 101],
          [12, 109.4],
          [16, 102],
          [19, 118],
          [23, 110.6],
          [27, 123]
        ],
        28,
        rnd,
        1.4,
        1.0
      );
      return { ...empty(cs), hlines: [R], rings: [[23, 23]], at: 23 };
    }
    case "retracement": {
      const hi = 130,
        lo = 100,
        d = hi - lo;
      const cs = fromPath(
        [
          [0, lo],
          [12, hi],
          [19, hi - 0.5 * d],
          [27, hi + 3]
        ],
        28,
        rnd,
        1.6,
        1.2
      );
      const s = empty(cs);
      s.hlines = [hi - 0.382 * d, hi - 0.5 * d, hi - 0.618 * d].map(r2);
      s.zones = [{ i0: 12, i1: 27, p0: r2(hi - 0.618 * d), p1: r2(hi - 0.382 * d), color: "a" }];
      s.rings = [[19, 19]];
      s.at = 19;
      return s;
    }
    case "gap": {
      const at = n - 9;
      const cs = walk(at, 1.0, 3);
      const prev = cs[at - 1]!;
      const o = prev.h + 5;
      cs.push(cd(o, o + 2.2, o + 2.8, o - 0.2, (26 + rnd() * 22) * 2.2));
      for (let k = 0; k < n - at - 1; k++) {
        const oo = last(cs),
          c = oo + 1.0 + (rnd() - 0.45) * 2.4;
        cs.push(cd(oo, c, Math.max(oo, c) + rnd() * 1.2, Math.min(oo, c) - rnd() * 1.2, 26 + rnd() * 22));
      }
      return { ...empty(cs), rings: [[at - 1, at]], at };
    }
    case "volatility": {
      let p = 110;
      const cs: Candle[] = [];
      for (let i = 0; i < n; i++) {
        const wild = i < n / 2;
        const c = p + (rnd() - 0.5) * (wild ? 15 : 2.2);
        const w = wild ? 5 : 0.8;
        cs.push(
          cd(p, c, Math.max(p, c) + rnd() * w, Math.min(p, c) - rnd() * w, wild ? 40 + rnd() * 30 : 18 + rnd() * 10)
        );
        p = c;
      }
      return empty(cs);
    }
    case "head_shoulders": {
      const cs = fromPath(
        [
          [0, 100],
          [5, 115],
          [9, 106],
          [14, 126],
          [19, 107],
          [23, 116],
          [27, 106],
          [33, 92]
        ],
        34,
        rnd,
        1.2,
        1.1
      );
      const s = empty(cs);
      s.segs = [{ i0: 9, p0: 106, i1: 31, p1: 107.4 }];
      s.rings = [
        [5, 5],
        [14, 14],
        [23, 23]
      ];
      return s;
    }
    case "inv_head_shoulders":
      return { ...mirrorShape(patternCandles("head_shoulders", n, seed)) };
    case "double_top": {
      const cs = fromPath(
        [
          [0, 100],
          [6, 120],
          [11, 108],
          [16, 120.5],
          [20, 107],
          [29, 95]
        ],
        30,
        rnd,
        1.2,
        1.0
      );
      const s = empty(cs);
      s.hlines = [108];
      s.rings = [
        [6, 6],
        [16, 16]
      ];
      return s;
    }
    case "double_bottom":
      return mirrorShape(patternCandles("double_top", n, seed));
    case "triangle_sym": {
      const closes = Array.from({ length: n }, (_, i) => {
        const prog = Math.min(1, i / 27);
        const mid = 110 - prog * 1,
          amp = 15 * (1 - prog) + 1.5;
        return i >= 28 ? 110 + (i - 27) * 3.4 : mid + amp * Math.sin(i * 0.95) * 0.85;
      });
      const s = empty(closesToCandles(closes, rnd, 1.0));
      s.segs = [
        { i0: 0, p0: 126, i1: 27, p1: 111 },
        { i0: 0, p0: 94, i1: 27, p1: 108.5 }
      ];
      s.rings = [[28, 29]];
      return s;
    }
    case "triangle_asc": {
      const top = 120;
      const low = (i: number) => 100 + (i / 26) * 17;
      const closes = Array.from({ length: n }, (_, i) =>
        i >= 27 ? top + (i - 26) * 3.2 : low(i) + (top - 0.6 - low(i)) * (0.5 + 0.5 * Math.sin(i * 0.95))
      );
      const s = empty(closesToCandles(closes, rnd, 0.9));
      s.hlines = [top];
      s.segs = [{ i0: 0, p0: 99, i1: 26, p1: 116.4 }];
      s.rings = [[27, 28]];
      return s;
    }
    case "triangle_desc":
      return mirrorShape(patternCandles("triangle_asc", n, seed));
    case "flag": {
      const cs = fromPath(
        [
          [0, 100],
          [9, 136],
          [20, 128],
          [29, 156]
        ],
        30,
        rnd,
        1.6,
        1.2
      );
      const s = empty(cs);
      s.segs = [
        { i0: 10, p0: 139, i1: 21, p1: 132 },
        { i0: 10, p0: 131, i1: 21, p1: 124 }
      ];
      s.rings = [[22, 23]];
      return s;
    }
    case "engulfing_bull": {
      const at = n - 6;
      const cs = walk(at, -1.4, 2.4, 130);
      const o = last(cs);
      cs.push(cd(o, o - 1.2, o + 0.4, o - 1.8, 30)); // pequeña bajista
      cs.push(cd(o - 1.8, o + 3.4, o + 3.9, o - 2.3, 78)); // alcista grande que la envuelve
      for (let k = 0; k < n - at - 2; k++) {
        const oo = last(cs),
          c = oo + 1.5 + (rnd() - 0.4) * 2;
        cs.push(cd(oo, c, Math.max(oo, c) + rnd(), Math.min(oo, c) - rnd(), 30 + rnd() * 24));
      }
      return { ...empty(cs), rings: [[at, at + 1]], at: at + 1 };
    }
    case "engulfing_bear":
      return mirrorShape(patternCandles("engulfing_bull", n, seed));
    case "morning_star": {
      const at = n - 7;
      const cs = walk(at, -1.3, 2.2, 135);
      const o = last(cs);
      cs.push(cd(o, o - 7, o + 0.8, o - 7.6, 60)); // bajista grande
      cs.push(cd(o - 8.6, o - 8.1, o - 7.5, o - 9.3, 28)); // pequeña con hueco a la baja
      cs.push(cd(o - 7.8, o - 0.8, o - 0.2, o - 8.3, 82)); // alcista grande que sube de la mitad
      for (let k = 0; k < n - at - 3; k++) {
        const oo = last(cs),
          c = oo + 1.4 + (rnd() - 0.4) * 2;
        cs.push(cd(oo, c, Math.max(oo, c) + rnd(), Math.min(oo, c) - rnd(), 30 + rnd() * 24));
      }
      return { ...empty(cs), rings: [[at, at + 2]], at: at + 2 };
    }
    case "evening_star":
      return mirrorShape(patternCandles("morning_star", n, seed));
    case "harami": {
      const at = n - 6;
      const cs = walk(at, -1.4, 2.2, 135);
      const o = last(cs);
      cs.push(cd(o, o - 8, o + 0.6, o - 8.6, 70)); // bajista grande
      cs.push(cd(o - 5.2, o - 3.4, o - 2.8, o - 5.8, 30)); // pequeña dentro del cuerpo
      for (let k = 0; k < n - at - 2; k++) {
        const oo = last(cs),
          c = oo + 1.3 + (rnd() - 0.4) * 2;
        cs.push(cd(oo, c, Math.max(oo, c) + rnd(), Math.min(oo, c) - rnd(), 30 + rnd() * 24));
      }
      return { ...empty(cs), rings: [[at, at + 1]], at: at + 1 };
    }
    case "three_soldiers": {
      const at = n - 8;
      const cs = walk(at, -1.3, 2.2, 135);
      let o = last(cs);
      for (let k = 0; k < 3; k++) {
        const c = o + 3.6;
        cs.push(cd(o + 0.4, c, c + 0.4, o + 0.1, 52 + k * 8));
        o = c - 0.8;
      }
      for (let k = 0; k < n - at - 3; k++) {
        const oo = last(cs),
          c = oo + 0.8 + (rnd() - 0.45) * 2.2;
        cs.push(cd(oo, c, Math.max(oo, c) + rnd(), Math.min(oo, c) - rnd(), 30 + rnd() * 20));
      }
      return { ...empty(cs), rings: [[at, at + 2]], at: at + 2 };
    }
    case "ma": {
      const cs = walk(n, 1.0, 5.2);
      const s = empty(cs);
      s.series = [
        {
          pts: sma(
            cs.map((c) => c.c),
            6
          ),
          color: "a"
        }
      ];
      s.ma = true;
      return s;
    }
    case "ema": {
      const cs = walk(n, 1.1, 5.6);
      const closes = cs.map((c) => c.c);
      const s = empty(cs);
      s.series = [
        { pts: sma(closes, 10), color: "c", dashed: true },
        { pts: ema(closes, 10), color: "a" }
      ];
      return s;
    }
    case "ma_cross": {
      const cs = fromPath(
        [
          [0, 132],
          [15, 100],
          [39, 142]
        ],
        40,
        rnd,
        4.2,
        1.4
      );
      const closes = cs.map((c) => c.c);
      const fast = sma(closes, 5),
        slow = sma(closes, 15);
      let ci = -1;
      for (let i = 17; i < n; i++)
        if (
          fast[i - 1] !== undefined &&
          slow[i - 1] !== undefined &&
          fast[i - 1]! <= slow[i - 1]! &&
          fast[i]! > slow[i]!
        ) {
          ci = i;
          break;
        }
      const s = empty(cs);
      s.series = [
        { pts: slow, color: "c" },
        { pts: fast, color: "a" }
      ];
      if (ci >= 0) s.rings = [[ci, ci]];
      s.at = ci;
      return s;
    }
    case "bollinger": {
      // movimiento moderado, luego calma (las bandas se estrechan) y por fin una expansión con tendencia (las bandas se abren)
      const closes: number[] = [];
      let p = 100;
      for (let i = 0; i < n; i++) {
        p += i < 12 ? (rnd() - 0.5) * 6 : i < 27 ? (rnd() - 0.5) * 1.1 : (rnd() - 0.38) * 9;
        closes.push(p);
      }
      const cs = closesToCandles(closes, rnd, 0.8);
      const b = bollinger(closes);
      const s = empty(cs);
      s.series = [
        { pts: b.upper, color: "a" },
        { pts: b.mid, color: "dim", dashed: true },
        { pts: b.lower, color: "a" }
      ];
      return s;
    }
    case "macd": {
      const cs = [...walk(14, -1.4, 3, 130)];
      cs.push(...walk(n - 14, 1.7, 3.2, last(cs)));
      const m = macdSeries(cs.map((c) => c.c));
      const s = empty(cs);
      s.panel = "macd";
      s.panelMark = bullishCross(m.line, m.signal);
      s.macd = true;
      return s;
    }
    case "rsi": {
      const cs = fromPath(
        [
          [0, 100],
          [7, 102],
          [21, 146],
          [26, 138],
          [36, 98],
          [39, 104]
        ],
        40,
        rnd,
        3.4,
        1.4
      );
      const r = rsiSeries(cs.map((c) => c.c));
      const s = empty(cs);
      s.panel = "rsi";
      s.panelMark = r.findIndex((v) => v !== undefined && v > 70);
      return s;
    }
    case "stochastic": {
      const cs = fromPath(
        [
          [0, 100],
          [18, 140],
          [24, 138],
          [38, 108]
        ],
        40,
        rnd,
        3.6,
        1.6
      );
      const st = stochSeries(cs);
      const s = empty(cs);
      s.panel = "stoch";
      let hi = false;
      for (let i = 1; i < cs.length && s.panelMark < 0; i++) {
        if (st.k[i]! > 80) hi = true;
        if (
          hi &&
          st.k[i - 1] !== undefined &&
          st.d[i - 1] !== undefined &&
          st.d[i] !== undefined &&
          st.k[i - 1]! >= st.d[i - 1]! &&
          st.k[i]! < st.d[i]!
        )
          s.panelMark = i;
      }
      return s;
    }
    case "stop_loss":
    case "risk_reward": {
      const cs = fromPath(
        [
          [0, 96],
          [7, 100],
          [25, 130]
        ],
        26,
        rnd,
        1.2,
        0.8
      );
      const entry = cs[8]!.c;
      const s = empty(cs);
      s.hlines = [r2(entry)];
      s.zones = [
        { i0: 8, i1: 25, p0: r2(entry - 6), p1: r2(entry), color: "bad" },
        { i0: 8, i1: 25, p0: r2(entry), p1: r2(entry + 14), color: "good" }
      ];
      s.rings = [[8, 8]];
      s.at = 8;
      return s;
    }
    default:
      return patternCandles("uptrend", n, seed);
  }
}
function defaultN(kind: string): number {
  return kind === "macd"
    ? 46
    : kind === "rsi" || kind === "stochastic" || kind === "ma_cross"
      ? 40
      : kind === "bollinger"
        ? 44
        : kind === "head_shoulders" || kind === "inv_head_shoulders"
          ? 34
          : kind.startsWith("triangle")
            ? 32
            : kind === "double_top" || kind === "double_bottom" || kind === "flag"
              ? 30
              : 28;
}

// ───────────────────────── escena ─────────────────────────
const r3 = (n: number) => +n.toFixed(3);
const r1 = (n: number) => +n.toFixed(1);
function tw(n: N, p: string, f: number | undefined, t: number, at: number, d: number, e = "none") {
  (n.tw ??= []).push({ p, f, t, at: r3(at), d: r3(d), e } as Tw);
}
function pulse(n: N, from: number, to: number, amp = 1.3, period = 0.9) {
  for (let t = from; t + period <= to + 0.01; t += period) {
    tw(n, "s", 1, amp, t, period / 2, "power1.out");
    tw(n, "s", amp, 1, t + period / 2, period / 2, "power1.in");
  }
}
const text = (
  x: number,
  y: number,
  t: string,
  fs: number,
  fw: number,
  color: string,
  o: Record<string, unknown> = {}
): N => ({
  k: "text",
  x,
  y,
  w: 0,
  st: { text: t, fs: Math.round(fs), fw, lh: 1.12, color, ha: "center", align: "center", tw: 960, ...o }
});
const svgDoc = (w: number, h: number, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r1(w)} ${r1(h)}" preserveAspectRatio="none">${inner}</svg>`;

export interface ConceptSceneOpts {
  /** Ancho y alto de la zona donde se dibuja (la zona ESCENA o el lienzo entero). */
  W: number;
  H: number;
  pal: Pal;
  /** Fondo oscuro tras el gráfico para que resalte (por defecto sí). */
  frame?: boolean;
}

/** Escena de velas (estilo de gráfica de trading, con nuestros colores) que explica un concepto. `a`..`b` son tiempos absolutos. */
/** Conceptos que se pueden enseñar con un EJEMPLO REAL (velas diarias de un valor): indicadores que se CALCULAN de los precios. Las figuras y
 * las velas sueltas no: un tramo real no tiene por qué mostrarlas, y fingirlo sería mentir. */
export const REAL_KINDS = new Set<string>([
  "ma",
  "ema",
  "ma_cross",
  "bollinger",
  "macd",
  "rsi",
  "stochastic",
  "volume"
]);

/** Velas reales de un valor para el «ejemplo real» de un tutorial (las pide el worker; ver @cms/market `fetchOhlc`). */
export interface RealCandles {
  ticker: string;
  name: string;
  source: string;
  /** Último día de la serie (AAAA-MM-DD). */
  asOf: string;
  candles: Candle[];
}

/**
 * La forma de un concepto con velas REALES (las últimas 40): mismas series que la ilustración (medias, bandas, MACD, RSI, estocástico,
 * volumen) calculadas sobre los precios de verdad. La señal se marca solo si de verdad aparece en el tramo (si no, no hay anillo).
 * `undefined` si el concepto no admite ejemplo real o faltan datos.
 */
export function realShape(kind: string, all: Candle[]): ConceptShape | undefined {
  if (!REAL_KINDS.has(kind) || all.length < 30) return undefined;
  // los indicadores se calculan con TODO el histórico (como cualquier plataforma de gráficos) y luego se recorta a las 40 últimas velas
  const N = Math.min(40, all.length),
    off = all.length - N;
  const cut = <T>(xs: T[]) => xs.slice(off);
  const cs = cut(all);
  const closesAll = all.map((c) => c.c);
  const s = empty(cs);
  s.real = true;
  switch (kind) {
    case "ma":
      s.series = [{ pts: cut(sma(closesAll, 6)), color: "a" }];
      s.ma = true;
      return s;
    case "ema":
      s.series = [
        { pts: cut(sma(closesAll, 10)), color: "c", dashed: true },
        { pts: cut(ema(closesAll, 10)), color: "a" }
      ];
      return s;
    case "ma_cross": {
      const fast = cut(sma(closesAll, 5)),
        slow = cut(sma(closesAll, 15));
      s.series = [
        { pts: slow, color: "c" },
        { pts: fast, color: "a" }
      ];
      // el último cruce (al alza o a la baja) del tramo
      for (let i = cs.length - 1; i > 0; i--) {
        const [f0, s0, f1, s1] = [fast[i - 1], slow[i - 1], fast[i], slow[i]];
        if ([f0, s0, f1, s1].every((x) => x !== undefined) && Math.sign(f0! - s0!) !== Math.sign(f1! - s1!)) {
          s.rings = [[i, i]];
          s.at = i;
          break;
        }
      }
      return s;
    }
    case "bollinger": {
      const b = bollinger(closesAll);
      s.series = [
        { pts: cut(b.upper), color: "a" },
        { pts: cut(b.mid), color: "dim", dashed: true },
        { pts: cut(b.lower), color: "a" }
      ];
      return s;
    }
    case "macd": {
      const m = macdSeries(closesAll);
      const pm = { line: cut(m.line), signal: cut(m.signal), hist: cut(m.hist) };
      s.panel = "macd";
      s.macd = true;
      s.pre = { macd: pm };
      for (let i = cs.length - 1; i > 0; i--)
        if (Math.sign(pm.line[i - 1]! - pm.signal[i - 1]!) !== Math.sign(pm.line[i]! - pm.signal[i]!)) {
          s.panelMark = i;
          break;
        }
      return s;
    }
    case "rsi": {
      const r = cut(rsiSeries(closesAll));
      s.panel = "rsi";
      s.pre = { rsi: r };
      s.panelMark = r.findIndex((v) => v !== undefined && (v > 70 || v < 30));
      return s;
    }
    case "stochastic": {
      const st = stochSeries(all);
      const k = cut(st.k),
        d = cut(st.d);
      s.panel = "stoch";
      s.pre = { stoch: { k, d } };
      s.panelMark = k.findIndex((v) => v !== undefined && (v > 80 || v < 20));
      return s;
    }
    case "volume": {
      const vmax = Math.max(...cs.map((c) => c.v));
      if (!(vmax > 0)) return undefined;
      const at = cs.findIndex((c) => c.v === vmax);
      s.panel = "volume";
      s.rings = [[at, at]];
      s.panelMark = at;
      s.at = at;
      return s;
    }
  }
  return undefined;
}

export function conceptScene(
  o: ConceptSceneOpts,
  a: number,
  b: number,
  pat: {
    kind: ConceptId;
    label: string;
    beats?: { lines: number; ring: number };
    real?: RealCandles;
    /** Guion visual con tiempos absolutos de la voz (manda sobre `beats`). */
    steps?: ConceptSteps;
  }
): N {
  const { W, H, pal } = o;
  const u = W / 1080;
  const g: N = { k: "group", x: 0, y: 0, w: W, h: H, vis: [r3(a), r3(b)], kids: [] };
  const realS = pat.real ? realShape(pat.kind, pat.real.candles) : undefined;
  const shape = realS ?? patternCandles(pat.kind);
  const { candles } = shape;
  const title = text(
    W / 2,
    H * 0.1,
    pat.label.toUpperCase(),
    (pat.label.length > 22 ? 48 : pat.label.length > 14 ? 60 : 76) * u,
    900,
    "#ffffff",
    { ls: 0.02, tw: W - 80 * u }
  );
  tw(title, "op", 0, 1, a + 0.1, 0.5, "power2.out");
  tw(title, "y", 28, 0, a + 0.1, 0.5, "power3.out");
  // ilustración (velas de ejemplo) o EJEMPLO REAL (velas diarias de un valor, con la fuente y la fecha)
  const tag = text(
    W / 2,
    H * 0.1 + 96 * u,
    realS ? `EJEMPLO REAL · ${pat.real!.name.toUpperCase()}`.slice(0, 40) : "ILUSTRACIÓN",
    28 * u,
    800,
    realS ? pal.a : pal.dim,
    { ls: 0.18 }
  );
  tw(tag, "op", 0, 1, a + 0.35, 0.4, "power2.out");
  g.kids!.push(title, tag);

  const hasPanel = shape.panel !== "volume";
  const bigVol = pat.kind === "volume"; // el volumen es el protagonista: su panel crece
  // la zona ESCENA de un vídeo de noticias es casi cuadrada (≈ 936×870): ahí el gráfico ocupa más alto; en el lienzo entero (9:16) hay más aire
  const squat = H < W * 1.3;
  const ax = 40 * u,
    aw = W - 80 * u,
    ay = H * (squat ? 0.25 : 0.22),
    ah = H * (hasPanel ? (squat ? 0.4 : 0.27) : bigVol ? (squat ? 0.4 : 0.28) : squat ? 0.52 : 0.34),
    gap = 24 * u,
    ph = H * (hasPanel ? (squat ? 0.19 : 0.17) : bigVol ? (squat ? 0.2 : 0.16) : squat ? 0.1 : 0.07),
    bodyH = ah + gap + ph;
  const frame: N = {
    k: "rect",
    x: ax - 16 * u,
    y: ay - 16 * u,
    w: aw + 32 * u,
    h: bodyH + 32 * u,
    st: { fill: `${pal.bg0}ec`, rad: 26 * u, bw: 2 * u, bc: `${pal.a}40` }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  if (o.frame ?? true) g.kids!.push(frame);
  if (realS) {
    const d = pat.real!.asOf.split("-");
    const cap = text(
      W / 2,
      ay + bodyH + 34 * u,
      `Datos: ${pat.real!.source} · ${pat.real!.ticker} · velas diarias hasta ${d[2]}/${d[1]}/${d[0]}`,
      24 * u,
      600,
      pal.dim,
      { tw: W - 80 * u }
    );
    tw(cap, "op", 0, 1, a + 0.5, 0.4, "power2.out");
    g.kids!.push(cap);
  }

  const n = candles.length,
    pitch = aw / n,
    bw = pitch * 0.62;
  const prices = [
    ...candles.flatMap((c) => [c.h, c.l]),
    ...shape.hlines,
    ...shape.segs.flatMap((s) => [s.p0, s.p1]),
    ...shape.zones.flatMap((z) => [z.p0, z.p1]),
    ...shape.series.flatMap((s) => s.pts.filter((p): p is number => p !== undefined))
  ];
  // margen: 1,5 en las velas de ejemplo (≈ 100 de precio); con precios reales, proporcional al rango
  const pad = shape.real ? (Math.max(...prices) - Math.min(...prices)) * 0.05 || 1 : 1.5;
  const lo = Math.min(...prices) - pad,
    hi = Math.max(...prices) + pad;
  const Y = (p: number) => (1 - (p - lo) / (hi - lo)) * ah; // dentro del cuerpo (0 = arriba)
  const X = (i: number) => pitch * (i + 0.5);
  const col = (c: Candle) => (c.c >= c.o ? pal.good : pal.bad);
  const sc = (k: "a" | "c" | "dim") => (k === "a" ? pal.a : k === "c" ? "#7dd3fc" : "rgba(255,255,255,.55)");

  // panel inferior: datos
  let panelBars = "",
    panelLines = "",
    panelRef = "",
    panelY: (v: number) => number = () => 0;
  const py0 = ah + gap;
  if (shape.panel === "volume") {
    const vmax = Math.max(1e-9, ...candles.map((c) => c.v)); // un índice real puede venir sin volumen (todo 0): barras vacías, nunca NaN
    panelY = (v) => py0 + ph * (1 - v / vmax);
    panelBars = candles
      .map(
        (c, i) =>
          `<rect x="${r1(X(i) - bw / 2)}" y="${r1(py0 + ph * (1 - c.v / vmax))}" width="${r1(bw)}" height="${r1(ph * (c.v / vmax))}" fill="${col(c)}88"/>`
      )
      .join("");
  } else if (shape.panel === "macd") {
    const m = shape.pre?.macd ?? macdSeries(candles.map((c) => c.c));
    const ab = Math.max(...m.line.map(Math.abs), ...m.signal.map(Math.abs), ...m.hist.map(Math.abs)) * 1.15 || 1;
    panelY = (v) => py0 + ph / 2 - (v / ab) * (ph / 2);
    panelBars = m.hist
      .map(
        (h, i) =>
          `<rect x="${r1(X(i) - bw / 2)}" y="${r1(Math.min(panelY(0), panelY(h)))}" width="${r1(bw)}" height="${r1(Math.max(2, Math.abs(panelY(h) - panelY(0))))}" fill="${h >= 0 ? pal.good : pal.bad}99"/>`
      )
      .join("");
    panelRef = `<line x1="0" y1="${r1(panelY(0))}" x2="${r1(aw)}" y2="${r1(panelY(0))}" stroke="#fff" stroke-opacity=".25" stroke-width="${r1(2 * u)}" stroke-dasharray="8 10"/>`;
    const poly = (arr: number[], c: string) =>
      `<polyline points="${arr.map((v, i) => `${r1(X(i))},${r1(panelY(v))}`).join(" ")}" fill="none" stroke="${c}" stroke-width="${r1(6 * u)}" stroke-linejoin="round" stroke-linecap="round"/>`;
    panelLines = poly(m.signal, "#7dd3fc") + poly(m.line, pal.a);
  } else {
    const isRsi = shape.panel === "rsi";
    panelY = (v) => py0 + ph * (1 - v / 100);
    const refs = isRsi ? [70, 30] : [80, 20];
    panelRef = refs
      .map(
        (v) =>
          `<line x1="0" y1="${r1(panelY(v))}" x2="${r1(aw)}" y2="${r1(panelY(v))}" stroke="#fff" stroke-opacity=".3" stroke-width="${r1(2 * u)}" stroke-dasharray="8 10"/>`
      )
      .join("");
    const pl = (arr: (number | undefined)[], c: string) => {
      const pts = arr
        .map((v, i) => (v === undefined ? "" : `${r1(X(i))},${r1(panelY(v))}`))
        .filter(Boolean)
        .join(" ");
      return `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${r1(6 * u)}" stroke-linejoin="round" stroke-linecap="round"/>`;
    };
    if (isRsi) panelLines = pl(shape.pre?.rsi ?? rsiSeries(candles.map((c) => c.c)), pal.a);
    else {
      const st = shape.pre?.stoch ?? stochSeries(candles);
      panelLines = pl(st.d, "#7dd3fc") + pl(st.k, pal.a);
    }
  }

  // cuerpo: rejilla, zonas, velas y barras (se revela con un barrido de izquierda a derecha: un solo nodo)
  const grid = [0, 1, 2, 3, 4]
    .map(
      (k) =>
        `<line x1="0" y1="${r1((k * ah) / 4)}" x2="${r1(aw)}" y2="${r1((k * ah) / 4)}" stroke="#fff" stroke-opacity=".17" stroke-width="${r1(2 * u)}" stroke-dasharray="8 10"/>`
    )
    .join("");
  const zones = shape.zones
    .map(
      (z) =>
        `<rect x="${r1(X(z.i0) - pitch / 2)}" y="${r1(Y(z.p1))}" width="${r1((z.i1 - z.i0 + 1) * pitch)}" height="${r1(Math.max(2, Y(z.p0) - Y(z.p1)))}" fill="${z.color === "a" ? pal.a : z.color === "good" ? pal.good : pal.bad}" fill-opacity=".18"/>`
    )
    .join("");
  const candleSvg = candles
    .map((c, i) => {
      const cl = col(c),
        top = Y(Math.max(c.o, c.c)),
        bot = Y(Math.min(c.o, c.c));
      return `<line x1="${r1(X(i))}" y1="${r1(Y(c.h))}" x2="${r1(X(i))}" y2="${r1(Y(c.l))}" stroke="${cl}" stroke-width="${r1(4 * u)}"/><rect x="${r1(X(i) - bw / 2)}" y="${r1(top)}" width="${r1(bw)}" height="${r1(Math.max(4 * u, bot - top))}" rx="${r1(2 * u)}" fill="${cl}"/>`;
    })
    .join("");
  const body: N = {
    k: "group",
    x: ax,
    y: ay,
    w: aw,
    h: bodyH,
    st: { clip: true },
    kids: [
      {
        k: "svg",
        x: 0,
        y: 0,
        w: aw,
        h: bodyH,
        st: { svg: svgDoc(aw, bodyH, grid + zones + panelRef + panelBars + candleSvg) }
      }
    ]
  };
  tw(body, "op", 0, 1, a + 0.2, 0.3);
  // tres tiempos que siguen el hilo de una clase: 1) las velas (qué es), 2) las líneas o el indicador (cómo se construye) y 3) el anillo sobre la señal (cómo se lee);
  // en una escena larga se reparten a lo largo de ella (así cambia algo mientras la voz explica) y en una corta entran pronto
  const dur = b - a;
  const reveal = revealSec(a, b, !!pat.steps);
  tw(body, "clipR", 100, 0, a + 0.45, reveal, "none");
  g.kids!.push(body);

  // capa de líneas (niveles, rectas, medias, bandas, panel): aparece cuando ya están las velas
  const parts: string[] = [];
  const dash = `stroke-dasharray="${r1(18 * u)} ${r1(12 * u)}"`;
  for (const p of shape.hlines)
    parts.push(
      `<line x1="0" y1="${r1(Y(p))}" x2="${r1(aw)}" y2="${r1(Y(p))}" stroke="${pal.a}" stroke-width="${r1(5 * u)}" ${dash}/>`
    );
  for (const s of shape.segs) {
    const x0 = X(s.i0),
      y0 = Y(s.p0),
      x1 = X(s.i1),
      y1 = Y(s.p1);
    parts.push(
      `<line x1="${r1(x0)}" y1="${r1(y0)}" x2="${r1(x1)}" y2="${r1(y1)}" stroke="${pal.a}" stroke-width="${r1(6 * u)}" stroke-linecap="round" ${s.dashed ? dash : ""}/>`
    );
  }
  for (const s of shape.series) {
    const pts = s.pts
      .map((p, i) => (p === undefined ? "" : `${r1(X(i))},${r1(Y(p))}`))
      .filter(Boolean)
      .join(" ");
    if (pts)
      parts.push(
        `<polyline points="${pts}" fill="none" stroke="${sc(s.color)}" stroke-width="${r1(6 * u)}" stroke-linejoin="round" stroke-linecap="round" ${s.dashed ? dash : ""}/>`
      );
  }
  parts.push(panelLines);
  const overlay: N = { k: "svg", x: ax, y: ay, w: aw, h: bodyH, st: { svg: svgDoc(aw, bodyH, parts.join("")) } };
  // tiempos humanos: tras ver las velas hacen falta ≈ 2,5 s para entender qué es antes de que aparezca el siguiente elemento, y otros ≈ 2,5 s hasta la señal;
  // con el texto de la narración (beats) los elementos entran un poco ANTES de que la voz los nombre (0,4 s)
  const lead = 0.4;
  const minLines = firstStepAt(a, b, !!pat.steps);
  let tdone = pat.beats
    ? Math.max(minLines, a + pat.beats.lines * dur - lead)
    : dur > 9
      ? a + Math.min(dur * 0.28, 6)
      : a + 0.45 + reveal * 0.85; // líneas, niveles, medias e indicador
  let tring = pat.beats
    ? Math.max(tdone + 2.5, a + pat.beats.ring * dur - lead)
    : dur > 9
      ? a + Math.min(dur * 0.5, 10)
      : tdone + 0.2; // señal que se rodea
  // guion visual con los tiempos REALES de la voz: cada elemento entra con su frase (0,4 s antes), nunca antes de que se vean las velas y con
  // ≥ 1,5 s entre uno y otro (lo que una persona necesita para mirarlo); lo que caería al final de la escena se adelanta para que se vea
  const st = pat.steps;
  const tAt = st ? scheduleSteps(st, a, b) : {};
  if (st) {
    if (tAt.lines !== undefined) tdone = tAt.lines;
    else if (!shape.ma && !shape.segs.length && !shape.hlines.length && !shape.series.length) tdone = minLines;
    if (tAt.ring !== undefined) tring = tAt.ring;
    else tring = Math.max(tring, tdone + 1.5);
  }
  tw(overlay, "op", 0, 1, tdone, 0.6);
  g.kids!.push(overlay);

  // marca vertical y anillo en el panel (cruce o extremo del indicador)
  if (shape.panelMark >= 0) {
    const cx = ax + X(shape.panelMark);
    const val =
      shape.panel === "volume"
        ? candles[shape.panelMark]!.v
        : shape.panel === "macd"
          ? (() => {
              const m = shape.pre?.macd ?? macdSeries(candles.map((c) => c.c));
              return (m.line[shape.panelMark]! + m.signal[shape.panelMark]!) / 2;
            })()
          : shape.panel === "rsi"
            ? (shape.pre?.rsi ?? rsiSeries(candles.map((c) => c.c)))[shape.panelMark]!
            : ((shape.pre?.stoch ?? stochSeries(candles)).k[shape.panelMark] ?? 50);
    const cy = ay + panelY(val);
    const v: N = { k: "rect", x: cx - 2 * u, y: ay, w: 4 * u, h: bodyH, st: { fill: `${pal.a}66` } };
    tw(v, "op", 0, 1, tring, 0.5);
    const ring: N = {
      k: "rect",
      x: cx - 62 * u,
      y: cy - 62 * u,
      w: 124 * u,
      h: 124 * u,
      st: { radp: 50, bw: 6 * u, bc: pal.a }
    };
    tw(ring, "op", 0, 1, tring, 0.3);
    tw(ring, "s", 1.7, 1, tring, 0.5, "back.out(2)");
    pulse(ring, tring + 0.6, b - 0.4, 1.12, 1.1);
    g.kids!.push(v, ring);
  }
  // anillos sobre las velas clave
  shape.rings.forEach(([i0, i1], k) => {
    const sel = candles.slice(i0, i1 + 1);
    const top = Math.min(...sel.map((c) => Y(c.h))),
      bot = Math.max(...sel.map((c) => Y(c.l)));
    const cx = ax + (X(i0) + X(i1)) / 2,
      cy = ay + (top + bot) / 2;
    const rad = Math.max(60 * u, Math.max(bot - top, (i1 - i0) * pitch + pitch) / 2 + 34 * u);
    const ring: N = {
      k: "rect",
      x: cx - rad,
      y: cy - rad,
      w: 2 * rad,
      h: 2 * rad,
      st: { radp: 50, bw: 6 * u, bc: pal.a }
    };
    const t = tring + k * 0.25;
    tw(ring, "op", 0, 1, t, 0.3);
    tw(ring, "s", 1.7, 1, t, 0.5, "back.out(2)");
    pulse(ring, t + 0.6, b - 0.4, 1.12, 1.1);
    g.kids!.push(ring);
  });
  // escalera de máximos y mínimos crecientes (o decrecientes): se traza de izquierda a derecha mientras la voz los define
  if (tAt.swings !== undefined && shape.swings && shape.swings.length > 2) {
    const pts = shape.swings.map((p) => `${r1(X(p.i))},${r1(Y(p.p))}`).join(" ");
    const dots = shape.swings
      .map(
        (p, k) =>
          `<circle cx="${r1(X(p.i))}" cy="${r1(Y(p.p))}" r="${r1(9 * u)}" fill="${k % 2 ? pal.good : "#ffffff"}"/>`
      )
      .join("");
    const zz: N = {
      k: "svg",
      x: ax,
      y: ay,
      w: aw,
      h: bodyH,
      st: {
        svg: svgDoc(
          aw,
          bodyH,
          `<polyline points="${pts}" fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-width="${r1(4 * u)}" stroke-linejoin="round" stroke-dasharray="${r1(10 * u)} ${r1(8 * u)}"/>${dots}`
        )
      }
    };
    tw(zz, "op", 0, 1, tAt.swings, 0.3);
    tw(zz, "clipR", 100, 0, tAt.swings, 1.6, "power1.inOut");
    // cuando entra la recta, la escalera se atenúa (deja de ser lo importante)
    if (tAt.lines !== undefined && tAt.lines > tAt.swings) tw(zz, "op", 1, 0.35, tAt.lines, 0.6);
    g.kids!.push(zz);
  }
  // puntos de contacto con la recta («al menos tres mínimos»): aparecen uno a uno cuando la voz habla de los toques
  if (tAt.touches !== undefined && shape.touches?.length) {
    shape.touches.forEach((p, k) => {
      const r = 15 * u;
      const dot: N = {
        k: "rect",
        x: ax + X(p.i) - r,
        y: ay + Y(p.p) - r,
        w: 2 * r,
        h: 2 * r,
        st: { fill: "#ffffff", radp: 50, bw: 5 * u, bc: pal.a, sh: [{ dx: 0, dy: 0, b: 16, c: pal.a }] }
      };
      const t = tAt.touches! + k * 0.3;
      tw(dot, "op", 0, 1, t, 0.25);
      tw(dot, "s", 2, 1, t, 0.4, "back.out(2)");
      if (tAt.touchesAgain !== undefined) {
        // la voz vuelve a los toques: se cuentan otra vez, uno a uno
        tw(dot, "s", 1, 1.7, tAt.touchesAgain + k * 0.35, 0.2, "power2.out");
        tw(dot, "s", 1.7, 1, tAt.touchesAgain + k * 0.35 + 0.2, 0.35, "power2.in");
      }
      g.kids!.push(dot);
    });
  }
  const key = shape.rings[0]?.[1] ?? -1;
  // vela de confirmación (la siguiente a la vela clave)
  if (tAt.confirm !== undefined && key >= 0 && key + 1 < n) {
    const c = candles[key + 1]!;
    const top = Y(c.h),
      bot = Y(c.l);
    const rad = Math.max(48 * u, (bot - top) / 2 + 28 * u);
    const cx = ax + X(key + 1),
      cy = ay + (top + bot) / 2;
    const ring: N = {
      k: "rect",
      x: cx - rad,
      y: cy - rad,
      w: 2 * rad,
      h: 2 * rad,
      st: { radp: 50, bw: 6 * u, bc: col(c) }
    };
    tw(ring, "op", 0, 1, tAt.confirm, 0.3);
    tw(ring, "s", 1.7, 1, tAt.confirm, 0.5, "back.out(2)");
    g.kids!.push(ring);
  }
  // nivel que la voz nombra en un patrón de velas («coincide con una resistencia»): en el máximo (o mínimo) de la vela clave, con su palabra literal
  if (tAt.level !== undefined && st?.level && key >= 0) {
    const kc = candles[key]!;
    const py = ay + Y(st.level.side === "high" ? kc.h : kc.l);
    const ln: N = {
      k: "svg",
      x: ax,
      y: py - 4 * u,
      w: aw,
      h: 8 * u,
      st: {
        svg: svgDoc(
          aw,
          8 * u,
          `<line x1="0" y1="${r1(4 * u)}" x2="${r1(aw)}" y2="${r1(4 * u)}" stroke="${pal.a}" stroke-width="${r1(5 * u)}" ${dash}/>`
        )
      }
    };
    tw(ln, "op", 0, 1, tAt.level, 0.4);
    tw(ln, "clipR", 100, 0, tAt.level, 0.6, "power2.out");
    // la palabra va por fuera del nivel, salvo que no quepa entre el nivel y el borde del gráfico
    const above = st.level.side === "high" ? py - ay > 70 * u : ay + ah - py < 70 * u;
    const lab = text(ax + 18 * u, py + (above ? -46 : 14) * u, st.level.word, 30 * u, 800, pal.a, {
      ha: "left",
      align: "left"
    });
    tw(lab, "op", 0, 1, tAt.level + 0.2, 0.4);
    g.kids!.push(ln, lab);
  }
  return g;
}

// ───────────────────────── sincronía con la narración ─────────────────────────
const sNorm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const escRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const splitSentences = (script: string) =>
  script.split(/(?<=[.!?…])\s+(?=[¿¡"«“A-ZÁÉÍÓÚÑÜ0-9])/).filter((s) => s.trim()); // «EE.UU. fue» o «3.5» no cortan
const LEAD =
  "(?:ahora|y|pero|primero|segundo|tercero|despues|luego|por ultimo|empecemos por|veamos|pasemos a|vamos con|(?:primer|segundo|tercer|cuarto|primero|tercero)\\s+(?:indicador|concepto|herramienta|patron|nivel)\\s*:?)";

/**
 * Frase en la que EMPIEZA la explicación de un concepto: la que arranca con su nombre (con artículo o un conector: «El MACD resta…»,
 * «Ahora el soporte…»). El gancho («¿Sabías que el soporte y el MACD…?») los nombra a todos de pasada y no debe anclar ninguna escena.
 */
export function conceptSentence(sentences: string[], label: string): number {
  const nl = escRx(sNorm(label));
  const clean = (s: string) => sNorm(s).replace(/^[¿¡"«\s]+/, "");
  const starts = new RegExp(`^(?:${LEAD}\\s+)*(?:(?:el|la|los|las|un|una)\\s+)?${nl}(?![a-z])`);
  let i = sentences.findIndex((s, k) => k > 0 && starts.test(clean(s)));
  if (i < 0) i = sentences.findIndex((s, k) => k > 0 && clean(s).includes(sNorm(label)));
  if (i < 0) i = sentences.findIndex((s) => clean(s).includes(sNorm(label)));
  return i;
}
/** Primeras palabras de la frase (con las que la voz la empieza): es el ancla que se busca en la narración. */
export const sentenceAnchor = (s: string) =>
  s
    .replace(/^[¿¡"«\s]+/, "")
    .split(/\s+/)
    .slice(0, 4)
    .join(" ")
    .replace(/[,.;:!?…»"]+$/, "");

const LINE_WORDS =
  /linea|nivel|recta|banda|media|senal|histograma|zona|canal|cuello|figura|stop|objetivo|horizontal|dos lineas|se ve|grafico/;
const RING_WORDS =
  /cruce|cruza|rebota|rotura|ruptura|confirm|aguant|pierde|sombra|sobrecompra|sobreventa|toca|suele indicar|sugiere|senal de|impulso/;
/**
 * Cuándo aparece cada elemento del gráfico, como fracción de la escena, siguiendo a la voz: las líneas/el indicador cuando se nombra «cómo se ve»
 * y el anillo cuando se explica «cómo se lee». Se supone un ritmo de habla uniforme (palabras acumuladas). Devuelve undefined si no hay texto.
 */
export function conceptBeats(blockSentences: string[]): { lines: number; ring: number } | undefined {
  if (blockSentences.length < 2) return undefined;
  const words = blockSentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  const total = words.reduce((a, b) => a + b, 0) || 1;
  const before = (k: number) => words.slice(0, k).reduce((a, b) => a + b, 0) / total;
  const norm = blockSentences.map(sNorm);
  // 1) una frase que dice «cómo se ve en el gráfico»; 2) si no, la propia definición cuando nombra el elemento («…con su línea de señal y un histograma»),
  // hacia la mitad de la frase; 3) la primera frase posterior que nombre un elemento
  const see = norm.findIndex((s, k) => k >= 1 && /se ve|grafico|veras|ves /.test(s));
  const first = LINE_WORDS.test(norm[0]!) && /linea|histograma|media|banda|nivel|recta|zona/.test(norm[0]!);
  const li = norm.findIndex((s, k) => k >= 1 && LINE_WORDS.test(s));
  const lines = see >= 1 ? before(see) : first ? (words[0]! * 0.5) / total : before(li >= 1 ? li : 1);
  const lineIdx = see >= 1 ? see : first ? 0 : li >= 1 ? li : 1;
  const ri = norm.findIndex((s, k) => k > lineIdx && RING_WORDS.test(s));
  const ring = before(ri > 0 ? ri : Math.min(blockSentences.length - 1, lineIdx + 2));
  return { lines: Math.min(lines, 0.7), ring: Math.min(Math.max(ring, lines + 0.12), 0.88) };
}

// ───────────────────────── plan de clase (lo escribe el guionista) ─────────────────────────
export interface LessonIn {
  parts: {
    kind: "hook" | "block" | "outro";
    concept?: string;
    label?: string;
    sentences: { role: string; text: string }[];
  }[];
}
const wsNorm = (s: string) => s.replace(/\s+/g, " ").trim();
/** El plan solo vale si sus frases SON el guion (si se editó el guion a mano, el plan se ignora y se usan las reglas por palabras). */
export function lessonMatchesScript(lesson: LessonIn | undefined, script: string): boolean {
  if (!lesson?.parts?.length) return false;
  const joined = lesson.parts.flatMap((p) => p.sentences.map((s) => s.text)).join(" ");
  return wsNorm(joined) === wsNorm(script);
}
/** Cuándo entra cada elemento según el PAPEL de las frases del bloque: las líneas con «se_ve» y la señal con «se_lee». */
export function lessonBeats(sentences: { role: string; text: string }[]): { lines: number; ring: number } | undefined {
  const words = sentences.map((s) => s.text.split(/\s+/).filter(Boolean).length);
  const total = words.reduce((a, b) => a + b, 0) || 1;
  const before = (k: number) => words.slice(0, k).reduce((a, b) => a + b, 0) / total;
  const see = sentences.findIndex((s) => s.role === "se_ve");
  const read = sentences.findIndex((s) => s.role === "se_lee");
  if (see < 0 && read < 0) return undefined;
  const lines = see >= 0 ? before(see) : before(Math.max(0, read - 1));
  const ring = read >= 0 ? before(read) : Math.min(0.88, lines + 0.2);
  return { lines: Math.min(lines, 0.7), ring: Math.min(Math.max(ring, lines + 0.12), 0.88) };
}
/** Concepto del registro de un bloque del plan: por su id o, si falta, por su nombre. */
export function lessonConcept(part: {
  concept?: string;
  label?: string;
}): { kind: ConceptId; label: string } | undefined {
  const byId = part.concept ? CONCEPT_BY_ID.get(part.concept) : undefined;
  const c = byId ?? CONCEPTS.find((x) => part.label && sNorm(x.label) === sNorm(part.label));
  return c ? { kind: c.id, label: part.label ?? c.label } : undefined;
}

// ───────────────────────── guion visual por frase (tiempos ABSOLUTOS de la voz) ─────────────────────────
/** Instantes (s) en los que entra cada elemento del dibujo de un concepto, sacados de cuándo dice la voz cada frase. */
export interface ConceptSteps {
  /** Rectas, niveles, medias o el indicador (lo que «se ve»). */
  lines?: number;
  /** La vela o la señal clave rodeada. */
  ring?: number;
  /** Los puntos donde el precio toca la recta (cuando se habla de «toques» o de «al menos tres mínimos»). */
  touches?: number;
  /** La escalera de máximos y mínimos de una tendencia (cuando la definición habla de ellos). */
  swings?: number;
  /** Segunda mención de los toques («con solo dos puntos no confirma nada; cuantos más toques…»): los puntos laten otra vez. */
  touchesAgain?: number;
  /** La vela siguiente que confirma un patrón de velas. */
  confirm?: number;
  /** Un nivel nombrado por la voz en un patrón de velas («coincide con una resistencia»): se dibuja en el máximo o el mínimo de la vela clave. */
  level?: { t: number; word: string; side: "high" | "low" };
}
const TOUCH_KINDS = new Set(["uptrend", "downtrend", "channel", "support", "resistance"]);
/**
 * Guion visual de un bloque: qué elemento entra con qué frase. `times[k]` es el instante en que la voz EMPIEZA la frase k del bloque. Con el plan
 * de clase manda el papel de la frase (`se_ve` → líneas, `se_lee` → señal); si no, las palabras. En los patrones de velas la vela clave se rodea
 * cuando se DESCRIBE (en la definición), y la vela siguiente cuando se habla de confirmarla.
 */
export function conceptSteps(kind: string, sents: { role?: string; text: string }[], times: number[]): ConceptSteps {
  if (!sents.length || times.length !== sents.length) return {};
  const n = sents.map((s) => sNorm(s.text));
  const fam = CONCEPT_BY_ID.get(kind)?.family;
  const shape = patternCandles(kind);
  const out: ConceptSteps = {};
  const role = (r: string) => sents.findIndex((s) => s.role === r);
  let li = role("se_ve");
  if (li < 0) {
    const see = n.findIndex((s, k) => k >= 1 && /se ve|grafico|veras|ves /.test(s));
    li = see >= 1 ? see : n.findIndex((s, k) => k >= 1 && LINE_WORDS.test(s));
  }
  const hasLines =
    shape.segs.length + shape.hlines.length + shape.series.length + shape.zones.length > 0 ||
    shape.panel !== "volume" ||
    kind === "volume";
  if (li >= 0 && hasLines) out.lines = times[li]! + 0.3;
  // la definición de una tendencia («máximos y mínimos cada vez más altos»): se une la escalera mientras se dice
  if (shape.swings?.length && /maximos|minimos/.test(n[0]!)) {
    const span = (times[1] ?? times[0]! + 5) - times[0]!;
    out.swings = times[0]! + Math.min(3, span * 0.5);
  }
  if (fam === "velas") {
    // la forma de la vela se describe en la definición: se rodea mientras se describe (no al final del bloque)
    const span = (times[1] ?? times[0]! + 4) - times[0]!;
    out.ring = times[0]! + Math.min(2.2, span * 0.45);
    const ci = n.findIndex((s, k) => k >= 1 && /confirm|vela siguiente|siguiente vela|la siguiente/.test(s));
    if (ci >= 0) out.confirm = times[ci]! + 0.3;
    const lv = n.findIndex((s) => /resistencia|soporte/.test(s));
    if (lv >= 0) {
      const m = /resistencia|soporte/i.exec(sents[lv]!.text.normalize("NFC"));
      const w = m ? m[0] : "";
      if (w) {
        out.level = {
          t: times[lv]! + 0.3,
          word: w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
          side: /resist/i.test(w) ? "high" : "low"
        };
      }
    }
  } else {
    let ri = role("se_lee");
    if (ri < 0) ri = n.findIndex((s, k) => k > Math.max(0, li) && RING_WORDS.test(s));
    if (ri >= 0 && (shape.rings.length || shape.panelMark >= 0)) out.ring = times[ri]! + 0.3;
  }
  if (TOUCH_KINDS.has(kind)) {
    const ti = n.findIndex(
      (s, k) => k >= 1 && k !== li && /toque|toca|tres minimos|tres maximos|minimos|maximos|puntos/.test(s)
    );
    if (ti >= 0) {
      out.touches = times[ti]! + 0.3;
      const t2 = n.findIndex((s, k) => k > ti && /toque|puntos|toca/.test(s));
      if (t2 > ti) out.touchesAgain = times[t2]! + 0.3;
    }
  }
  return out;
}

const STEP_NAME: Record<string, string> = {
  swings: "la escalera",
  touchesAgain: "el repaso de los toques",
  lines: "la recta/el indicador",
  ring: "la señal",
  touches: "los toques",
  confirm: "la confirmación",
  level: "el nivel"
};
type StepKey = "swings" | "touchesAgain" | "lines" | "ring" | "touches" | "confirm" | "level";
/** Barrido de las velas: con guion visual, 2,2 s (la vela clave tiene que estar dibujada cuando la voz la describe); sin él, más lento en escenas largas. */
export function revealSec(a: number, b: number, steps: boolean): number {
  const dur = b - a;
  return steps ? Math.min(2.2, Math.max(1.2, dur * 0.3)) : Math.max(1.2, Math.min(dur > 9 ? 4 : 2.8, dur * 0.3));
}
/** Primer instante en que puede entrar un elemento: con las velas ya dibujadas y ≈ 2,5 s para entender qué son. */
export function firstStepAt(a: number, b: number, steps = true): number {
  return a + 0.45 + Math.max(revealSec(a, b, steps), 2.5);
}
/**
 * Programa el guion visual dentro de la escena [a, b]: cada elemento 0,4 s antes de que la voz lo nombre, nunca antes de `firstStepAt`, con ≥ 1,5 s
 * entre uno y otro (lo que una persona necesita para mirarlo) y sin quedar en el último segundo y medio (se adelanta para que se vea).
 */
export function scheduleSteps(st: ConceptSteps, a: number, b: number): Partial<Record<StepKey, number>> {
  const out: Partial<Record<StepKey, number>> = {};
  const ev = (
    [
      ["swings", st.swings],
      ["touchesAgain", st.touchesAgain],
      ["lines", st.lines],
      ["ring", st.ring],
      ["touches", st.touches],
      ["confirm", st.confirm],
      ["level", st.level?.t]
    ] as const
  )
    .filter((e): e is readonly [(typeof e)[0], number] => e[1] !== undefined)
    .sort((x, y) => x[1] - y[1]);
  const min = firstStepAt(a, b, true);
  let prev = min - 1.5;
  for (const [k, t0] of ev) {
    const tt = +Math.min(Math.max(t0 - 0.4, min, prev + 1.5), b - 1.6).toFixed(2);
    out[k] = tt;
    prev = tt;
  }
  return out;
}

const PANEL_TXT: Record<string, string> = {
  macd: "un panel inferior con las dos líneas del MACD y su histograma",
  rsi: "un panel inferior con el RSI entre 0 y 100 y las líneas de 70 y 30",
  stoch: "un panel inferior con las dos líneas del estocástico y las de 80 y 20",
  volume: "las barras de volumen debajo"
};
/**
 * Qué se VE en la escena de un concepto, en el orden en que aparece: se lo damos al guionista para que la voz hable de lo que hay en pantalla
 * (y no de una resistencia, un volumen o una media que no se dibuja) y en el mismo orden en que entra cada cosa.
 */
export function conceptScreen(id: string): string {
  const c = CONCEPT_BY_ID.get(id);
  if (!c) return "";
  const s = patternCandles(id);
  if (c.family === "velas")
    return [
      "velas de ejemplo con el movimiento previo",
      `la vela «${c.label}» rodeada mientras describes su forma (en la primera frase)`,
      "la vela siguiente rodeada si hablas de confirmarla",
      "una línea de resistencia o de soporte en su máximo o mínimo solo si la nombras"
    ].join("; ");
  const out = ["velas de ejemplo"];
  if (s.touches?.length)
    out.push(
      "una recta que toca varios mínimos o máximos (cuando digas cómo se traza)",
      "los puntos de contacto marcados (cuando hables de los toques)"
    );
  else {
    if (s.hlines.length) out.push(`${s.hlines.length > 1 ? "líneas horizontales" : "una línea horizontal"} de nivel`);
    if (s.segs.length) out.push(s.segs.length > 1 ? "las rectas de la figura" : "una recta");
    if (s.series.length)
      out.push(
        s.series.length > 2
          ? "las bandas sobre el precio"
          : s.series.length > 1
            ? "dos medias sobre el precio"
            : "una media sobre el precio"
      );
    if (s.zones.length) out.push("zonas sombreadas de riesgo y beneficio");
  }
  if (s.panel !== "volume" || id === "volume") out.push(PANEL_TXT[s.panel] ?? "");
  if (s.rings.length || s.panelMark >= 0) out.push("la señal o la vela clave rodeada cuando expliques cómo se lee");
  return out.filter(Boolean).join("; ");
}

/**
 * Revisión del GUION VISUAL de un tutorial (simulación antes de renderizar): avisos de lo que hará que el vídeo no acompañe a la voz.
 * `visual` es el que devuelve `buildNativePlan` (`result.visual`).
 */
export function lintVisualScript(o: {
  script: string;
  duration: number;
  visual: NonNullable<import("./project.js").BuildResult["visual"]>;
  lessonUsed?: boolean;
}): string[] {
  const w: string[] = [];
  const sents = splitSentences(o.script);
  for (const v of o.visual) {
    const d = v.end - v.start;
    const st = v.steps ?? {};
    const sch = scheduleSteps(st, v.start, v.end);
    const changes = 1 + Object.keys(sch).length; // velas + cada elemento
    if (!v.steps) w.push(`«${v.label}»: no se pudo alinear con la voz (se usan tiempos aproximados)`);
    if (d > 24 && changes < 3)
      w.push(
        `«${v.label}»: ${d.toFixed(0)} s en pantalla con solo ${changes} cambio(s); acorta el bloque o di cómo se ve / cómo se lee`
      );
    const evs = [v.start + 0.45, ...Object.values(sch).filter((x): x is number => x !== undefined), v.end].sort(
      (x, y) => x - y
    );
    const gap = Math.max(...evs.slice(1).map((x, k) => x - evs[k]!));
    if (gap > 14)
      w.push(
        `«${v.label}»: ${gap.toFixed(0)} s seguidos sin que cambie nada en el gráfico (conviene acortar ese tramo)`
      );
    if (d / changes > 12)
      w.push(`«${v.label}»: un cambio cada ${(d / changes).toFixed(0)} s (lo cómodo es cada 5-10 s)`);
    for (const [k, t0] of Object.entries({
      swings: st.swings,
      lines: st.lines,
      ring: st.ring,
      touches: st.touches,
      confirm: st.confirm,
      level: st.level?.t
    }))
      if (
        t0 !== undefined &&
        sch[k as keyof typeof sch] !== undefined &&
        Math.abs(sch[k as keyof typeof sch]! - (t0 - 0.4)) > 1.5
      )
        w.push(
          `«${v.label}»: ${STEP_NAME[k] ?? k} se pide a ${t0.toFixed(1)} s pero entra a ${sch[k as keyof typeof sch]!.toFixed(1)} s (frases muy seguidas o al final de la escena)`
        );
    const c = CONCEPT_BY_ID.get(v.kind);
    if (c) {
      const first = sents.find(
        (s) => sNorm(s).includes(sNorm(c.label)) && !/\?$/.test(s.trim()) && sents.indexOf(s) > 0
      );
      if (
        first &&
        !new RegExp(`^(?:[¿¡"«\\s]*)(?:(?:el|la|los|las|un|una)\\s+)?${escRx(sNorm(c.label))}`).test(sNorm(first))
      )
        w.push(
          `«${v.label}»: la explicación no empieza por su nombre («${first.slice(0, 40)}…»); el ancla de la escena es menos fiable`
        );
    }
  }
  if (!/\?\s*$/.test(o.script.trim())) w.push("el guion no termina con una pregunta a la audiencia (falta el cierre)");
  if (o.duration > 90)
    w.push(
      `dura ${o.duration.toFixed(0)} s: para un vídeo corto conviene ≤ 90 s (menos conceptos o bloques más cortos)`
    );
  return w;
}
