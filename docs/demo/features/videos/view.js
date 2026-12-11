import { el } from "../../core/dom.js";
import { deepLink } from "../../core/router.js";
import * as kitMod from "./kit.js";
import * as listMod from "./list.js";
import * as editorMod from "./editor/view.js";

export async function videos() {
  const root = el("div", { class: "vm" });
  const from = deepLink.back; // si vienes de la Revisión, el editor ofrece volver a ese mismo vídeo
  deepLink.back = null;
  let timer;
  root.cleanup = () => clearInterval(timer);
  const STATUS = kitMod.STATUS();
  const svgIcon = (str) => kitMod.svgIcon(VS, str);

  /** Reordenar arrastrando (ratón/táctil) y con botones ‹ › (teclado y lectores de pantalla). */
  const dnd = { src: null };
  const sortable = (node, arr, i, repaint, label) => kitMod.sortable(VS, node, arr, i, repaint, label);
  const moveBtns = (arr, i, repaint, name) => kitMod.moveBtns(VS, arr, i, repaint, name);
  /** Sube una imagen propia (cuerpo binario): el servidor comprueba el tipo real y el tamaño. */
  const uploadImage = (id, file) => kitMod.uploadImage(VS, id, file);

  function showList() {
    return listMod.showList(VS);
  }

  function showEditor(id) {
    return editorMod.showEditor(VS, id);
  }
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const VS = {
    dnd,
    showList,
    get timer() {
      return timer;
    },
    set timer(v) {
      timer = v;
    },
    root,
    showEditor,
    STATUS,
    svgIcon,
    uploadImage,
    sortable,
    moveBtns,
    from
  };
  await showList();
  if (deepLink.video) {
    const vid = deepLink.video;
    deepLink.video = null;
    await showEditor(vid);
  }
  return root;
}
