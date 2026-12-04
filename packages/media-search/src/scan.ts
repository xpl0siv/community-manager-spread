/**
 * Escáner lineal de HTML/XML para texto NO confiable. Sustituye a las expresiones regulares perezosas (`[\s\S]*?`), que con
 * etiquetas sin cerrar cuestan O(n²). Aquí cada búsqueda con `indexOf` recuerda si ya no quedan cierres, así que el total es O(n).
 * No es un parser HTML completo: solo localiza bloques `<etiqueta ...>...</etiqueta>` (primer cierre, como el regex perezoso).
 */
export interface Block {
  attrs: string;
  inner: string;
  selfClosing: boolean;
}

const isBoundary = (c: string | undefined) =>
  c === ">" || c === "/" || c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";

/** Recorre los bloques `<name ...>inner</name>`; si falta el cierre, el resto se ignora (no hay más cierres posibles). */
export function* blocks(s: string, name: string): Generator<Block> {
  const lc = s.toLowerCase(),
    open = `<${name.toLowerCase()}`,
    close = `</${name.toLowerCase()}`;
  let pos = 0;
  for (;;) {
    const i = lc.indexOf(open, pos);
    if (i < 0) return;
    if (!isBoundary(lc[i + open.length])) {
      pos = i + open.length;
      continue;
    }
    const gt = lc.indexOf(">", i + open.length);
    if (gt < 0) return;
    const attrs = s.slice(i + open.length, gt);
    if (attrs.endsWith("/")) {
      yield { attrs, inner: "", selfClosing: true };
      pos = gt + 1;
      continue;
    }
    const c = lc.indexOf(close, gt + 1);
    if (c < 0) return;
    yield { attrs, inner: s.slice(gt + 1, c), selfClosing: false };
    const end = lc.indexOf(">", c);
    pos = end < 0 ? c + close.length : end + 1;
  }
}

export const firstBlock = (s: string, name: string): Block | undefined => {
  for (const b of blocks(s, name)) return b;
  return undefined;
};

/** Primer valor de un atributo (`name="..."` o `name='...'`) dentro de la cadena de atributos de una etiqueta. */
export function attr(attrs: string, name: string): string | undefined {
  const lc = attrs.toLowerCase(),
    key = `${name.toLowerCase()}=`;
  let pos = 0;
  for (;;) {
    const i = lc.indexOf(key, pos);
    if (i < 0) return undefined;
    const q = attrs[i + key.length];
    const before = i === 0 ? " " : attrs[i - 1]!;
    if ((q === '"' || q === "'") && !/[\w:-]/.test(before)) {
      const e = attrs.indexOf(q, i + key.length + 1);
      return e < 0 ? undefined : attrs.slice(i + key.length + 1, e);
    }
    pos = i + key.length;
  }
}

/** Atributos de todas las etiquetas de apertura `<name ...>` (sin leer el contenido). */
export function* openTags(s: string, name: string): Generator<string> {
  const lc = s.toLowerCase(),
    open = `<${name.toLowerCase()}`;
  let pos = 0;
  for (;;) {
    const i = lc.indexOf(open, pos);
    if (i < 0) return;
    if (!isBoundary(lc[i + open.length])) {
      pos = i + open.length;
      continue;
    }
    const gt = lc.indexOf(">", i + open.length);
    if (gt < 0) return;
    yield s.slice(i + open.length, gt);
    pos = gt + 1;
  }
}

/** Elimina los bloques `<name>…</name>` de las etiquetas dadas (los que no cierran se dejan; sus etiquetas las quita `stripTags`). */
export function removeBlocks(s: string, names: readonly string[]): string {
  let out = s;
  for (const n of names) {
    const lc = out.toLowerCase(),
      open = `<${n}`,
      close = `</${n}`;
    let pos = 0,
      last = 0,
      res = "";
    for (;;) {
      const i = lc.indexOf(open, pos);
      if (i < 0) break;
      if (!isBoundary(lc[i + open.length])) {
        pos = i + open.length;
        continue;
      }
      const gt = lc.indexOf(">", i + open.length);
      if (gt < 0) break;
      const c = lc.indexOf(close, gt + 1);
      if (c < 0) break;
      const end = lc.indexOf(">", c);
      res += out.slice(last, i) + " ";
      last = pos = end < 0 ? out.length : end + 1;
    }
    out = last === 0 ? out : res + out.slice(last);
  }
  return out;
}

/** Quita comentarios `<!-- … -->` (un comentario sin cerrar corta el resto, como hacen los navegadores). */
export function removeComments(s: string): string {
  let i = s.indexOf("<!--");
  if (i < 0) return s;
  let out = "",
    last = 0;
  while (i >= 0) {
    out += s.slice(last, i) + " ";
    const e = s.indexOf("-->", i + 4);
    if (e < 0) return out;
    last = e + 3;
    i = s.indexOf("<!--", last);
  }
  return out + s.slice(last);
}

/** Quita etiquetas `<…>` sustituyéndolas por un espacio. Un `<` sin `>` posterior se conserva como texto. */
export function stripTags(s: string): string {
  let out = "",
    last = 0,
    pos = 0,
    noMoreGt = false;
  for (;;) {
    const i = s.indexOf("<", pos);
    if (i < 0 || noMoreGt) break;
    const next = s[i + 1];
    if (!next || !/[A-Za-z/!?]/.test(next)) {
      pos = i + 1;
      continue;
    }
    const gt = s.indexOf(">", i + 1);
    if (gt < 0) {
      noMoreGt = true;
      break;
    }
    out += s.slice(last, i) + " ";
    last = pos = gt + 1;
  }
  return out + s.slice(last);
}
