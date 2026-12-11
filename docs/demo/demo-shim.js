/* Modo DEMO del panel: sin servidor. Sustituye fetch() por respuestas grabadas (fixtures.json, datos ficticios) y desactiva toda acción que escriba. */
(() => {
  const real = window.fetch.bind(window);
  let fx = null;
  const load = fetch("./fixtures.json")
    .then((r) => r.json())
    .then((j) => (fx = j));
  try {
    sessionStorage.setItem("cms-key", "demo");
  } catch {}
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  window.fetch = async (input, init = {}) => {
    const u = typeof input === "string" ? input : input.url;
    if (!u.startsWith("/v1/") && !u.startsWith("/media/")) return real(input, init);
    await load;
    const method = (init.method || "GET").toUpperCase();
    if (method !== "GET")
      return json({ message: "Modo demo: esta acción está desactivada (no se guarda ni se envía nada)." }, 403);
    const p = u.split("?")[0];
    if (p in fx) return json(fx[p]);
    if (p.startsWith("/media/")) return new Response("", { status: 404 });
    return json({ items: [] });
  };
  document.addEventListener("DOMContentLoaded", () => {
    const b = document.createElement("div");
    b.setAttribute("role", "note");
    b.style.cssText =
      "position:fixed;left:0;right:0;bottom:0;z-index:99999;padding:6px 12px;background:#f5df4d;color:#040e1f;font:600 13px system-ui;text-align:center";
    b.textContent = "DEMO con datos ficticios · solo lectura · el panel real se ejecuta en tu equipo";
    document.body.appendChild(b);
  });
})();
