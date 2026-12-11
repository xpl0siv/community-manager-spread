import { post } from "../../../../core/api.js";
import { el, toast } from "../../../../core/dom.js";

// Tema verificado: el modelo coteja los hechos entre fuentes reales y propone informe + guion; la persona revisa ANTES de crear el vídeo
export const verifyTopicFn = (TB, NV) =>
  NV.go(async () => {
    const q = TB.u.value.trim();
    if (q.length < 3) throw new Error("Escribe un tema (mínimo 3 letras).");
    NV.W.topicv = await post("/v1/admin/topic/verify", { q });
    NV.W.topicv.q = q; // el texto original: si la propuesta caduca se rehace con él, no con el título
    NV.W.dossier = null; // solo una propuesta a la vez
  });

export const createTopicv = (TB, NV) =>
  NV.go(async () => {
    if (!(await NV.ensureOllama(TB.createTopicv))) return;
    // se manda también el tema: si la propuesta caducó, el servidor la rehace y sigue (no hay que volver a empezar)
    const r = await post("/v1/admin/topic/create", {
      token: NV.W.topicv.token,
      q: NV.W.topicv.q || NV.W.topicv.topic,
      ...NV.ctxBody()
    });
    NV.W.topicv = null;
    if (r.notes && r.notes.length) toast(r.notes.join(" "));
    await NV.startFollow(r.id);
  });

export const claimLine = (TB, c, mark, cls) =>
  el(
    "div",
    { class: cls },
    `${mark} ${c.date ? `${c.date} · ` : ""}${c.statement}${
      c.sources && c.sources.length > 1 ? ` · ${c.sources.length} fuentes` : ""
    }`
  );
