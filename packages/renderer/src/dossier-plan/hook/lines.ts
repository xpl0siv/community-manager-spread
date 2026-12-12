/** Texto del gancho: cifra partida en prefijo/número/sufijo y titular cortado en líneas equilibradas. */

/** «×136», «+51 %», «−8,5 %» → prefijo, número (para el contador) y sufijo. Sin número, todo es prefijo. */
export function splitHookValue(v: string): { pre: string; num?: number; dec: number; suf: string } {
  const m = /^(\D*?)(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)(.*)$/.exec(v.trim());
  if (!m) return { pre: v, dec: 0, suf: "" };
  const raw = m[2]!;
  const dec = raw.includes(",") ? raw.split(",")[1]!.length : 0;
  return { pre: m[1]!, num: Number(raw.replace(/\./g, "").replace(",", ".")), dec, suf: m[3]! };
}

/** Une número + unidad («8,69 €», «51 %») y las palabras de una o dos letras con la siguiente («A 1.185 €»), para no separarlas. */
function glueUnits(h: string): string[] {
  const units: string[] = [];
  for (const t of h.split(/\s+/).filter(Boolean)) {
    if (units.length && /^(?:€|\$|%|pb)$/i.test(t)) units[units.length - 1] += ` ${t}`;
    else units.push(t);
  }
  const u: string[] = [];
  for (let i = 0; i < units.length; i++) {
    if (/^\p{L}{1,2}$/u.test(units[i]!) && i + 1 < units.length) {
      u.push(`${units[i]} ${units[i + 1]}`);
      i++;
    } else u.push(units[i]!);
  }
  return u;
}

/**
 * Corta el titular del gancho en líneas equilibradas SIN separar lo que va junto: número + unidad («8,69 €», «51 %») y las palabras de una o
 * dos letras con la siguiente («A 1.185 €», «DE 8,69 €»). Elige el corte con la línea más larga más corta (1, 2 o 3 líneas).
 */
export function hookLines(h: string, maxChars: number): string[] {
  const u = glueUnits(h);
  const join = (xs: string[]) => xs.join(" ");
  if (join(u).length <= maxChars || u.length < 2) return [join(u)];
  let best: string[] = [join(u)];
  let score = Infinity;
  const tryCut = (cuts: number[]) => {
    const ls: string[] = [];
    let s0 = 0;
    for (const c of [...cuts, u.length]) {
      ls.push(join(u.slice(s0, c)));
      s0 = c;
    }
    const mx = Math.max(...ls.map((l) => l.length));
    const sc = (mx > maxChars ? 10_000 : 0) + ls.length * 100 + mx; // primero que quepa, luego menos líneas, luego la más equilibrada
    if (sc < score) [score, best] = [sc, ls];
  };
  for (let i = 1; i < u.length; i++) {
    tryCut([i]);
    for (let j = i + 1; j < u.length; j++) tryCut([i, j]);
  }
  return best;
}
