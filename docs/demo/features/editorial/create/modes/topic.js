import { post } from "../../../../core/api.js";
import { el } from "../../../../core/dom.js";
import { netNotice } from "../../../../core/net.js";
import { contrastList } from "../../../shared/index.js";
import { compareList, planLine } from "../../widgets.js";
import * as literalMod from "./topic-literal.js";
import * as dossierMod from "./topic-dossier.js";
import * as verifyMod from "./topic-verify.js";
import * as tutorialMod from "./topic-tutorial.js";

/** Tema libre: investigación, dossier, verificación, guion literal o tutorial. */
export function topicMode(NV, SB) {
  const u = el("textarea", {
    rows: 2,
    placeholder:
      "Escribe un tema, pega un texto… o escribe el GUION COMPLETO y pulsa «Usar como guion»: se locuta tal cual",
    "aria-label": "Tema, texto a investigar o guion completo",
    class: "fm-search fm-topic",
    autocomplete: "off",
    maxlength: 6000
  });
  u.value = NV.W.draft.topic || "";
  // un texto largo con frases parece un guion completo: se sugiere usarlo tal cual (ingesta directa, sin modelo)
  const looksScript = (s) => s.trim().split(/\s+/).length >= 40 && /[.!?…]\s/.test(s);
  const hint = el(
    "p",
    { class: "dim fm-hint", role: "status" },
    "Parece un guion completo: «Usar como guion» lo convierte en vídeo tal cual, sin reescribirlo."
  );
  hint.hidden = !looksScript(u.value);
  u.addEventListener("input", () => {
    NV.W.draft.topic = u.value;
    hint.hidden = !looksScript(u.value);
  });
  const useScript = () => literalMod.useScript(TB, NV);
  const createLiteral = () => literalMod.createLiteral(TB, NV);
  const literalCard = () => literalMod.literalCard(TB, NV);
  const run = () =>
    NV.go(async () => {
      const r = await post("/v1/admin/sources/news", { q: u.value.trim() });
      NV.W.items = r.items;
      NV.W.plan = r.plan || null;
      NV.W.netTopic = r.net || null;
      // sin resultados Y con fallos de red: no es «prueba otras palabras», es la conexión: se queda aquí con el botón de repetir
      if (!NV.W.items.length && NV.W.netTopic && NV.W.netTopic.failed > 0) {
        NV.W.step = "source";
        return;
      }
      NV.W.step = "pick";
      if (!NV.W.items.length) throw new Error("Sin resultados: prueba con otras palabras.");
    });
  NV.W.rerunTopic = run;
  u.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      run();
    }
  });
  // Formato de bolsa: del tema a un dossier con hechos con fecha verificados contra series de precios reales (la persona lo revisa antes de crear)
  const analyze = (ranking) => dossierMod.analyze(TB, NV, ranking);
  const createDossier = () => dossierMod.createDossier(TB, NV);
  // Tema verificado: el modelo coteja los hechos entre fuentes reales y propone informe + guion; la persona revisa ANTES de crear el vídeo
  const verifyTopicFn = () => verifyMod.verifyTopicFn(TB, NV);
  const createTopicv = () => verifyMod.createTopicv(TB, NV);
  const dd = NV.W.dossier?.dossier;
  const sgn = (n) => dossierMod.sgn(TB, n);
  // propuesta de tema verificado: hechos clasificados por el cotejo + informe + guion borrador + fuentes
  const tv = NV.W.topicv;
  const tvv = tv ? tv.verification : null;
  const claimLine = (c, mark, cls) => verifyMod.claimLine(TB, c, mark, cls);
  // Tutorial de conceptos de bolsa (tema libre SIN contraste de fuentes): se eligen 2-3 conceptos del catálogo (hasta 4) y se crea un vídeo
  // explicativo con una escena ilustrada por concepto
  const openTutorial = () => tutorialMod.openTutorial(TB, NV);
  const createTutorial = () => tutorialMod.createTutorial(TB, NV);
  const tutorialCard = () => tutorialMod.tutorialCard(TB, NV);
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const TB = { u, createLiteral, createDossier, createTopicv, createTutorial };
  SB.body = el(
    "div",
    {},
    el(
      "div",
      { class: "row" },
      u,
      el("button", { class: "on", onclick: run }, "Buscar noticias"),
      el(
        "button",
        {
          onclick: useScript,
          title: "Tu texto es el guion: se locuta y se monta tal cual, sin pasar por el modelo"
        },
        "Usar como guion"
      ),
      el(
        "button",
        {
          onclick: () => analyze(false),
          title: "Analiza el tema, detecta valores y hechos con fecha y los contrasta con precios reales"
        },
        "Bolsa: analizar tema"
      ),
      el(
        "button",
        {
          onclick: verifyTopicFn,
          title:
            "Investiga el tema en fuentes reales; el modelo coteja los hechos entre ellas (corroborado / una sola fuente / contradicho) y propone informe y guion. Tú lo revisas antes de montar el vídeo"
        },
        "Tema verificado"
      ),
      el(
        "button",
        {
          onclick: openTutorial,
          title:
            "Vídeo tutorial de conceptos de bolsa (MACD, soporte, velas…): tema libre, sin contrastar fuentes, con una escena ilustrada por concepto"
        },
        "Tutorial de bolsa"
      )
    ),
    hint,
    literalCard(),
    tutorialCard(),
    dd
      ? el(
          "div",
          { class: "card" },
          el("h3", {}, `Dossier de bolsa · ${dd.headline}`),
          dd.tickers.length
            ? dd.tickers.map((t) =>
                el(
                  "div",
                  {},
                  el("strong", {}, `${t.name} (${t.ticker})`),
                  el(
                    "span",
                    { class: "dim" },
                    ` · ${t.source} · ${t.last.toFixed(2)} ${t.currency} · ${sgn(t.sincePct)} desde el primer hecho`
                  ),
                  t.events.map((e) =>
                    el(
                      "div",
                      { class: e.verified ? "dim" : "rv-warn" },
                      `${e.verified ? "✓" : "⚠"} ${e.date} · ${sgn(e.dayMovePct)} · «${e.excerpt.slice(0, 140)}» (${e.source})${e.note ? ` — ${e.note}` : ""}`
                    )
                  )
                )
              )
            : dd.comparison
              ? null
              : el("p", { class: "rv-warn" }, "No se encontraron valores con hechos verificables en las noticias."),
          dd.hook.value ? el("p", {}, `Gancho: ${dd.hook.value} ${dd.hook.text}`) : null,
          netNotice(NV.W.dossier.net, () => analyze(false), "Recrear informe"),
          planLine(NV.W.dossier.plan),
          dd.comparison ? compareList(dd.comparison) : null,
          dd.checks && dd.checks.length ? contrastList(dd.checks) : null,
          dd.warnings.length
            ? el(
                "details",
                { class: "vm-warns has" },
                el("summary", {}, "Avisos", el("span", { class: "vm-wbadge" }, `⚠ ${dd.warnings.length}`)),
                dd.warnings.map((w) => el("div", { class: "rv-warn" }, `⚠ ${w}`))
              )
            : null,
          el(
            "p",
            { class: "dim" },
            "Las cifras salen de las series de precios y se recalculan el día del render; la IA solo escribe el guion con estos datos. Revisa los hechos antes de crear."
          ),
          NV.W.dossier.ready
            ? null
            : el(
                "p",
                { class: NV.W.dossier.canContinue === false ? "rv-warn" : "dim", role: "status" },
                NV.W.dossier.canContinue === false
                  ? NV.W.dossier.net && NV.W.dossier.net.failed > 0
                    ? "No se pudo investigar el tema por fallos de conexión: pulsa «Recrear informe» cuando vuelva la red."
                    : "No se encontraron noticias ni datos de este tema: prueba otras palabras o pega tu propio texto en «Mi propio texto»."
                  : "No hay valores con hechos verificables: puedes continuar y se creará como vídeo normal con las noticias encontradas (sin gráficos de bolsa)."
              ),
          NV.ctxPicker(),
          NV.W.dossier.ready
            ? el(
                "label",
                { class: "dim", for: "ds-logo" },
                "Web oficial de la empresa (opcional, para su logotipo): ",
                (NV.W.logoIn ??= el("input", {
                  id: "ds-logo",
                  type: "url",
                  class: "fm-search",
                  maxlength: 200,
                  placeholder: "https://www.empresa.com",
                  "aria-label": "Web oficial de la empresa para su logotipo"
                }))
              )
            : null,
          el(
            "button",
            { class: "on", disabled: NV.W.dossier.canContinue === false ? "" : null, onclick: createDossier },
            NV.W.dossier.ready ? "Crear vídeo de bolsa" : "Crear vídeo sin gráficos de bolsa"
          )
        )
      : null,
    tv
      ? el(
          "div",
          { class: "card" },
          el("h3", {}, `Informe verificado · ${tv.topic || tv.q}`),
          el(
            "p",
            { class: "dim" },
            "✓ corroborado (dos o más fuentes de acuerdo) · ⚠ una sola fuente · ✕ fuentes contradichas"
          ),
          el(
            "div",
            {},
            tvv.claims.filter((c) => c.status === "corroborated").map((c) => claimLine(c, "✓", "dim")),
            tvv.claims.filter((c) => c.status === "unverified").map((c) => claimLine(c, "⚠", "dim")),
            tvv.claims.filter((c) => c.status === "contradicted").map((c) => claimLine(c, "✕", "rv-warn"))
          ),
          el("p", { class: "tv-report" }, tvv.report),
          el(
            "details",
            { class: "vm-warns" },
            el("summary", {}, "Guion propuesto (borrador de 30-50 s)"),
            el("pre", { class: "tv-guion" }, tvv.guion)
          ),
          el(
            "details",
            { class: "vm-warns" },
            el("summary", {}, `Fuentes (${tv.sources.length})`),
            tv.sources.map((s) =>
              el(
                "div",
                { class: "dim" },
                `· ${s.title}${s.source ? ` — ${s.source}` : ""}${s.published ? ` (${s.published})` : ""}${
                  s.wiki ? " [referencia]" : ""
                } · ${s.url}`
              )
            )
          ),
          netNotice(tv.net, () => verifyTopicFn(), "Rehacer informe"),
          planLine(tv.plan),
          el(
            "p",
            { class: "dim" },
            "El guion final lo escribe el modelo al montar el vídeo usando SOLO los hechos corroborados del informe; podrás revisarlo antes de renderizar."
          ),
          NV.ctxPicker(),
          el("button", { class: "on", onclick: createTopicv }, "Crear vídeo verificado")
        )
      : null
  );
}
