import { round3 as r3 } from "@cms/domain/num";
export { r3 };

export const R = Math.round;

export type Rec = Record<string, unknown>;

export interface Tw {
  p: string;
  f?: number;
  t: number;
  at: number;
  d: number;
  e: string;
  rep?: number;
  yoyo?: boolean;
}

export interface N {
  id?: string;
  k: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  ox?: number;
  oy?: number;
  st?: Rec;
  tw?: Tw[];
  vis?: [number, number];
  kids?: N[];
}

export interface NativePlan {
  version: 1;
  width: number;
  height: number;
  fps: number;
  duration: number;
  audio?: string;
  sfx?: { t: number; k: "whoosh" | "pop" | "hit" }[];
  root: N;
}
