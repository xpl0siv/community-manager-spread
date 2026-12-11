import { toast } from "../../../core/dom.js";

/** Añade un fondo (máx. 3) o, si hay uno marcado con «Cambiar», lo SUSTITUYE (así se cambia solo una foto concreta). */
/** Índice del fondo que ya usa esa misma imagen (por foto del render, token, archivo o misma URL de origen), o -1. */
export const findBg = (ED, e) =>
  ED.D.pinned.findIndex(
    (p) =>
      (e.visual !== undefined && p.visual === e.visual) ||
      (e.token && p.token === e.token) ||
      (e.src && p.src && p.src === e.src)
  );

export const addBg = (ED, entry) => {
  const dup = ED.findBg(entry);
  if (dup >= 0 && dup !== ED.S.replace) {
    // misma imagen ya elegida por otra vía: un segundo clic la quita (no es un error)
    ED.D.pinned.splice(dup, 1);
    if (ED.S.replace > dup) ED.S.replace--;
    ED.paint();
    return toast("Foto quitada de los fondos");
  }
  if (ED.S.replace >= 0 && ED.S.replace < ED.D.pinned.length) {
    ED.D.pinned[ED.S.replace] = entry;
    ED.S.replace = -1;
    toast("Fondo sustituido (se guarda con «Guardar»)");
  } else if (ED.D.pinned.length < 3) ED.D.pinned.push(entry);
  else return toast("Máximo 3 fondos: usa «Cambiar» en uno para sustituirlo", true);
  ED.D.mode = "pinned";
  ED.paint();
};

export const changes = (ED) => {
  const c = {};
  if (ED.D.title !== ED.d.title) c.title = ED.D.title;
  if (ED.D.script !== ED.d.script) c.script = ED.D.script;
  if (ED.D.category !== ED.d.category) c.category = ED.D.category;
  const sc = ED.d.scenes.flatMap((s, i) =>
    s.editable && JSON.stringify(ED.D.scenes[i]) !== JSON.stringify(s.icons.map((x) => x.key))
      ? [{ index: i, icons: ED.D.scenes[i] }]
      : []
  );
  if (sc.length) c.scenes = sc;
  if (JSON.stringify(ED.D.imageQueries) !== JSON.stringify(ED.d.imageQueries)) c.imageQueries = ED.D.imageQueries;
  if (ED.D.parallax !== ED.d.parallax) c.parallax = ED.D.parallax;
  const pk = (p) =>
    p.token ? `t${p.token}` : p.file ? `f${p.file}` : p.visual !== undefined ? `v${p.visual}` : `k${p.keep}`;
  const pinSame = JSON.stringify(ED.D.pinned.map(pk)) === JSON.stringify(ED.d.pinned.map((p) => `k${p.index}`));
  if (ED.D.mode !== ED.d.imagesMode || (ED.D.mode === "pinned" && !pinSame))
    c.images = {
      mode: ED.D.mode,
      ...(ED.D.mode === "pinned"
        ? {
            pinned: ED.D.pinned.map((p) =>
              p.token
                ? { token: p.token }
                : p.file
                  ? { file: p.file }
                  : p.visual !== undefined
                    ? { visual: p.visual }
                    : { keep: p.keep }
            )
          }
        : {})
    };
  const ov = (o) => (o ? JSON.stringify([o.file, o.position, o.size, o.opacity ?? null]) : "");
  if (ov(ED.D.overlay) !== ov(ED.d.overlay))
    c.overlay = ED.D.overlay
      ? {
          file: ED.D.overlay.file,
          position: ED.D.overlay.position,
          size: ED.D.overlay.size,
          opacity: ED.D.overlay.opacity
        }
      : null;
  return c;
};
