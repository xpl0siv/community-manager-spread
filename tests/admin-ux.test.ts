import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { panelSource } from "../apps/api/src/admin-files.js";
import { GUIDES } from "../apps/api/src/oauth/guides.js";

// Comprobaciones estáticas de dos arreglos de usabilidad (el comportamiento real se probó con Chromium, ver docs/VERIFIED.md V-128).
// el panel son módulos ES por dominio (core/, shell/, features/): se comprueba todo su JS junto
// Las piezas extraídas de una vista reciben el contexto de esa vista como primer parámetro (NV = Nueva publicación, SB = paso de fuente,
// TB = modo Tema, RV = Revisión; VS = Vídeos, ED = editor, PT/PS/PC/PI = piezas del pintado del editor; IM = importar feeds, FM = catálogo de feeds, CB/CW = asistente de conexión, CU = cuentas, PB = publicaciones) y leen su estado como `NV.W`, `RV.S`…: para estas comprobaciones de texto se leen como el código de la vista.
const CTX = "(?:NV|SB|TB|RV|VS|ED|PT|PS|PC|PI|IM|FM|CB|CW|CU|PB)";
const js = panelSource()
  .replace(new RegExp(`export const (\\w+) = (async )?\\(${CTX}(?:, ${CTX})*(?:, )?`, "g"), "const $1 = $2(")
  .replace(new RegExp(`\\b${CTX}\\.`, "g"), "");
const flat = js.replace(/\s+/g, " ");
const css = readFileSync(new URL("../apps/api/src/admin/app.css", import.meta.url), "utf8");

describe("panel: buscador de feeds de «Nueva publicación»", () => {
  it("el campo de búsqueda no repinta la pantalla (go/paint) al escribir: solo se rehace la lista", () => {
    const at = flat.indexOf('q.addEventListener("input"');
    expect(at).toBeGreaterThan(0);
    const handler = flat.slice(at, at + 260);
    expect(handler).toContain("refresh()");
    expect(handler).not.toContain("go(loadFeeds)");
    // categoría y orden también lo hacen en el sitio
    expect(flat).not.toMatch(
      /catSel\.addEventListener\("change", \(\) => \{ W\.category = catSel\.value; go\(loadFeeds\)/
    );
    expect(flat).not.toMatch(
      /sortSel\.addEventListener\("change", \(\) => \{ W\.sort = sortSel\.value; go\(loadFeeds\)/
    );
  });
  it("las respuestas fuera de orden se descartan (solo vale la última) y hay un aviso accesible", () => {
    expect(flat).toContain("const mine = ++seq;");
    expect(flat).toContain("if (mine !== seq) return;");
    expect(flat).toMatch(/class: "dim fm-status", role: "status"/);
    expect(flat).toContain("}, 250);"); // pausa de 250 ms
  });
});

describe("panel: del editor completo a la revisión", () => {
  it("abrir el editor guarda antes lo escrito en la revisión", () => {
    const at = flat.indexOf("const openEditor = async () =>");
    expect(at).toBeGreaterThan(0);
    const fn = flat.slice(at, at + 700);
    expect(fn).toContain("await patch(");
    expect(fn.indexOf("await patch(")).toBeLessThan(fn.indexOf('tab = "videos"'));
    expect(fn).toContain("deepLink.back = { id: S.cur }");
  });
  it("el editor ofrece volver a la revisión de ese mismo vídeo y la revisión lo recibe enfocado", () => {
    expect(flat).toContain("← Volver a la revisión");
    expect(flat).toContain("deepLink.review = id;");
    expect(flat).toContain("views[ui.tab](review ? { focus: review } : undefined)");
  });
});

describe("panel: Ollama apagado o sin modelo", () => {
  it("la noticia seguida se repinta cuando cambia de estado (antes se quedaba el aviso de «escribiendo el guion» para siempre)", () => {
    expect(flat).toContain("sigBefore !== `${S.fs?.status}|${S.fs?.error}`");
  });
  it("antes de crear se comprueba Ollama y lo escrito se conserva aunque la pantalla se repinte", () => {
    expect(flat).toContain("const ensureOllama = async (again)");
    expect(flat).toContain("if (!(await ensureOllama(create))) return;");
    expect(flat).toContain("if (!(await ensureOllama(submit))) return;");
    expect(flat).toContain("W.draft.body = ta.value");
    expect(flat).toContain("ta.value = W.draft.body;");
  });
  it("el paso que parpadea es el que trabaja (P mientras Ollama escribe, E al renderizar) y un fallo de Ollama marca «Guion IA»", () => {
    expect(flat).toMatch(/x\.status === "APPROVED" \|\| x\.status === "RENDERING" \? 3 : 1/);
    expect(flat).toContain('work.has(i) ? "work" : ""');
    expect(flat).toContain("S.fs.errorKind ? 1 : 3");
    expect(flat).not.toContain('i === 3 && busy ? "work"');
  });
  it("el fallo final muestra el panel con comandos, comprobación automática y reintento que llama al endpoint de reintento", () => {
    expect(flat).toContain("function ollamaPanel(st,");
    expect(flat).toContain("setInterval(");
    expect(flat).toContain("/v1/admin/articles/${S.focus}/retry");
    expect(flat).toContain("ollama pull ${m}");
    expect(flat).toContain("Reintentando…");
  });
});

describe("panel: menú en pantallas estrechas y aviso de versión nueva", () => {
  const css = readFileSync(new URL("../apps/api/src/admin/app.css", import.meta.url), "utf8").replace(/\s+/g, " ");
  it("en una sola columna el menú no recibe la fila «1fr» (se estiraba hasta ocupar toda la altura)", () => {
    const at = css.indexOf("@media (max-width: 900px) { .app {");
    expect(at).toBeGreaterThan(0);
    expect(css.slice(at, at + 400)).toContain("grid-template-rows: auto auto 1fr;");
  });
  it("si el servidor se actualiza con la pestaña abierta, se avisa una sola vez de que hay que recargar", () => {
    expect(flat).toContain("nb !== ui.loadedBuild && !ui.staleWarned");
    expect(flat).toContain("recarga la página (Ctrl+F5)");
  });
});

describe("panel: vistas previas de imágenes candidatas", () => {
  it("usan «previewImg»: reintenta una vez y, si no carga, muestra «Sin vista previa» con el motivo (la tarjeta sigue siendo elegible)", () => {
    expect(flat).toContain("function previewImg(src, props = {})");
    expect(flat).toContain('previewImg(r.thumb, { alt: "" })');
    expect(flat).toContain('"aria-label": "Sin vista previa"');
    expect(flat).toContain("setTimeout(r, 6000)");
  });
});

describe("panel: Publicaciones (fallidas y calendario)", () => {
  it("las noticias sin generar cuentan como «Fallidas» (lista, contador y calendario)", () => {
    expect(flat).toContain('api("/v1/admin/failures")');
    expect(flat).toContain("...extra");
    expect(flat).toContain("q.publications.articlesFailed");
    expect(flat).toContain("(generación del vídeo)");
  });
  it("el calendario es un mes navegable con detalle por día y el gráfico de aportación por red (accesible)", () => {
    expect(flat).toContain("const contribution = () =>");
    expect(flat).toContain('"aria-label": "Mes anterior"');
    expect(flat).toContain('api("/v1/admin/calendar?days=120")');
    expect(flat).toMatch(/role: "img", "aria-label": `\$\{label\}: \$\{ok\} publicadas y \$\{bad\} fallidas/);
  });
});

describe("panel: lista de Vídeos", () => {
  it("no repite el título de la sección (ya está en el h1) y deja el mensaje de uso a la derecha", () => {
    expect(flat).not.toContain('el("h2", {}, "Vídeos")');
    expect(flat).toContain('class: "row vm-head vm-head-list"');
  });
});

describe("panel: Panorama 360° → fallidas → marcar como visto", () => {
  it("«Requiere tu atención» abre la sección con el filtro aplicado y permite marcar como vistas", () => {
    expect(flat).toContain("Object.assign(deepLink, deep || {});");
    expect(flat).toContain('{ noticiasSt: "FAILED" }, "articles"');
    expect(flat).toContain('{ pubSt: "FAILED" }, "publications"');
    expect(flat).toContain('post("/v1/admin/acknowledge", { kind: ackKind, all: true })');
    expect(flat).not.toContain('att.scriptsWaiting, "guiones"'); // la sección «guiones» ya no existe: es Revisión
    expect(flat).toContain('att.scriptsWaiting, "revision"');
  });
  it("Noticias y Publicaciones muestran «Visto», permiten quitarlo y marcar todas", () => {
    expect(flat).toContain("`Marcar las ${pending} fallidas como vistas`");
    expect(flat).toContain('"Marcar todas como vistas"');
    expect(flat).toContain('a.acked ? "Quitar «visto»" : "Marcar como visto"');
  });
});

describe("panel: seguimiento con progreso y menos peticiones", () => {
  it("el seguimiento usa UNA petición (follow) en vez de cola + noticia, y la barra se actualiza en el sitio", () => {
    expect(flat).toContain("api(`/v1/admin/follow/${S.focus}`)");
    expect(flat).not.toContain("api(`/v1/articles/${S.focus}`)");
    expect(flat).toContain("function progressBar(p)");
    expect(flat).toContain('el("progress", { max: 100, class: "pg-b" })');
    expect(flat).toContain("S.pgEl.update(S.progress)");
  });
  it("no se consulta con la pestaña oculta y se espacia cuando espera a una persona", () => {
    expect(flat).toContain("if (document.hidden) return;");
    expect(flat).toContain("S.progress?.waitingForYou && tick % 3");
  });
});

describe("panel: conectar cuentas", () => {
  it("al pulsar «Conectar» se enseña la clave enviada (enmascarada) y los avisos sobre confusiones", () => {
    expect(flat).toContain("r.clientKeyHint");
    expect(flat).toContain('`Se envió ${p.fields?.idLabel || "la clave"}: ${r.clientKeyHint}.');
    expect(flat).toContain("(r.warnings || []).map");
  });
});

describe("panel: avisos plegables, nombres largos y política de TikTok", () => {
  it("los avisos largos de las guías llevan título y se despliegan a petición", () => {
    expect(flat).toContain("w.title");
    expect(flat).toContain('el("summary", {}');
    expect(
      GUIDES.tiktok!.warnings.filter((w) => w.level === "warn").every((w) => !!w.title && w.title.length <= 60)
    ).toBe(true);
  });
  it("el nombre largo de una cuenta no desborda la fila de publicación ni el panel de TikTok", () => {
    expect(flat).toContain('class: "dim rv-name", title: a.label');
    expect(flat).toContain('"strong", { class: "tt-nick" }');
    expect(css).toContain("text-overflow: ellipsis");
  });
  it("la frase exigida por TikTok se conserva y se añade una explicación sencilla", () => {
    expect(flat).toContain("By posting, you agree to TikTok's ");
    expect(flat).toContain("En palabras simples:");
  });
});

describe("TikTok: también al aprobar en Revisión", () => {
  it("la pantalla de TikTok es común y Revisión la muestra, exige completarla y envía ajustes y consentimiento", () => {
    expect(flat).toContain("function ttKit(");
    expect(flat).toContain("S.tt = ttKit({");
    expect(flat).toContain("...S.tt.payload(sel)");
    expect(flat).toContain("const ttBad = S.tt.problem(sel);"); // la tecla «A» tampoco se salta la comprobación
    expect(flat).toContain("...tt.payload(pick)"); // «Vídeos → Publicar» usa la misma
  });
});

describe("panel: parallax en la edición del vídeo", () => {
  it("hay un interruptor «Parallax» bajo Fondos que viaja en el cambio y avisa si falta el modelo", () => {
    expect(flat).toContain("parallax: d.parallax");
    expect(flat).toContain("if (D.parallax !== d.parallax) c.parallax = D.parallax;");
    expect(flat).toContain('el("span", {}, "Parallax")');
    expect(flat).toContain("npm run parallax:setup");
  });
});

describe("editor de vídeo compacto y contexto por vídeo", () => {
  it("fotos del último render junto al vídeo, sustitución puntual, noticia original, paleta y contexto aplicado", () => {
    expect(flat).toContain("const lastPhotos = () =>");
    expect(flat).not.toContain('el("h2", {}, "Fondos del último render")');
    expect(flat).toContain("const addBg = (entry) =>");
    expect(flat).toContain("Cambiar el fondo ${i + 1} por otra foto");
    expect(flat).toContain('"Texto completo de la noticia"');
    expect(flat).toContain("＋ al texto");
    expect(flat).toContain("const paintSw = () =>");
    expect(flat).toContain("Contexto: ${d.context.label} · ${d.context.seconds} s");
    expect(flat).toContain("Sin contexto de canal");
    expect(css).toContain(".vm-cap");
  });
  it("Nueva publicación permite elegir el contexto del canal y lo envía al crear", () => {
    expect(flat).toContain("const ctxPicker = (o = {}) =>");
    expect(flat).toContain("...(W.ctx ? { context: W.ctx } : {}),");
    // casillas de fondos de la creación: «sin imágenes» marcada por defecto, parallax desmarcado y solo con imágenes
    expect(flat).toContain("noImages: true,");
    expect(flat).toContain("parallax: false,");
    expect(flat).toContain("visuals: { images: !W.noImages, parallax: !W.noImages && W.parallax }");
    expect(flat).toContain(
      '"/v1/admin/sources/dossier/create", { token: W.dossier.token, q: W.dossier.q || W.dossier.dossier.topic, ...(logoSite ? { logoSite } : {}), ...ctxBody() }'
    );
    // la web oficial para el logotipo es opcional y solo aparece si el dossier lleva gráficos de bolsa
    expect(flat).toContain('"aria-label": "Web oficial de la empresa para su logotipo"');
  });
});

describe("demo de TikTok: privacidad", () => {
  it("la demo elige «Solo yo» (SELF_ONLY), la única privacidad que acepta una app sin auditar", () => {
    const demo = readFileSync(new URL("../tools/record-tiktok-demo.cjs", import.meta.url), "utf8");
    expect(demo).toContain('selectOption("SELF_ONLY")');
    expect(demo).not.toContain("selectOption({ index");
  });
});

describe("panel: conectar cuentas (Redirect URI)", () => {
  it("enseña la Redirect URI enviada para compararla con la registrada en la red", () => {
    expect(flat).toContain("Redirect URI enviada: ${r.redirectUri}");
  });
});

describe("panel: conectar TikTok sin relé https", () => {
  it("antes de abrir TikTok pide confirmar si la Redirect URI no es https (con una app Web acabaría en «client_key»)", () => {
    expect(flat).toContain("if (r.insecureRedirect) {");
    expect(flat).toContain('"La Redirect URI no es https"');
    expect(flat).toContain('"Continuar igualmente"');
  });
});

describe("panel: permisos de TikTok", () => {
  it("el diálogo de conexión enseña los permisos pedidos", () => {
    expect(flat).toContain("Permisos pedidos: ${r.scopes.join(");
  });
});

describe("panel: publicada sin enlace", () => {
  it("una publicación sin enlace (TikTok privado) lo explica en lugar de dejar el resultado vacío", () => {
    expect(flat).toContain('p.last_error || (p.status === "PUBLISHED" ? publishedNote(p) : "")');
    expect(flat).toContain("TikTok no da enlace a los vídeos privados.");
  });
});

describe("panel: pantalla de publicación de TikTok (Content Sharing Guidelines)", () => {
  it("nickname, privacidad sin valor por defecto, interacciones sin marcar y desactivadas si el creador las tiene desactivadas", () => {
    expect(flat).toContain("/v1/admin/accounts/${accId}/tiktok/creator");
    expect(flat).toContain('el("option", { value: "" }, "Elige quién puede ver el vídeo…")');
    expect(flat).toContain('privacy: "", // sin valor por defecto');
    expect(flat).toContain("disabled: i.commentDisabled");
    expect(flat).toContain("disabled: i.duetDisabled");
    expect(flat).toContain("disabled: i.stitchDisabled");
  });
  it("divulgación comercial apagada por defecto, textos y avisos de la guía, declaración con enlaces y consentimiento expreso", () => {
    expect(flat).toContain("Your photo/video will be labeled as 'Paid partnership'");
    expect(flat).toContain("Your photo/video will be labeled as 'Promotional content'");
    expect(flat).toContain("Branded content visibility cannot be set to private.");
    expect(flat).toContain("You need to indicate if your content promotes yourself, a third party, or both.");
    expect(flat).toContain("music-usage-confirmation/en");
    expect(flat).toContain("bc-policy/en");
    expect(flat).toContain("Autorizo que Community Manager Spread envíe este vídeo");
  });
  it("el botón de publicar queda bloqueado hasta cumplirlo todo y lo elegido viaja con el consentimiento", () => {
    expect(flat).toContain("go.disabled = !pick.size || !!bad;");
    expect(flat).toContain("return Object.keys(options).length ? { options, consent } : {};");
    expect(flat).toContain("watermark: d.watermark");
    expect(flat).toContain("TikTok pide no superponer marcas de agua");
  });
  it("elegir dos veces la misma foto (render y buscador) alterna en vez de avisar de «repetida»", () => {
    expect(flat).toContain("const findBg = (e) =>");
    expect(flat).toContain('toast("Foto quitada de los fondos")');
    expect(flat).not.toContain("Esa foto ya está en los fondos");
    expect(flat).toContain("(e.src && p.src && p.src === e.src)");
  });
  it("la portada es una tarjeta visible y la noticia original va plegada al final", () => {
    expect(flat).toContain('class: "card vm-cover"');
    expect(flat).toContain('class: "card vm-news"');
  });
  it("editor: avisos plegados con contador, noticia bajo Contenido, portada junto a iconos y portada con imagen elegible", () => {
    expect(flat).toContain('class: `card vm-warns ${d.reasons.length ? "has" : ""}`');
    expect(flat).toContain("cifras corregidas");
    expect(flat).toContain('{ class: "vm-pair" }');
    expect(flat).toContain('newsCard(), el( "div", { class: "vm-pair" }'.replace(/\\"/g, '"'));
    expect(flat).toContain("bgImage: CV.bgImg.body");
    expect(flat).toContain("const contrastList = (checks) =>");
  });
  it("móvil: columnas que pueden encogerse, cabecera compacta, sin atajos de teclado y menú con la sección activa a la vista", () => {
    const c = css.replace(/\s+/g, " ");
    expect(c).toContain(".vm-cols > *, .vm-left > *, .vm-right > *, .vm-pair > * { min-width: 0; }");
    expect(c).toContain("@media (pointer: coarse)");
    expect(c).toContain("#build, #btn-keys, #btn-help { display: none; }");
    expect(flat).toContain('scrollIntoView?.({ inline: "center", block: "nearest" })');
  });
  it("móvil (2.ª pasada): botones largos que se parten, objetivos táctiles y barra de guardar baja", () => {
    const c = css.replace(/\s+/g, " ");
    expect(c).toContain(".rv-actions button, .rv-go { white-space: normal;");
    expect(c).toContain(
      "@media (pointer: coarse), (max-width: 700px) { button.chip, button.ghost, summary { min-height: 36px; }"
    );
    expect(c).toContain(".vm-bar .row { flex-wrap: nowrap;");
  });
  it("el dossier no bloquea: el botón sigue activo sin gráficos y se manda el tema para recuperar una propuesta caducada", () => {
    expect(flat).toContain('W.dossier.ready ? "Crear vídeo de bolsa" : "Crear vídeo sin gráficos de bolsa"');
    expect(flat).toContain("q: W.dossier.q || W.dossier.dossier.topic");
    expect(flat).toContain("W.dossier.canContinue === false");
    expect(flat).not.toContain('disabled: W.dossier.ready ? null : ""');
  });
  it("tema o texto largo: cuadro multilínea, Enter busca y se muestran las búsquedas realizadas (1.ª y 2.ª ronda)", () => {
    expect(flat).toContain('class: "fm-search fm-topic"');
    expect(flat).toContain('if (e.key === "Enter" && !e.shiftKey)');
    expect(flat).toContain("const planLine = (plan) =>");
    expect(flat).toContain("planLine(W.plan)");
    expect(flat).toContain("planLine(W.dossier.plan)");
  });
  it("el informe del tema muestra lo que decidió el modelo local (o que se buscó con reglas) y la comparativa de hechos", () => {
    expect(flat).toContain("const compareList = (cmp) =>");
    expect(flat).toContain("dd.comparison ? compareList(dd.comparison) : null");
    expect(flat).toContain("con el modelo local");
    expect(flat).toContain("Sin el modelo local (");
  });
  it("conexión: aviso global sin conexión / ha vuelto, aviso en línea con «Recrear informe» y comprobación de servicios", () => {
    expect(flat).toContain('window.addEventListener("offline", () => netUi.offline());');
    expect(flat).toContain('window.addEventListener("online", () => netUi.back());');
    expect(flat).toContain("const netNotice = (net, again, label) =>");
    expect(flat).toContain('netNotice(W.dossier.net, () => analyze(false), "Recrear informe")');
    expect(flat).toContain('netNotice(W.netTopic, W.rerunTopic, "Repetir búsqueda")');
    expect(flat).toContain("/v1/admin/net/status?probe=1");
    expect(flat).toContain("Recrear ahora");
  });
});

describe("panel: indicador del estado de los modelos", () => {
  const html = readFileSync(new URL("../apps/api/src/admin/index.html", import.meta.url), "utf8");
  const flat = js.replace(/\s+/g, " ");
  it("hay un botón en la cabecera, oculto hasta iniciar sesión, con texto accesible y estado", () => {
    expect(html).toMatch(/id="btn-models"[^>]*hidden/s);
    expect(html).toContain('id="mchip-t"');
    expect(flat).toContain("modelsUi.start();");
  });
  it("se comprueba solo cada 20 s, solo con la pestaña visible, y al volver a la pestaña; sin clave se para", () => {
    expect(flat).toContain("}, 20000)");
    expect(flat).toContain('document.visibilityState === "visible"');
    expect(flat).toContain('addEventListener("visibilitychange"');
    expect(flat).toContain("clearInterval(timer)");
  });
  it("consulta la ruta ligera de estado y distingue conectado, sin configurar, clave rechazada y desconectado", () => {
    expect(flat).toContain("/v1/admin/models/status");
    for (const t of ["Modelo conectado", "Modelo sin configurar", "Modelo: clave rechazada", "Modelo desconectado"])
      expect(js).toContain(t);
    expect(js).toContain("Comprobar ahora");
  });
  it("el asistente de «Ollama no responde» explica el 401 de Strata y cómo renovar la clave", () => {
    expect(js).toContain("El servidor del modelo rechazó la clave de API");
    expect(js).toContain("start-system.ps1");
  });
  it("el punto de estado respeta «reducir movimiento» y en móvil el texto se recorta sin desbordar", () => {
    const c = css.replace(/\s+/g, " ");
    expect(c).toMatch(/prefers-reduced-motion: reduce\) \{ \.mchip\.bad \.mdot/);
    expect(c).toMatch(/#mchip-t \{ max-width: 38vw; overflow: hidden; text-overflow: ellipsis/);
  });
});

describe("editor de vídeo: respuesta de portadas", () => {
  it("se normaliza al recibirla (una respuesta incompleta no rompe el editor: antes fallaba en la demo con «reading 'map'»)", () => {
    expect(flat).toContain(
      "const NO_COVERS = Object.freeze({ items: [], selected: null, backgrounds: [], engineReady: false });"
    );
    expect(flat).toContain(
      "ED.CV.data = { ...NO_COVERS, ...(await api(`/v1/admin/videos/${id}/covers`)) };".replace("ED.", "")
    );
  });
});
