import { api } from "../../../core/api.js";
import { bar, el } from "../../../core/dom.js";
import { setRoute } from "../../../core/router.js";
import * as stateMod from "./state.js";
import * as syncMod from "./sync.js";
import * as fieldMod from "./fields.js";
import * as publishMod from "./publish.js";
import * as coverMod from "./cover.js";
import * as barMod from "./bar.js";
import * as overlayMod from "./overlay.js";
import * as paintMod from "./paint.js";

export const showEditor = async (VS, id) => {
  clearInterval(VS.timer);
  setRoute("videos", id);
  let d = await api(`/v1/admin/videos/${id}`);
  let D; // borrador editable
  const fresh = () => {
    D = {
      title: d.title,
      script: d.script,
      category: d.category,
      scenes: d.scenes.map((s) => s.icons.map((i) => i.key)),
      imageQueries: [...d.imageQueries],
      mode: d.imagesMode,
      parallax: d.parallax,
      pinned: d.pinned.map((p) => ({
        keep: p.index,
        own: p.own,
        thumb: p.thumb,
        src: p.src,
        provider: p.provider,
        creator: p.creator,
        license: p.license
      })),
      overlay: d.overlay
        ? {
            file: d.overlay.file,
            position: d.overlay.position,
            size: d.overlay.size,
            opacity: d.overlay.opacity,
            preview: d.overlay.preview
          }
        : null
    };
  };
  fresh();
  const iconSvgs = new Map(d.scenes.flatMap((s) => s.icons.map((i) => [i.key, i.svg])));
  const S = { openPicker: -1, results: null, warn: [], q: "", busy: false, iconRes: [], replace: -1 };
  /** Añade un fondo (máx. 3) o, si hay uno marcado con «Cambiar», lo SUSTITUYE (así se cambia solo una foto concreta). */
  /** Índice del fondo que ya usa esa misma imagen (por foto del render, token, archivo o misma URL de origen), o -1. */
  const findBg = (e) => stateMod.findBg(ED, e);
  const addBg = (entry) => stateMod.addBg(ED, entry);
  const changes = () => stateMod.changes(ED);
  const dirty = () => Object.keys(changes()).length > 0;
  const save = (regen) => syncMod.save(ED, id, regen);
  let polling = false; // una consulta lenta no se solapa con la siguiente (evita el aviso «Vídeo regenerado» duplicado)
  const poll = () => syncMod.poll(ED, VS, id);
  const decide = (decision) => syncMod.decide(ED, id, decision);

  const field = (label, node, hint) => fieldMod.field(ED, label, node, hint);
  const input = (key, max) => fieldMod.input(ED, key, max);
  const words = () => D.script.split(/\s+/).filter(Boolean).length;

  const iconPicker = (si) => fieldMod.iconPicker(ED, VS, si);

  const searchBox = () => fieldMod.searchBox(ED);

  /** Publicar un vídeo ya aprobado en las cuentas que elijas (también las conectadas después). */
  const PUB_ES = publishMod.PUB_ES();
  const publishCard = () => publishMod.publishCard(ED, id);

  /** Portada (miniatura) con el título superpuesto: se generan candidatas, se elige una y se sube a YouTube al publicar. */
  const CV = { data: null, title: d.title, format: "wide", bg: "auto", bgImg: null, busy: false };
  const loadCovers = () => coverMod.loadCovers(ED, id);
  const VARIANT_ES = coverMod.VARIANT_ES();
  const coverCard = () => coverMod.coverCard(ED, id);

  const bar = el("div", { class: "vm-bar card" });
  const paintBar = () => barMod.paintBar(ED);

  /** Imagen propia «quemada» sobre el vídeo (logotipo, marca de agua…): posición, tamaño y transparencia. */
  const overlayCard = () => overlayMod.overlayCard(ED, VS, id);

  function paint() {
    return paintMod.paint(ED, VS, id);
  }
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const ED = {
    get D() {
      return D;
    },
    set D(v) {
      D = v;
    },
    findBg,
    S,
    paint,
    get d() {
      return d;
    },
    set d(v) {
      d = v;
    },
    changes,
    fresh,
    poll,
    get polling() {
      return polling;
    },
    set polling(v) {
      polling = v;
    },
    paintBar,
    iconSvgs,
    addBg,
    PUB_ES,
    CV,
    field,
    VARIANT_ES,
    bar,
    dirty,
    save,
    iconPicker,
    words,
    input,
    decide,
    publishCard,
    coverCard,
    searchBox,
    overlayCard
  };
  paint();
  loadCovers();
  if (d.busy) poll();
};
