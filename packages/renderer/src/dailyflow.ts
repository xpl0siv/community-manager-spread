/**
 * Conceptos cotidianos que salen en las noticias (economía, política, ciencia, sociedad, deportes…), explicados con el mismo tipo de esquema animado
 * que la tecnología. Catálogo CERRADO y escrito a mano: la IA no lo escribe y el guion solo decide CUÁL se muestra, por palabras inequívocas.
 * Son explicaciones GENERALES y cualitativas (sin cifras ni datos de la noticia) y se rotulan siempre «ILUSTRACIÓN».
 */
import type { FlowDef } from "./techflow.js";

const ECO = ["economy", "society", "politics", "other", "local"];

export const DAILY: FlowDef[] = [
  // ───────── economía ─────────
  {
    id: "inflation",
    shape: "bars",
    bars: { len: [0.55, 1], tone: ["neutral", "bad"] },
    title: "Lo mismo cuesta más",
    nodes: [
      { label: "Hace un año", icon: "cart" },
      { label: "Hoy", icon: "cart" }
    ],
    go: [],
    back: [],
    cats: ECO,
    words: ["inflacion", "ipc", "subida de precios", "suben los precios", "subida de los precios", "poder adquisitivo"]
  },
  {
    id: "interest",
    shape: "chain",
    title: "Cómo crece el interés compuesto",
    nodes: [
      { label: "Ahorro", icon: "coins" },
      { label: "Intereses", icon: "percent" },
      { label: "Más ahorro", icon: "money" }
    ],
    go: ["generan", "se suman"],
    back: ["", "se reinvierte"],
    cats: ECO,
    words: ["interes compuesto", "intereses compuestos"]
  },
  {
    id: "mortgage",
    shape: "chain",
    title: "Del euríbor a tu cuota",
    nodes: [
      { label: "Euríbor", icon: "percent" },
      { label: "Banco", icon: "bank" },
      { label: "Tu cuota", icon: "house" }
    ],
    go: ["sube o baja", "revisa"],
    back: [],
    cats: ECO,
    words: ["euribor", "hipoteca variable", "hipotecas variables", "revision de la hipoteca"]
  },
  {
    id: "supplydemand",
    shape: "hub",
    dir: "in",
    title: "Oferta y demanda fijan el precio",
    nodes: [
      { label: "Precio", icon: "coins" },
      { label: "Demanda", icon: "users" },
      { label: "Oferta", icon: "factory" }
    ],
    go: ["demanda", "oferta"],
    back: [],
    cats: ECO,
    words: ["oferta y demanda", "ley de la oferta"]
  },
  {
    id: "taxes",
    shape: "hub",
    dir: "out",
    title: "A dónde van los impuestos",
    nodes: [
      { label: "Impuestos", icon: "bank" },
      { label: "Sanidad", icon: "hospital" },
      { label: "Educación", icon: "school" },
      { label: "Pensiones", icon: "users" }
    ],
    go: ["dinero", "dinero", "dinero"],
    back: [],
    cats: ECO,
    words: ["impuestos", "irpf", "iva", "presupuestos generales", "recaudacion"]
  },
  {
    id: "supplychain",
    shape: "chain",
    title: "De la fábrica a tu casa",
    nodes: [
      { label: "Fábrica", icon: "factory" },
      { label: "Transporte", icon: "truck" },
      { label: "Tienda", icon: "store" },
      { label: "Tú", icon: "user" }
    ],
    go: ["producto", "reparto", "compra"],
    back: [],
    cats: ECO,
    words: ["cadena de suministro", "cadenas de suministro", "logistica", "cadena de distribucion"]
  },
  {
    id: "pensions",
    shape: "chain",
    title: "Cómo se financian las pensiones",
    nodes: [
      { label: "Trabajadores", icon: "users" },
      { label: "Seguridad Social", icon: "bank" },
      { label: "Pensionistas", icon: "heart" }
    ],
    go: ["cotizan", "pensión"],
    back: [],
    cats: ECO,
    words: ["pensiones", "pensionistas", "cotizaciones", "seguridad social"]
  },
  // ───────── política ─────────
  {
    id: "law",
    shape: "chain",
    title: "Cómo se aprueba una ley",
    nodes: [
      { label: "Propuesta", icon: "scroll" },
      { label: "Debate", icon: "users" },
      { label: "Votación", icon: "ballot" },
      { label: "Ley", icon: "flag" }
    ],
    go: ["se presenta", "se vota", "si pasa"],
    back: [],
    cats: ["politics", "society", "other", "world"],
    words: [
      "proyecto de ley",
      "proposicion de ley",
      "tramitacion parlamentaria",
      "aprobar una ley",
      "se aprueba la ley"
    ]
  },
  {
    id: "election",
    shape: "chain",
    title: "Del voto al escaño",
    nodes: [
      { label: "Votantes", icon: "users" },
      { label: "Urnas", icon: "ballot" },
      { label: "Escaños", icon: "building" }
    ],
    go: ["votan", "se cuentan"],
    back: [],
    cats: ["politics", "world", "society", "other"],
    words: ["escrutinio", "recuento de votos", "reparto de escanos", "ley d'hondt", "ley dhondt"]
  },
  // ───────── ciencia, salud y medio ambiente ─────────
  {
    id: "watercycle",
    shape: "cycle",
    title: "El ciclo del agua",
    nodes: [
      { label: "Evaporación", icon: "sun" },
      { label: "Nubes", icon: "cloud" },
      { label: "Lluvia", icon: "rain" },
      { label: "Ríos y mar", icon: "wave" }
    ],
    go: ["sube", "condensa", "cae", "fluye"],
    back: [],
    cats: ["science", "society", "other", "world", "local"],
    words: ["ciclo del agua", "evaporacion", "sequia", "sequias", "embalses"]
  },
  {
    id: "photosynthesis",
    shape: "hub",
    dir: "in",
    title: "La fotosíntesis",
    nodes: [
      { label: "Planta", icon: "plant" },
      { label: "Luz", icon: "sun" },
      { label: "Agua", icon: "droplet" },
      { label: "CO₂", icon: "cloud" }
    ],
    go: ["luz", "agua", "CO₂"],
    back: [],
    cats: ["science", "other"],
    words: ["fotosintesis"]
  },
  {
    id: "greenhouse",
    shape: "chain",
    title: "El efecto invernadero",
    nodes: [
      { label: "Sol", icon: "sun" },
      { label: "Tierra", icon: "earth" },
      { label: "Gases", icon: "cloud" }
    ],
    go: ["luz", "calor"],
    back: ["", "lo devuelven"],
    cats: ["science", "world", "society", "other", "politics"],
    words: ["efecto invernadero", "calentamiento global", "cambio climatico", "emisiones de co2"]
  },
  {
    id: "vaccine",
    shape: "chain",
    title: "Cómo actúa una vacuna",
    nodes: [
      { label: "Vacuna", icon: "syringe" },
      { label: "Defensas", icon: "shield" },
      { label: "Protección", icon: "heart" }
    ],
    go: ["entrena", "recuerda"],
    back: [],
    cats: ["science", "society", "other", "world", "local"],
    words: ["vacuna", "vacunas", "vacunacion", "inmunizacion"]
  },
  {
    id: "recycling",
    shape: "cycle",
    title: "El camino del reciclaje",
    nodes: [
      { label: "Uso", icon: "basket" },
      { label: "Contenedor", icon: "recycle" },
      { label: "Planta", icon: "factory" },
      { label: "Nuevo producto", icon: "package" }
    ],
    go: ["se tira", "se recoge", "se fabrica", "se usa"],
    back: [],
    cats: ["science", "society", "local", "other", "world"],
    words: ["reciclaje", "reciclar", "contenedor amarillo", "economia circular"]
  },
  {
    id: "renewables",
    shape: "chain",
    title: "De la energía renovable a tu casa",
    nodes: [
      { label: "Sol y viento", icon: "wind" },
      { label: "Red eléctrica", icon: "plug" },
      { label: "Tu casa", icon: "house" }
    ],
    go: ["energía", "luz"],
    back: [],
    cats: ["science", "economy", "society", "other", "world", "local"],
    words: [
      "energias renovables",
      "energia renovable",
      "placas solares",
      "energia solar",
      "energia eolica",
      "parque eolico",
      "fotovoltaica"
    ]
  },
  // ───────── deportes ─────────
  {
    id: "transfer",
    shape: "chain",
    title: "Cómo es un traspaso",
    nodes: [
      { label: "Club interesado", icon: "stadium" },
      { label: "Club actual", icon: "stadium" },
      { label: "Jugador", icon: "medal" }
    ],
    go: ["oferta", "acuerdo"],
    back: [],
    cats: ["sports"],
    words: ["traspaso", "fichaje", "fichajes", "clausula de rescision", "mercado de fichajes"]
  }
];
