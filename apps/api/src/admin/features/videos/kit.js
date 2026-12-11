import { el, toast } from "../../core/dom.js";
import { ui } from "../../core/state.js";

export const STATUS = () => ({
  AWAITING_VIDEO_REVIEW: "Pendiente de aprobar",
  RENDERED: "Listo",
  REJECTED: "Rechazado",
  RENDERING: "Renderizando…",
  APPROVED: "En cola",
  FAILED: "Fallido"
});

export const svgIcon = (VS, str) => {
  try {
    const doc = new DOMParser().parseFromString(str, "image/svg+xml");
    if (doc.querySelector("parsererror")) return el("span");
    const n = document.importNode(doc.documentElement, true);
    n.setAttribute("class", "ico");
    n.setAttribute("aria-hidden", "true");
    return n;
  } catch {
    return el("span");
  }
};

export const sortable = (VS, node, arr, i, repaint, label) => {
  node.setAttribute("draggable", "true");
  node.addEventListener("dragstart", (e) => {
    VS.dnd.src = { arr, i };
    e.dataTransfer.effectAllowed = "move";
    try {
      e.dataTransfer.setData("text/plain", String(i));
    } catch {
      /* sin datos */
    }
    node.classList.add("drag");
  });
  node.addEventListener("dragend", () => node.classList.remove("drag"));
  node.addEventListener("dragover", (e) => {
    if (VS.dnd.src?.arr === arr) {
      e.preventDefault();
      node.classList.add("over");
    }
  });
  node.addEventListener("dragleave", () => node.classList.remove("over"));
  node.addEventListener("drop", (e) => {
    e.preventDefault();
    node.classList.remove("over");
    const from = VS.dnd.src?.arr === arr ? VS.dnd.src.i : -1;
    VS.dnd.src = null;
    if (from < 0 || from === i) return;
    arr.splice(i, 0, arr.splice(from, 1)[0]);
    toast(`${label}: ahora en la posición ${i + 1} de ${arr.length}`);
    repaint();
  });
  return node;
};

export const moveBtns = (VS, arr, i, repaint, name) =>
  ["‹", "›"].map((g, k) =>
    el(
      "button",
      {
        class: "ghost mv",
        disabled: (k === 0 ? i === 0 : i === arr.length - 1) ? "" : null,
        "aria-label": `Mover ${name} ${k === 0 ? "antes" : "después"} (posición ${i + 1} de ${arr.length})`,
        onclick: () => {
          const j = i + (k === 0 ? -1 : 1);
          arr.splice(j, 0, arr.splice(i, 1)[0]);
          toast(`${name}: ahora en la posición ${j + 1} de ${arr.length}`);
          repaint();
        }
      },
      g
    )
  );

/** Sube una imagen propia (cuerpo binario): el servidor comprueba el tipo real y el tamaño. */
export const uploadImage = async (VS, id, file) => {
  if (!file) return null;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Solo JPEG, PNG o WebP.");
  if (file.size > 8 * 1024 * 1024) throw new Error("La imagen pesa más de 8 MB.");
  const r = await fetch(`/v1/admin/videos/${id}/uploads`, {
    method: "POST",
    headers: { "x-api-key": ui.key, "content-type": file.type },
    body: file
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || `HTTP ${r.status}`);
  return j;
};
