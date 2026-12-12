import { el } from "../../../core/dom.js";
import * as queueMod from "./queue.js";
import * as headMod from "./head.js";
import * as actMod from "./actions.js";
import * as cardMod from "./cards.js";
import * as bodyMod from "./body.js";
import * as keyMod from "./keys.js";

export async function revision(opts = {}) {
  const root = el("div", { class: "rv" });
  const S = {
    q: null,
    cur: null,
    d: null,
    draft: null,
    skipped: [],
    sending: false,
    confirmReject: false,
    targets: new Set(),
    flash: null,
    fix: null,
    hint: "",
    focus: opts.focus || null,
    fs: null,
    progress: null,
    pgEl: null
  };
  let tick = 0;
  const head = el("div", { class: "rv-head", "aria-live": "polite" }),
    proc = el("div"),
    body = el("div", { class: "rv-body", "aria-live": "polite" }),
    keys = el("div", { class: "rv-keys dim" });
  let timer; // oxlint-disable-line prefer-const -- se asigna más abajo dentro de un cierre
  const clean = (a) => a.filter((x) => x != null && x !== false);
  const order = () => queueMod.order(RV);
  const idxOf = () => queueMod.idxOf(RV);
  const FOCUS_STAGE = headMod.FOCUS_STAGE();
  const stageOf = (it) => headMod.stageOf(RV, it);

  const loadQueue = () => queueMod.loadQueue(RV);
  /** Habilita o no «Aprobar y publicar» según lo que falte en la pantalla de TikTok (sin repintar la tarjeta: no se pierde el foco). */
  const syncApprove = () => queueMod.syncApprove(RV);
  const loadDetail = () => queueMod.loadDetail(RV);
  const select = (id) => queueMod.select(RV, id);
  const advance = (flash) => queueMod.advance(RV, flash);

  // El paso que parpadea es el que está trabajando de verdad: «P» (guion IA) mientras Ollama escribe, «E» (renderizar) mientras se genera el vídeo.
  const working = () => headMod.working(RV);
  const track = () => headMod.track(RV);
  const paintHead = () => headMod.paintHead(RV);
  const platforms = (set) => actMod.platforms(RV, set);

  const patch = (c) => actMod.patch(RV, c);
  const scriptChanges = () => actMod.scriptChanges(RV);
  const videoChanges = () => actMod.videoChanges(RV);

  const run = (fn, flash) => actMod.run(RV, fn, flash);
  const approve = () => actMod.approve(RV);
  const reject = () => actMod.reject(RV);
  const skip = () => actMod.skip(RV);
  // Al pasar al editor completo: primero se guardan los cambios pendientes (no se pierde lo escrito) y se recuerda de dónde vienes
  // para ofrecer «Volver a la revisión» directamente en este mismo vídeo.
  const openEditor = () => actMod.openEditor(RV);

  const field = (label, node, hint) => cardMod.field(RV, label, node, hint);
  const actions = (it) => actMod.actions(RV, it);

  const scriptCard = (it) => cardMod.scriptCard(RV, it);
  /** Corregir los avisos con Ollama: devuelve una propuesta que se acepta o se descarta (nunca se aplica sola). */
  const askFix = () => cardMod.askFix(RV);
  const fixBox = () => cardMod.fixBox(RV);
  const videoCard = (it) => cardMod.videoCard(RV, it);

  const paintBody = () => bodyMod.paintBody(RV);

  const onKey = (e) => keyMod.onKey(RV, e);
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const RV = {
    S,
    order,
    body,
    syncApprove,
    loadDetail,
    paintBody,
    paintHead,
    loadQueue,
    select,
    FOCUS_STAGE,
    stageOf,
    working,
    idxOf,
    head,
    clean,
    track,
    proc,
    advance,
    run,
    patch,
    scriptChanges,
    platforms,
    videoChanges,
    approve,
    reject,
    openEditor,
    skip,
    field,
    fixBox,
    askFix,
    keys,
    scriptCard,
    videoCard,
    actions
  };
  document.addEventListener("keydown", onKey);
  root.cleanup = () => {
    clearInterval(timer);
    document.removeEventListener("keydown", onKey);
  };

  await loadQueue();
  if (S.q.items.length) await select(order()[0].id);
  else {
    paintBody();
    paintHead();
  }
  // refresco suave: contadores, «en proceso» y nuevos elementos (sin tocar lo que estás editando)
  timer = setInterval(
    async () => {
      try {
        if (document.hidden) return; // con la pestaña oculta no se consulta (se retoma sola al volver)
        tick++;
        if (S.focus && S.progress?.waitingForYou && tick % 3) return; // esperando a una persona: cada ~7 s, no cada 2,5
        const before = S.q.items.length;
        const sigBefore = `${S.fs?.status}|${S.fs?.error}`;
        await loadQueue();
        if (S.pgEl?.isConnected && S.progress) S.pgEl.update(S.progress); // la barra avanza sin repintar la pantalla
        paintHead();
        if (!S.cur && S.q.items.length) await select(order()[0].id);
        else if (S.cur && !S.q.items.some((x) => x.id === S.cur)) {
          await select(order()[0]?.id || null);
        } else if (
          !S.cur &&
          (before !== S.q.items.length || (S.focus && sigBefore !== `${S.fs?.status}|${S.fs?.error}`))
        )
          paintBody(); // también cuando la noticia seguida cambia de estado (p. ej. de «reintentando» a «falló»): antes se quedaba el aviso de «escribiendo el guion» para siempre
      } catch {
        /* reintenta */
      }
    },
    S.focus ? 2500 : 5000
  );
  root.append(head, proc, body, keys);
  return root;
}
