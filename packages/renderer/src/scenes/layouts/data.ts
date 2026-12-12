/** Layouts de datos: stat, compare y steps. */
import { esc } from "../../util.js";
import { fmtNumber } from "../ctx.js";
import { num } from "../ctx.js";
import type { LayoutEnv } from "./env.js";

/** Cifra grande que cuenta de cero al valor, con unidad y etiqueta. */
export function layoutStat(e: LayoutEnv): void {
  const { c, sc, i, K, cx } = e;
  const { W, H, S, wide } = c;
  const v = sc.value ?? 0,
    big = c.fs(wide ? 0.34 : 0.3);
  const cy = H * (K ? 0.5 : 0.46);
  if (K) c.plate("p", cx, H * 0.2, S * 0.2, c.icon(K), "", 0.05);
  c.body.push(
    `<div class="statbox" style="left:0;width:${c.px(W)};top:${c.px(cy - big * 0.6)}">` +
      `<div class="statrow"><span id="${c.e("n")}" class="statnum" style="font-size:${big}px">${esc(fmtNumber(0, i.lang, v))}</span>${sc.unit ? `<span id="${c.e("u")}" class="statunit" style="font-size:${Math.round(big * 0.34)}px">${esc(sc.unit)}</span>` : ""}</div>` +
      `${sc.label ? `<div id="${c.e("l")}" class="statlabel" style="font-size:${c.fs(0.07)}px">${esc(sc.label)}</div>` : ""}` +
      `<div id="${c.e("bar")}" class="statbar" style="width:${c.px(W * 0.5)}"></div></div>`
  );
  c.from("n", { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.6), ease: c.mood.ease }, 0.15);
  if (sc.unit) c.from("u", { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: c.mood.ease }, 0.5);
  if (sc.label) c.from("l", { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: c.mood.ease }, 0.7);
  c.from("bar", { scaleX: 0 }, { scaleX: 1, duration: c.du(1.4), ease: "power2.out" }, 0.4);
  // cuenta de cero hasta la cifra (verificado con el render: V-006); acaba exactamente en el valor
  const dec = Math.min(2, (String(v).split(".")[1] ?? "").length);
  c.a.push(
    `{ const st = { v: 0 }; tl.to(st, { v: ${v}, duration: ${c.du(1.4)}, ease: "power2.out", onUpdate: () => { document.getElementById("${c.e("n")}").textContent = new Intl.NumberFormat(${JSON.stringify(i.lang)}, { minimumFractionDigits: ${dec}, maximumFractionDigits: ${dec} }).format(st.v); } }, ${c.at(0.3)}); }`
  );
}

/** Dos tarjetas enfrentadas con sus barras proporcionales. */
export function layoutCompare(e: LayoutEnv): void {
  const { c, sc, cx } = e;
  const { W, H, wide } = c;
  const items = (sc.items ?? []).slice(0, 2);
  const cw = W * (wide ? 0.36 : 0.4),
    ch = H * (wide ? 0.82 : 0.66),
    top = H * (wide ? 0.09 : 0.14);
  const vals = items.map((it) => num(it.value)),
    mx = Math.max(...vals.map((v) => Math.abs(v ?? 0)), 1e-9);
  items.forEach((it, k) => {
    const x = W * (k ? 0.73 : 0.27),
      left = x - cw / 2;
    const pct = vals[k] !== undefined ? Math.max(8, (Math.abs(vals[k]!) / mx) * 100) : undefined;
    c.body.push(
      `<div id="${c.e(`c${k}`)}" class="card" style="left:${c.px(left)};top:${c.px(top)};width:${c.px(cw)};height:${c.px(ch)}">` +
        `${it.icon ? `<div class="cardic${k ? " b" : ""}">${c.icon(it.icon)}</div>` : ""}` +
        `<div class="cardlabel" style="font-size:${c.fs(0.062)}px">${esc(it.label)}</div>` +
        `${it.value ? `<div class="cardval${k ? " b" : ""}" style="font-size:${c.fs(wide ? 0.12 : 0.105)}px">${esc(it.value)}</div>` : ""}` +
        `${pct !== undefined ? `<div class="cardtrack"><div id="${c.e(`b${k}`)}" class="cardbar${k ? " b" : ""}" style="width:${pct}%"></div></div>` : ""}</div>`
    );
    c.from(
      `c${k}`,
      { y: 50, opacity: 0, scale: 0.94 },
      { y: 0, opacity: 1, scale: 1, duration: c.du(0.6), ease: c.mood.ease },
      0.1 + k * 0.25
    );
    if (pct !== undefined)
      c.from(
        `b${k}`,
        { scaleX: 0, transformOrigin: "0% 50%" },
        { scaleX: 1, duration: c.du(1.0), ease: "power3.out" },
        0.8 + k * 0.2
      );
  });
  c.body.push(
    `<div id="${c.e("vs")}" class="vs" style="left:${c.px(cx - c.fs(0.06))};top:${c.px(top + ch / 2 - c.fs(0.06))};width:${c.px(c.fs(0.12))};height:${c.px(c.fs(0.12))};font-size:${c.fs(0.045)}px">VS</div>`
  );
  c.from("vs", { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: c.du(0.5), ease: "back.out(2.5)" }, 0.5);
}

/** Hasta cuatro pasos encadenados (en fila si es apaisado, en columna si es vertical). */
export function layoutSteps(e: LayoutEnv): void {
  const { c, sc } = e;
  const { W, H, S, wide } = c;
  const items = (sc.items ?? []).slice(0, 4),
    nn = items.length;
  const psize = S * (wide ? 0.3 : 0.2);
  items.forEach((it, k) => {
    const px_ = wide ? W * ((k + 1) / (nn + 1)) : W * 0.2;
    const py_ = wide ? H * 0.4 : H * (nn > 1 ? 0.15 + (k * 0.7) / (nn - 1) : 0.5);
    if (k < nn - 1) {
      const nx = wide ? W * ((k + 2) / (nn + 1)) : W * 0.2,
        ny = wide ? H * 0.4 : H * (0.15 + ((k + 1) * 0.7) / (nn - 1));
      c.body.push(
        `<div id="${c.e(`ln${k}`)}" class="link ${wide ? "" : "v"}" style="left:${c.px(wide ? px_ + psize / 2 : px_ - 2)};top:${c.px(wide ? py_ - 2 : py_ + psize / 2)};${wide ? `width:${c.px(nx - px_ - psize)}` : `height:${c.px(ny - py_ - psize)}`}"></div>`
      );
      c.from(
        `ln${k}`,
        wide ? { scaleX: 0 } : { scaleY: 0 },
        wide
          ? { scaleX: 1, duration: c.du(0.5), ease: "power2.inOut" }
          : { scaleY: 1, duration: c.du(0.5), ease: "power2.inOut" },
        0.5 + k * 0.45
      );
    }
    c.plate(
      `p${k}`,
      px_,
      py_,
      psize,
      it.icon
        ? c.icon(it.icon, k % 2 ? "cb" : "")
        : `<span class="stepnum" style="font-size:${Math.round(psize * 0.5)}px">${k + 1}</span>`,
      k % 2 ? "b" : "",
      0.1 + k * 0.45
    );
    c.body.push(
      `<div id="${c.e(`t${k}`)}" class="steptext" style="${wide ? `left:${c.px(px_ - W / (nn + 1) / 2)};width:${c.px(W / (nn + 1))};top:${c.px(py_ + psize / 2 + 14)};text-align:center` : `left:${c.px(W * 0.2 + psize / 2 + 28)};width:${c.px(W * 0.7 - psize)};top:${c.px(py_ - c.fs(0.04))};text-align:left`};font-size:${c.fs(wide ? 0.088 : 0.062)}px">${esc(it.label)}</div>`
    );
    c.from(
      `t${k}`,
      { y: 24, opacity: 0 },
      { y: 0, opacity: 1, duration: c.du(0.45), ease: c.mood.ease },
      0.35 + k * 0.45
    );
  });
}
