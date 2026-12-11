/** Catálogo de conceptos de bolsa (definiciones y familias). */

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
  | "tendencia"
  | "niveles"
  | "figuras"
  | "velas"
  | "medias"
  | "osciladores"
  | "gestion"
  | "volatilidad";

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

export const W = (s: string) => new RegExp(`(?<![a-z0-9])(?:${s})(?![a-z0-9])`);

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
