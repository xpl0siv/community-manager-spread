import { post } from "../../../../core/api.js";
import { toast } from "../../../../core/dom.js";

// Formato de bolsa: del tema a un dossier con hechos con fecha verificados contra series de precios reales (la persona lo revisa antes de crear)
export const analyze = (TB, NV, ranking) =>
  NV.go(async () => {
    const q = TB.u.value.trim();
    if (q.length < 3) throw new Error("Escribe un tema (mínimo 3 letras).");
    NV.W.dossier = await post("/v1/admin/sources/dossier", { q, ranking });
    NV.W.dossier.q = q; // el texto original: si la propuesta caduca se rehace con él, no con el título
    NV.W.topicv = null; // solo una propuesta a la vez: la de bolsa sustituye a la verificada
  });

export const createDossier = (TB, NV) =>
  NV.go(async () => {
    if (!(await NV.ensureOllama(TB.createDossier))) return;
    // se manda también el tema: si la propuesta caducó, el servidor la rehace y sigue (no hay que volver a empezar)
    const logoSite = NV.W.logoIn && NV.W.logoIn.value.trim();
    const r = await post("/v1/admin/sources/dossier/create", {
      token: NV.W.dossier.token,
      q: NV.W.dossier.q || NV.W.dossier.dossier.topic,
      ...(logoSite ? { logoSite } : {}),
      ...NV.ctxBody()
    });
    NV.W.dossier = null;
    NV.W.logoIn = null;
    if (r.degraded && r.notes && r.notes.length) toast(r.notes.join(" "));
    await NV.startFollow(r.id);
  });

export const sgn = (TB, n) =>
  `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)
    .toFixed(Math.abs(n) >= 10 ? 0 : 1)
    .replace(".", ",")} %`;
