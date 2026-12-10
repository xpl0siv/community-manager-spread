import type { PlannedScene } from "./scenes.js";

/**
 * EL CAMARÓGRAFO. Trabaja con el guionista (qué se dice) y el director (qué escena toca) y decide CÓMO se mira cada escena, con el
 * vocabulario del lenguaje cinematográfico: tamaño de plano (valor de plano), ángulo y movimiento de cámara. Es determinista, sin IA.
 *
 * Núcleo de la teoría que aplica:
 *  - TAMAÑO (referencia: la figura humana; aquí, cuánto «nos acercamos» a lo que cuenta la escena):
 *      descriptivos/abiertos (GPG, PG, PE): sitúan, abren y cierran escenas («establishing shot»);
 *      narrativos/intermedios (PA, PM, PMC): muestran la acción;
 *      expresivos/cerrados (PP, PPP, PD): énfasis y emoción; el detalle destaca lo que pasaría desapercibido.
 *  - ÁNGULO: normal = neutral; picado = inferior, frágil (caídas, pérdidas); contrapicado = ensalza y magnifica (subidas, récords);
 *      cenital = vista desde arriba, panorámica de datos/mapas; holandés (aberrante) = inestabilidad, alerta.
 *  - MOVIMIENTO (travelling): acercarse (push-in) concentra la atención; alejarse (pull-out) revela el contexto; paneo/inclinación
 *      aportan variedad. Un plano puede empezar cerrado y abrirse («de la cerradura a la casa») o al revés.
 *  - RITMO: nada se repite dos veces seguidas; los ángulos marcados son la excepción (no más de uno cada tres escenas).
 *
 * LÍMITES de implementación (el motor es 2D y rápido): todo se reduce a una transformación animada del grupo de la escena (escala,
 * desplazamiento, rotación). No hay 3D ni trabajo por píxel: el coste por fotograma es el de unos pocos tweens. Los ángulos picado y
 * contrapicado son APROXIMACIONES 2D (compresión/estiramiento vertical), no perspectiva real. Se mantiene suave en escenas con
 * texto para no comprometer la legibilidad.
 */
export type ShotSize = "GPG" | "PG" | "PE" | "PA" | "PM" | "PMC" | "PP" | "PPP" | "PD";
export type Angle = "normal" | "picado" | "contrapicado" | "cenital" | "holandes";
export type Move = "static" | "push-in" | "pull-out" | "pan-left" | "pan-right" | "tilt-up" | "tilt-down";

export interface Shot {
  size: ShotSize;
  angle: Angle;
  move: Move;
  /** Intensidad del movimiento, 0..1 (menor en escenas con mucho texto o muy cortas). */
  amount: number;
  /** Motivo (para el registro y las pruebas), en el vocabulario del oficio. */
  why: string;
}

/** Zoom base de cada valor de plano (1 = encuadre completo de la escena). Rango corto: el contenido no debe recortarse. */
export const SIZE_SCALE: Record<ShotSize, number> = {
  GPG: 0.92,
  PG: 0.95,
  PE: 0.98,
  PA: 1,
  PM: 1.02,
  PMC: 1.035,
  PP: 1.05,
  PPP: 1.07,
  PD: 1.09
};
export const SIZE_GROUP: Record<ShotSize, "descriptivo" | "narrativo" | "expresivo"> = {
  GPG: "descriptivo",
  PG: "descriptivo",
  PE: "descriptivo",
  PA: "narrativo",
  PM: "narrativo",
  PMC: "narrativo",
  PP: "expresivo",
  PPP: "expresivo",
  PD: "expresivo"
};

/** Escenas con mucho texto o varias tarjetas: la cámara casi no se mueve y no se acerca (legibilidad). */
const TEXTY = new Set([
  "compare",
  "summary",
  "databars",
  "rank",
  "table",
  "round",
  "moves",
  "crests",
  "venue",
  "recap",
  "preview",
  "fact",
  "person",
  "quote",
  "steps",
  "score",
  "indic"
]);
const OPENING = new Set(["place", "travel", "orbit", "quake", "local", "chart"]);
const EMPHASIS = new Set(["stat", "change", "headline", "alert"]);

/** Plano «natural» de una escena según lo que cuenta (función narrativa), antes de aplicar las reglas de ritmo. */
function base(sc: PlannedScene, first: boolean, last: boolean): Pick<Shot, "size" | "angle" | "move" | "why"> {
  if (sc.layout === "cta")
    return { size: "PP", angle: "normal", move: "push-in", why: "llamada a la acción: primer plano, se acerca" };
  if (sc.layout === "summary")
    return { size: "PM", angle: "normal", move: "static", why: "resumen: plano medio estable, se lee bien" };
  if (sc.layout === "databars")
    return { size: "PM", angle: "cenital", move: "static", why: "datos: vista cenital estable" };
  if (sc.layout === "change") {
    const up = (sc.value ?? 0) >= (sc.from ?? 0);
    return {
      size: "PP",
      angle: up ? "contrapicado" : "picado",
      move: "push-in",
      why: up ? "sube: contrapicado, se magnifica" : "baja: picado, se ve frágil"
    };
  }
  if (sc.layout === "rise") return { size: "PM", angle: "contrapicado", move: "push-in", why: "subida: contrapicado" };
  if (sc.layout === "fall") return { size: "PM", angle: "picado", move: "pull-out", why: "caída: picado y se aleja" };
  if (sc.layout === "alert")
    return { size: "PP", angle: "holandes", move: "push-in", why: "alerta: plano holandés, inestabilidad" };
  if (sc.layout === "flow")
    return { size: "PM", angle: "normal", move: "push-in", why: "esquema: plano medio que se acerca despacio" };
  if (sc.layout === "code")
    return {
      size: "PM",
      angle: "normal",
      move: "push-in",
      why: "código: plano medio que se acerca despacio a la ventana"
    };
  if (sc.layout === "concept")
    return {
      size: "PM",
      angle: "normal",
      move: "push-in",
      why: "concepto: plano medio que se acerca despacio al gráfico"
    };
  if (sc.layout === "quake" || sc.layout === "map")
    return { size: "PG", angle: "cenital", move: "pull-out", why: "mapa: cenital, se abre para situar" };
  if (OPENING.has(sc.layout) || first)
    return {
      size: first ? "PG" : "GPG",
      angle: "normal",
      move: "pull-out",
      why: first ? "apertura: plano general que sitúa" : "lugar: gran plano general, revela el contexto"
    };
  if (EMPHASIS.has(sc.layout))
    return { size: "PP", angle: "normal", move: "push-in", why: "cifra: primer plano, concentra la atención" };
  if (TEXTY.has(sc.layout))
    return { size: "PM", angle: "normal", move: "static", why: "texto/tarjetas: plano medio casi estático" };
  if (last) return { size: "PMC", angle: "normal", move: "push-in", why: "cierre: se acerca" };
  return { size: "PA", angle: "normal", move: "push-in", why: "acción: plano americano con travelling suave" };
}

const SPICE: Move[] = ["pan-left", "pan-right", "tilt-up"];

/**
 * Plan de cámara de todo el vídeo (una `Shot` por escena, en el mismo orden). Reglas de ritmo: (1) no se repite (tamaño, movimiento) dos
 * escenas seguidas; (2) como mucho un ángulo marcado cada tres escenas (salvo `change`, que lo pide el dato); (3) las escenas cortas
 * se mueven menos; (4) en escenas con texto el movimiento es mínimo.
 */
export function planCamera(scenes: PlannedScene[]): Shot[] {
  const out: Shot[] = [];
  let spice = 0;
  scenes.forEach((sc, k) => {
    const dur = Math.max(0.5, sc.end - sc.start);
    const b = base(sc, k === 0, k === scenes.length - 1);
    let { size, angle, move } = b;
    const prev = out[k - 1];
    // (2) ángulos marcados: el último cuenta; salvo los que pide el dato (change) y las alertas
    const recentMarked = out.slice(Math.max(0, k - 2)).some((s) => s.angle !== "normal");
    if (angle !== "normal" && recentMarked && sc.layout !== "change" && sc.layout !== "alert") angle = "normal";
    // (1) variedad: si repite el mismo plano y movimiento, se cambia el movimiento (la «sal» alterna paneo/inclinación)
    if (prev && prev.size === size && prev.move === move && move !== "static") {
      move = move === "push-in" ? "pull-out" : SPICE[spice++ % SPICE.length]!;
      if (SIZE_GROUP[size] === "expresivo" && move === "pull-out") size = "PMC";
    }
    if (prev && prev.size === size && prev.move === "static" && move === "static") size = size === "PM" ? "PMC" : "PM";
    // (3)+(4) intensidad
    let amount = TEXTY.has(sc.layout) && sc.layout !== "change" ? 0.35 : 1;
    if (dur < 2) amount *= 0.6;
    else if (dur > 5) amount = Math.min(1, amount * 1.15);
    if (sc.layout === "databars") move = "static";
    out.push({ size, angle, move, amount: +amount.toFixed(2), why: b.why });
  });
  return out;
}

/** Transformación del grupo de la escena: valores inicial y final de escala, desplazamiento (fracción del ancho/alto) y rotación (grados). */
export interface CamPose {
  scale: number;
  scaleY: number;
  x: number;
  y: number;
  rotation: number;
}
export function shotPoses(shot: Shot, W: number, H: number): { from: CamPose; to: CamPose } {
  // el tamaño de plano también se modera en escenas con texto; un plano estático de esas escenas no se amplía (sin reescalado: coste cero)
  const s0 =
    shot.move === "static" && shot.amount <= 0.4 ? 1 : 1 + (SIZE_SCALE[shot.size] - 1) * (0.5 + 0.5 * shot.amount);
  const dz = 0.03 * shot.amount; // recorrido del travelling (el zoom total no pasa de ≈ 1,12: el escenario recorta lo que se sale)
  const pan = W * 0.018 * shot.amount;
  const tilt = H * 0.012 * shot.amount;
  const pose = (scale: number, x = 0, y = 0): CamPose => ({ scale, scaleY: 1, x, y, rotation: 0 });
  let from = pose(s0),
    to = pose(s0);
  switch (shot.move) {
    case "push-in":
      to = pose(s0 * (1 + dz));
      break;
    case "pull-out":
      from = pose(s0 * (1 + dz));
      break;
    case "pan-left":
      from = pose(s0, pan);
      to = pose(s0, -pan);
      break;
    case "pan-right":
      from = pose(s0, -pan);
      to = pose(s0, pan);
      break;
    case "tilt-up":
      from = pose(s0, 0, tilt);
      to = pose(s0, 0, -tilt);
      break;
    case "tilt-down":
      from = pose(s0, 0, -tilt);
      to = pose(s0, 0, tilt);
      break;
    default:
      break;
  }
  // ángulo (aproximación 2D): picado comprime en vertical y baja un poco; contrapicado estira y sube; holandés inclina; cenital deriva
  const a = shot.amount;
  const apply = (p: CamPose, f: number): CamPose => {
    switch (shot.angle) {
      case "picado":
        return { ...p, scaleY: 1 - 0.035 * a, y: p.y + H * 0.008 * a };
      case "contrapicado":
        return { ...p, scaleY: 1 + 0.035 * a, y: p.y - H * 0.008 * a };
      case "holandes":
        return { ...p, rotation: 3.5 * Math.min(1, 0.4 + a) * (f ? 1 : 0.8) };
      case "cenital":
        return { ...p, rotation: f ? 1.2 * a : 0 };
      default:
        return p;
    }
  };
  return { from: apply(from, 0), to: apply(to, 1) };
}

/** Escala base del valor de plano (1 en planos estáticos de texto: sin reescalado). */
export const baseScale = (shot: Shot) =>
  shot.move === "static" && shot.amount <= 0.4 ? 1 : 1 + (SIZE_SCALE[shot.size] - 1) * (0.5 + 0.5 * shot.amount);

/**
 * CÁMARA DE LLEGADA (coste casi nulo). El plano (tamaño, movimiento y ángulo) se ve como una «llegada» de ≈ 1 s: la escena entra desde su pose
 * inicial (más lejos o más cerca, algo desplazada) y se ASIENTA en el encuadre completo (escala 1, sin desplazamiento), donde se queda. Mientras
 * la escena está asentada se dibuja sin remuestrear (camino rápido), así que la cámara cuesta solo durante ese segundo en vez de en cada
 * fotograma, y el texto se lee nítido (un sprite reescalado se suaviza). El ángulo (picado, contrapicado, holandés, cenital) sí persiste: es
 * un rasgo de la escena y se limita a una de cada tres.
 */
export function settlePoses(shot: Shot, W: number, H: number): { from: CamPose; to: CamPose } {
  const b = shotPoses(shot, W, H);
  const s0 = baseScale(shot);
  const k = 0.045 * shot.amount; // recorrido de la llegada (≈ 4 % como máximo)
  const fromScale = shot.move === "push-in" ? s0 * (1 - k) : shot.move === "pull-out" ? s0 * (1 + k) : s0;
  const angleY =
    shot.angle === "picado" ? H * 0.008 * shot.amount : shot.angle === "contrapicado" ? -H * 0.008 * shot.amount : 0;
  return {
    from: { ...b.from, scale: fromScale, x: b.from.x * 1.5, y: b.from.y * 1.5 },
    to: { scale: 1, scaleY: b.to.scaleY, x: 0, y: angleY, rotation: b.to.rotation }
  };
}

/** Texto corto del plano para el registro: «PG · contrapicado · push-in». */
export const shotLabel = (s: Shot) => `${s.size} · ${s.angle} · ${s.move}`;

/**
 * TRANSICIONES coordinadas con la cámara. El camarógrafo mira el plano que sale y el que entra (y qué cuenta la escena que entra,
 * según el director) y elige cómo se pasa de una a otra, como en un editor de vídeo («Atenuaciones y desenfoques»):
 *  - entra la llamada a la acción → «quemar» (sobreexposición cálida: energía para el cierre);
 *  - entra el resumen → fundido en negro (cierra el hilo);
 *  - entra un lugar/mapa/gráfico → desenfoque que se aclara («se enfoca»: se pasa de lo narrado a lo mostrado);
 *  - entra una cifra o alerta (primer plano) → fundido en blanco (golpe de luz que subraya el dato);
 *  - salto de tamaño de plano de 3 o más escalones (p. ej. plano general → primer plano) → mosaico;
 *  - cambio a un ángulo marcado (cenital o holandés) → bandas horizontales.
 * Ritmo: no más de una transición especial cada ~3,5 s, nunca la misma dos veces seguidas y nunca en la primera escena.
 * Devuelve, por escena, la transición con la que ENTRA (undefined = la de siempre: fundido/empuje/zoom/barrido).
 */
export type TransitionFx = "mosaic" | "blur" | "dip-black" | "dip-white" | "burn" | "bands";
const SIZE_ORDER: ShotSize[] = ["GPG", "PG", "PE", "PA", "PM", "PMC", "PP", "PPP", "PD"];
const PLACE_LIKE = new Set(["map", "quake", "local", "chart", "place"]);
export function planTransitions(scenes: PlannedScene[], shots: Shot[]): (TransitionFx | undefined)[] {
  const out: (TransitionFx | undefined)[] = scenes.map(() => undefined);
  let lastAt = -Infinity,
    lastFx: TransitionFx | undefined;
  for (let n = 1; n < scenes.length; n++) {
    const sc = scenes[n]!,
      prev = shots[n - 1],
      cur = shots[n];
    if (!cur || sc.start - lastAt < 3.5) continue;
    let fx: TransitionFx | undefined;
    if (sc.layout === "cta") fx = "burn";
    else if (sc.layout === "summary") fx = "dip-black";
    else if (PLACE_LIKE.has(sc.layout)) fx = "blur";
    else if (EMPHASIS.has(sc.layout)) fx = "dip-white";
    else if (prev && Math.abs(SIZE_ORDER.indexOf(cur.size) - SIZE_ORDER.indexOf(prev.size)) >= 3) fx = "mosaic";
    else if (cur.angle === "holandes" || (cur.angle === "cenital" && prev?.angle !== "cenital")) fx = "bands";
    if (!fx || fx === lastFx) continue;
    out[n] = fx;
    lastAt = sc.start;
    lastFx = fx;
  }
  return out;
}
