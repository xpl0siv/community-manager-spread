/** Sistema de diseño de las composiciones: paletas, estados de ánimo (movimiento) y transiciones. Todo son constantes fijas. */

export type PaletteName =
  | "teal"
  | "amber"
  | "crimson"
  | "azure"
  | "violet"
  | "emerald"
  | "slate"
  | "gold"
  | "pantone"
  | "angular"
  | "typescript"
  | "terminal";
export type MoodName = "serious" | "urgent" | "calm" | "energetic" | "positive" | "somber";
export type TransitionName = "fade" | "push" | "zoom" | "wipe";
export type BackdropName = "aurora" | "grid" | "rays" | "dots" | "waves" | "spotlight";

export interface Pal {
  name: PaletteName;
  a: string; // acento principal
  b: string; // acento secundario
  bg0: string; // fondo oscuro (arriba)
  bg1: string; // fondo oscuro (abajo)
  ink: string;
  dim: string;
  good: string;
  bad: string;
}

const BASE = { ink: "#f8fafc", dim: "#a9b4c8", good: "#34d399", bad: "#fb7185" };
export const PALETTES: Record<PaletteName, Pal> = {
  teal: { name: "teal", a: "#2dd4bf", b: "#38bdf8", bg0: "#04201f", bg1: "#0a3f4a", ...BASE },
  amber: { name: "amber", a: "#fbbf24", b: "#fb923c", bg0: "#241403", bg1: "#4a2a08", ...BASE },
  crimson: { name: "crimson", a: "#fb7185", b: "#f43f5e", bg0: "#2a0710", bg1: "#4d0f22", ...BASE },
  azure: { name: "azure", a: "#60a5fa", b: "#818cf8", bg0: "#08122b", bg1: "#14295f", ...BASE },
  violet: { name: "violet", a: "#c4b5fd", b: "#f472b6", bg0: "#1a0b2e", bg1: "#35195f", ...BASE },
  emerald: { name: "emerald", a: "#34d399", b: "#a3e635", bg0: "#04211a", bg1: "#0b4030", ...BASE },
  slate: { name: "slate", a: "#94a3b8", b: "#e2e8f0", bg0: "#0b1220", bg1: "#1c2a42", ...BASE },
  // formato de bolsa («porquecae»): marino muy oscuro con acento dorado; verde y rojo vivos para subidas y bajadas
  gold: {
    name: "gold",
    a: "#f5c542",
    b: "#e8a317",
    bg0: "#060a14",
    bg1: "#0d1730",
    ink: "#f8fafc",
    dim: "#9aa6bd",
    good: "#22d17a",
    bad: "#ff4d5e"
  },
  /**
   * «Pantone bolsa»: colores del año de Pantone con lectura de mercado (valores de pantalla aproximados, ver V-280).
   * Fondo: Classic Blue 19-4052 (2020) en profundidad; sube: Emerald 17-5641 (2013); baja: Viva Magenta 18-1750 (2023);
   * acento: Illuminating 13-0647 (2021, el ámbar/amarillo de los terminales); secundario: Aqua Splash 14-4812 (2027).
   * Contraste sobre bg0: Emerald ≈ 5:1; Viva Magenta ≈ 3:1 (solo cifras y etiquetas grandes/negrita, como se usa).
   */
  // paletas de tutoriales de tecnología: fondo y acentos tomados del color de marca del logotipo
  angular: { name: "angular", a: "#fb43e4", b: "#f31445", bg0: "#1a0614", bg1: "#3d0a2e", ...BASE },
  // terminal de datos financieros: fondo casi negro (Bloomberg/TradingView), ámbar de terminal, velas verde azulado y rojo (convención de Wall Street: verde sube, rojo baja)
  terminal: {
    name: "terminal",
    a: "#ffb000",
    b: "#4fc3f7",
    bg0: "#0b0e14",
    bg1: "#131722",
    ink: "#e8eaed",
    dim: "#8a93a6",
    good: "#26a69a",
    bad: "#ef5350"
  },
  typescript: { name: "typescript", a: "#6aa8ee", b: "#3178c6", bg0: "#06122a", bg1: "#0f2d5c", ...BASE },
  pantone: {
    name: "pantone",
    a: "#F5DF4D",
    b: "#85CED1",
    bg0: "#040E1F",
    bg1: "#0B2A4D",
    ink: "#f8fafc",
    dim: "#a9b8cf",
    good: "#009B77",
    bad: "#BB2649"
  }
};

const CATEGORY_PALETTE: Record<string, PaletteName> = {
  economy: "emerald",
  politics: "azure",
  society: "violet",
  local: "amber",
  sports: "emerald",
  technology: "teal",
  world: "azure",
  culture: "violet",
  science: "teal",
  other: "slate"
};

export function pickPalette(requested: string | undefined, category: string | undefined, urgent: boolean): Pal {
  if (requested && requested in PALETTES) return PALETTES[requested as PaletteName];
  if (urgent) return PALETTES.crimson;
  return PALETTES[CATEGORY_PALETTE[category ?? "other"] ?? "slate"];
}

export interface Mood {
  name: MoodName;
  /** curvas de entrada */
  ease: string;
  pop: string;
  /** multiplica las duraciones (menor = más ágil) */
  speed: number;
  /** amplitud de los movimientos de reposo */
  amp: number;
  /** transición por defecto entre escenas */
  transition: TransitionName;
  /** fondo por defecto */
  backdrop: BackdropName;
}

export const MOODS: Record<MoodName, Mood> = {
  serious: {
    name: "serious",
    ease: "power3.out",
    pop: "back.out(1.4)",
    speed: 1,
    amp: 0.7,
    transition: "push",
    backdrop: "aurora"
  },
  urgent: {
    name: "urgent",
    ease: "power4.out",
    pop: "back.out(2.4)",
    speed: 0.8,
    amp: 1,
    transition: "wipe",
    backdrop: "rays"
  },
  calm: {
    name: "calm",
    ease: "sine.out",
    pop: "power2.out",
    speed: 1.25,
    amp: 1,
    transition: "fade",
    backdrop: "waves"
  },
  energetic: {
    name: "energetic",
    ease: "expo.out",
    pop: "back.out(2.6)",
    speed: 0.85,
    amp: 1.3,
    transition: "zoom",
    backdrop: "grid"
  },
  positive: {
    name: "positive",
    ease: "power3.out",
    pop: "back.out(1.9)",
    speed: 1,
    amp: 1.1,
    transition: "zoom",
    backdrop: "dots"
  },
  somber: {
    name: "somber",
    ease: "power2.out",
    pop: "power2.out",
    speed: 1.35,
    amp: 0.4,
    transition: "fade",
    backdrop: "spotlight"
  }
};

export function pickMood(requested: string | undefined, category: string | undefined, urgency: number): Mood {
  if (requested && requested in MOODS) return MOODS[requested as MoodName];
  if (urgency >= 0.8) return MOODS.urgent;
  if (category === "sports") return MOODS.energetic;
  return MOODS.serious;
}

export const pickTransition = (requested: string | undefined, mood: Mood): TransitionName =>
  requested && ["fade", "push", "zoom", "wipe"].includes(requested) ? (requested as TransitionName) : mood.transition;

export const pickBackdrop = (requested: string | undefined, mood: Mood): BackdropName =>
  requested && ["aurora", "grid", "rays", "dots", "waves", "spotlight"].includes(requested)
    ? (requested as BackdropName)
    : mood.backdrop;

/** Generador pseudoaleatorio determinista (el render debe ser reproducible: nada de Math.random). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
