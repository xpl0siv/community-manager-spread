/** Layouts de texto: quote y headline. */
import { esc } from "../../util.js";
import type { LayoutEnv } from "./env.js";

/** Cita con comillas grandes y el texto revelado palabra a palabra. */
export function layoutQuote(e: LayoutEnv): void {
  const { c, sc } = e;
  const { W, H, wide } = c;
  const t = sc.text ?? "",
    len = t.length;
  const f = len <= 60 ? 0.078 : len <= 110 ? 0.064 : 0.052,
    fsz = c.fs(wide ? f * 1.3 : f);
  c.body.push(
    `<div id="${c.e("qm")}" class="qmark" style="left:${c.px(W * 0.06)};top:${c.px(H * 0.04)};font-size:${c.fs(wide ? 0.4 : 0.3)}px">“</div>`
  );
  c.from("qm", { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 0.9, duration: c.du(0.6), ease: c.mood.pop }, 0.05);
  c.body.push(
    `<div class="qwrap" style="left:${c.px(W * 0.07)};width:${c.px(W * 0.86)};top:${c.px(H * (wide ? 0.2 : 0.24))}">`
  );
  c.words("q", t, 'qtext" style="font-size:' + fsz + "px", 0.3, 0.05);
  c.body.push(`</div>`);
  if (sc.by) {
    c.body.push(
      `<div id="${c.e("by")}" class="qby" style="left:${c.px(W * 0.07)};bottom:${c.px(H * 0.06)};font-size:${c.fs(wide ? 0.07 : 0.05)}px">— ${esc(sc.by)}</div>`
    );
    c.from(
      "by",
      { x: -30, opacity: 0 },
      { x: 0, opacity: 1, duration: c.du(0.5), ease: c.mood.ease },
      0.3 + Math.min(t.split(/\s+/).length, 20) * 0.05 + 0.2
    );
  }
}

/** Titular que entra palabra a palabra con la más larga resaltada. */
export function layoutHeadline(e: LayoutEnv): void {
  const { c, sc } = e;
  const { W, H, wide } = c;
  const t = sc.text ?? "",
    len = t.length,
    f = len <= 14 ? 0.2 : len <= 28 ? 0.14 : 0.1;
  const ws = t.split(/\s+/).filter(Boolean),
    accent = ws.reduce((best, w, k) => (w.length >= (ws[best]?.length ?? 0) ? k : best), 0);
  c.body.push(
    `<div id="${c.e("h")}" class="headline" style="left:${c.px(W * 0.06)};width:${c.px(W * 0.88)};top:${c.px(H * (wide ? 0.12 : 0.2))};font-size:${c.fs(wide ? f * 0.85 : f)}px">${ws.map((w, k) => `<span class="wm"><span id="${c.e(`w${k}`)}" class="wd${k === accent ? " acc" : ""}">${esc(w)}</span></span>`).join(" ")}</div>`
  );
  ws.forEach((_, k) =>
    c.from(
      `w${k}`,
      { y: "120%", rotation: 4, opacity: 0 },
      { y: "0%", rotation: 0, opacity: 1, duration: c.du(0.55), ease: c.mood.ease },
      0.15 + k * 0.14
    )
  );
  c.body.push(
    `<div id="${c.e("u")}" class="statbar" style="left:${c.px(W * 0.06)};width:${c.px(W * 0.3)};bottom:${c.px(H * 0.18)};position:absolute"></div>`
  );
  c.from(
    "u",
    { scaleX: 0, transformOrigin: "0% 50%" },
    { scaleX: 1, duration: c.du(0.8), ease: "power3.out" },
    0.5 + ws.length * 0.14
  );
}
