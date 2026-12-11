import { el } from "../../../core/dom.js";

export const FOCUS_STAGE = () => ({
  RECEIVED: 1,
  ANALYZING: 1,
  APPROVED: 3,
  RENDERING: 3,
  RENDERED: 5,
  PUBLISHING: 5,
  PUBLISHED: 5
});

export const stageOf = (RV, it) =>
  it ? (it.kind === "script" ? 2 : 4) : RV.S.focus && RV.S.fs ? (RV.FOCUS_STAGE[RV.S.fs.status] ?? -1) : -1;

// El paso que parpadea es el que está trabajando de verdad: «P» (guion IA) mientras Ollama escribe, «E» (renderizar) mientras se genera el vídeo.
export const working = (RV) => {
  const w = new Map();
  for (const x of RV.S.q.processing) {
    const i = x.status === "APPROVED" || x.status === "RENDERING" ? 3 : 1;
    w.set(i, (w.get(i) || 0) + 1);
  }
  return w;
};

export const track = (RV) => {
  const cur = RV.stageOf(RV.S.q.items.find((x) => x.id === RV.S.cur)),
    work = RV.working(),
    failedAt = RV.S.focus && RV.S.fs?.status === "FAILED" ? (RV.S.fs.errorKind ? 1 : 3) : -1; // un fallo de Ollama es del paso «Guion IA»
  const steps = [
    ["S", "Fuente"],
    ["P", "Guion IA"],
    ["R", "Revisar guion"],
    ["E", "Renderizar"],
    ["A", "Aprobar vídeo"],
    ["D", "Publicar"]
  ];
  return el(
    "div",
    { class: "rv-track", role: "list" },
    steps.map(([k, name], i) =>
      el(
        "div",
        {
          class: `rv-step ${i === cur ? "on" : i < cur ? "done" : ""} ${work.has(i) ? "work" : ""} ${i === failedAt ? "fail" : ""}`,
          role: "listitem"
        },
        el("span", { class: "rv-k" }, i === failedAt ? "!" : i < cur ? "✓" : k),
        el("span", { class: "rv-n" }, i === failedAt ? `${name} (falló)` : name),
        work.has(i) ? el("span", { class: "rv-bd" }, work.get(i)) : null
      )
    )
  );
};

export const paintHead = (RV) => {
  const q = RV.S.q,
    n = q.items.length,
    sc = q.items.filter((x) => x.kind === "script").length,
    vd = n - sc,
    pos = RV.idxOf() + 1;
  RV.head.replaceChildren(
    ...RV.clean([
      RV.track(),
      el(
        "div",
        { class: "row rv-counts" },
        el("span", { class: "chip" }, "Guiones", el("span", { class: "chip-n" }, sc)),
        el("span", { class: "chip" }, "Vídeos", el("span", { class: "chip-n" }, vd)),
        el("span", { class: "chip" }, "En proceso", el("span", { class: "chip-n" }, q.processing.length)),
        n ? el("span", { class: "dim" }, `Pendiente ${Math.min(pos, n)} de ${n}`) : null
      )
    ])
  );
  RV.proc.replaceChildren(
    ...RV.clean([
      q.processing.length && !RV.S.focus
        ? el(
            "div",
            { class: "card rv-proc" },
            el("span", { class: "vm-spin" }),
            el(
              "span",
              {},
              `En proceso: ${q.processing
                .slice(0, 3)
                .map((x) => x.title)
                .join(" · ")}${q.processing.length > 3 ? ` y ${q.processing.length - 3} más` : ""}`
            ),
            el("span", { class: "dim" }, "Cuando terminen aparecerán aquí para aprobar.")
          )
        : null
    ])
  );
};
