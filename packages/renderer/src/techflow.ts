/**
 * Animaciones de concepto (tecnología aquí; conceptos cotidianos de economía, política, ciencia… en ./dailyflow.ts): en vez de un icono genérico, un esquema que se dibuja y se mueve (petición que viaja
 * del cliente al servidor y a la base de datos, tubería de integración continua…). Catálogo CERRADO de esquemas escritos a mano: la IA no los
 * escribe; el guion solo decide CUÁL se muestra (por palabras literales) y siempre se rotula «ILUSTRACIÓN».
 */
import { DAILY } from "./dailyflow.js";

export type FlowTone = "bad" | "good" | "neutral";
export interface FlowNode {
  label: string;
  /** Icono del catálogo (@cms/icons). */
  icon: string;
}
export interface FlowScene {
  id: string;
  /** Forma del esquema: cadena de nodos, concentrador (un nodo central y otros debajo), dos barras «antes / después» o ciclo (nodos en círculo). */
  shape: "chain" | "hub" | "bars" | "cycle";
  /** Barras: longitud relativa (0-1) y tono de cada una (rojo = malo, verde = bueno, azul = neutro). Por defecto 1 en rojo y 0,34 en verde. */
  bars?: { len: [number, number]; tone: [FlowTone, FlowTone] };
  /** Concentrador: «in» = los paquetes van de los nodos de abajo al central; «out» = del central hacia abajo. */
  dir?: "in" | "out";
  /** Rótulo de la escena («Cómo viaja una petición»). */
  title: string;
  /** Cadena: en orden. Concentrador: el [0] es el central. Barras: [0] «antes», [1] «después». */
  nodes: FlowNode[];
  /** Rótulo de la ida de cada tramo (nodes.length - 1). */
  go: string[];
  /** Rótulo de la vuelta de cada tramo (vacío = no hay vuelta). */
  back: string[];
  /** Palabra del guion que lo motivó (traza). */
  trigger: string;
}

export interface FlowDef extends Omit<FlowScene, "trigger"> {
  /** Palabras (minúscula, sin tildes) con las que el guion nombra el concepto. Han de ser inequívocas: un esquema equivocado confunde más que un icono. */
  words: string[];
  /** Categorías de noticia donde puede salir (por defecto, solo tecnología). */
  cats?: string[];
}
type Def = FlowDef;

const TECH: Def[] = [
  {
    id: "request",
    shape: "chain",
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
    id: "queue",
    shape: "chain",
    title: "Cola de mensajes",
    nodes: [
      { label: "Productor", icon: "laptop" },
      { label: "Cola", icon: "package" },
      { label: "Consumidor", icon: "cpu" }
    ],
    go: ["mensaje", "mensaje"],
    back: [],
    words: [
      "cola de mensajes",
      "colas de mensajes",
      "rabbitmq",
      "kafka",
      "mensajeria",
      "bullmq",
      "sqs",
      "asincrono",
      "asincronos",
      "asincrona"
    ]
  },
  {
    id: "mfe",
    shape: "hub",
    dir: "in",
    title: "Microfrontends",
    nodes: [
      { label: "Shell", icon: "monitor" },
      { label: "Catálogo", icon: "package" },
      { label: "Carrito", icon: "cloud" },
      { label: "Pagos", icon: "lock" }
    ],
    go: ["módulo", "módulo", "módulo"],
    back: [],
    words: [
      "microfrontend",
      "microfrontends",
      "micro frontend",
      "micro frontends",
      "module federation",
      "federation",
      "federacion nativa"
    ]
  },
  {
    id: "tree",
    shape: "hub",
    dir: "out",
    title: "Árbol de componentes",
    nodes: [
      { label: "App", icon: "tree" },
      { label: "Cabecera", icon: "laptop" },
      { label: "Lista", icon: "package" },
      { label: "Pie", icon: "link" }
    ],
    go: ["props", "props", "props"],
    back: [],
    words: ["arbol de componentes", "props", "estado compartido", "componentes hijos", "componente padre"]
  },
  {
    id: "perf",
    shape: "bars",
    title: "Antes y después de optimizar",
    nodes: [
      { label: "Antes", icon: "timer" },
      { label: "Después", icon: "bolt" }
    ],
    go: [],
    back: [],
    words: [
      "optimizar",
      "optimizacion",
      "optimizaciones",
      "lazy loading",
      "lazy",
      "carga inicial",
      "tiempo de carga",
      "bundle"
    ]
  },
  {
    id: "auth",
    shape: "chain",
    title: "Cómo funciona un login con token",
    nodes: [
      { label: "Usuario", icon: "users" },
      { label: "Autenticación", icon: "lock" },
      { label: "Recurso protegido", icon: "shield" }
    ],
    go: ["credenciales", "token"],
    back: [],
    words: [
      "autenticacion",
      "login",
      "jwt",
      "oauth",
      "token",
      "tokens",
      "contrasena",
      "contrasenas",
      "inicio de sesion"
    ]
  },
  {
    id: "cache",
    shape: "chain",
    title: "Cómo ayuda una caché",
    nodes: [
      { label: "Cliente", icon: "laptop" },
      { label: "Caché", icon: "bolt" },
      { label: "Base de datos", icon: "database" }
    ],
    go: ["consulta", "si no está"],
    back: ["dato", "dato"],
    words: ["cache", "caches", "redis", "memcached", "cdn"]
  },
  {
    id: "balancer",
    shape: "hub",
    dir: "out",
    title: "Un balanceador reparte la carga",
    nodes: [
      { label: "Balanceador", icon: "network" },
      { label: "Servidor 1", icon: "cpu" },
      { label: "Servidor 2", icon: "cpu" },
      { label: "Servidor 3", icon: "cpu" }
    ],
    go: ["petición", "petición", "petición"],
    back: [],
    words: ["balanceador", "balanceo", "load balancer", "escalado horizontal", "escalar horizontalmente"]
  },
  {
    id: "cicd",
    shape: "chain",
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

const DEFS: Def[] = [...TECH, ...DAILY];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Esquema que mejor encaja con el guion (el de la mención más temprana entre los que casan) o undefined. */
export function detectFlow(text: string, cat?: string): FlowScene | undefined {
  const t = " " + norm(text).replace(/[^a-z0-9/-]+/g, " ") + " ";
  let best: { d: Def; at: number; hit: string } | undefined;
  for (const d of DEFS) {
    if (cat && !(d.cats ?? ["technology"]).includes(cat)) continue;
    for (const w of d.words) {
      const at = t.indexOf(` ${w} `);
      if (at >= 0 && (!best || at < best.at)) best = { d, at, hit: w };
    }
  }
  if (!best) return undefined;
  const { words: _w, ...rest } = best.d;
  return { ...rest, trigger: best.hit };
}
