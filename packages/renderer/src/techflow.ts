/**
 * Animaciones de concepto para noticias de tecnología: en vez de un icono genérico, un esquema que se dibuja y se mueve (petición que viaja
 * del cliente al servidor y a la base de datos, tubería de integración continua…). Catálogo CERRADO de esquemas escritos a mano: la IA no los
 * escribe; el guion solo decide CUÁL se muestra (por palabras literales) y siempre se rotula «ILUSTRACIÓN».
 */
export interface FlowNode {
  label: string;
  /** Icono del catálogo (@cms/icons). */
  icon: string;
}
export interface FlowScene {
  id: string;
  /** Rótulo de la escena («Cómo viaja una petición»). */
  title: string;
  nodes: FlowNode[];
  /** Rótulo de la ida de cada tramo (nodes.length - 1). */
  go: string[];
  /** Rótulo de la vuelta de cada tramo (vacío = no hay vuelta). */
  back: string[];
  /** Palabra del guion que lo motivó (traza). */
  trigger: string;
}

interface Def extends Omit<FlowScene, "trigger"> {
  words: string[];
}

const DEFS: Def[] = [
  {
    id: "request",
    title: "Cómo viaja una petición",
    nodes: [
      { label: "Cliente", icon: "laptop" },
      { label: "Servidor", icon: "cpu" },
      { label: "Base de datos", icon: "database" }
    ],
    go: ["petición", "consulta"],
    back: ["respuesta", "datos"],
    words: [
      "api",
      "backend",
      "endpoint",
      "rest",
      "peticion",
      "peticiones",
      "http",
      "servidor",
      "cliente-servidor",
      "graphql"
    ]
  },
  {
    id: "cicd",
    title: "De tu código a producción",
    nodes: [
      { label: "Código", icon: "package" },
      { label: "Pruebas", icon: "shield" },
      { label: "Despliegue", icon: "rocket" }
    ],
    go: ["commit", "si pasa"],
    back: [],
    words: [
      "ci/cd",
      "cicd",
      "pipeline",
      "pipelines",
      "integracion continua",
      "despliegue continuo",
      "github actions",
      "devops"
    ]
  }
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Esquema que mejor encaja con el guion (el de la mención más temprana entre los que casan) o undefined. */
export function detectFlow(text: string): FlowScene | undefined {
  const t = " " + norm(text).replace(/[^a-z0-9/-]+/g, " ") + " ";
  let best: { d: Def; at: number; hit: string } | undefined;
  for (const d of DEFS) {
    for (const w of d.words) {
      const at = t.indexOf(` ${w} `);
      if (at >= 0 && (!best || at < best.at)) best = { d, at, hit: w };
    }
  }
  if (!best) return undefined;
  const { words: _w, ...rest } = best.d;
  return { ...rest, trigger: best.hit };
}
