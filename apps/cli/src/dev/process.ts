import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { formatLog } from "../devlog.js";
import { paint } from "../tui.js";
import type { DevCtx } from "./context.js";

/** Termina los procesos hijos (API y workers). En Windows se mata el árbol entero con taskkill. */
export function stopAll(ctx: DevCtx): void {
  ctx.quitting = true;
  for (const c of ctx.children) {
    try {
      if (process.platform === "win32" && c.pid)
        spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); // mata también a los nietos
      else c.kill("SIGTERM");
    } catch {
      /* ya terminó */
    }
  }
}

/** Salida ordenada: restaura la terminal, para los hijos y termina el proceso. */
export function quit(ctx: DevCtx): never {
  ctx.ui.stop();
  stopAll(ctx);
  console.log("Hasta luego. SPREAD the news.");
  process.exit(0);
}

/** Redirige stdout/stderr del hijo a la franja de registros y avisa si muere sin que lo hayamos pedido. */
function pipeLogs(ctx: DevCtx, tag: string, child: ChildProcess): void {
  for (const stream of [child.stdout, child.stderr]) {
    if (!stream) continue;
    const rl = readline.createInterface({ input: stream });
    rl.on("line", (l) => {
      const f = formatLog(tag, l, { color: ctx.st.color, verbose: ctx.verbose });
      if (f) ctx.ui.log(f);
    });
  }
  child.on("exit", (code) => {
    if (!ctx.quitting)
      ctx.ui.log(paint.red(ctx.st, `${tag} terminó (código ${code}). Pulsa Ctrl+C y revisa el error.`));
  });
}

export function startChild(ctx: DevCtx, tag: string, script: string): ChildProcess {
  // `--import tsx` ejecuta el programa en ESTE proceso hijo (con `tsx cli.mjs` habría un nieto que sobrevive al cierre)
  const c = spawn(process.execPath, ["--import", "tsx", path.join(ctx.root, script)], {
    cwd: ctx.root,
    env: { ...process.env, FORCE_COLOR: "0" },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  ctx.children.push(c);
  pipeLogs(ctx, tag, c);
  return c;
}

/** Abre un fichero o URL con el programa del sistema; sin navegador/reproductor no pasa nada. */
export function openTarget(target: string): void {
  const cmd =
    process.platform === "win32"
      ? (["cmd", ["/c", "start", "", target]] as const)
      : process.platform === "darwin"
        ? (["open", [target]] as const)
        : (["xdg-open", [target]] as const);
  try {
    spawn(cmd[0], [...cmd[1]], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } catch {
    /* sin navegador */
  }
}

/** Sonda rápida de un ejecutable: true si sale con código 0 en menos de 4 s. */
export function probeCmd(cmd: string, args: string[]): Promise<boolean> {
  return new Promise<boolean>((res) => {
    try {
      const c = spawn(cmd, args, { stdio: "ignore", windowsHide: true });
      const t = setTimeout(() => {
        c.kill();
        res(false);
      }, 4000);
      c.on("error", () => {
        clearTimeout(t);
        res(false);
      });
      c.on("exit", (code) => {
        clearTimeout(t);
        res(code === 0);
      });
    } catch {
      res(false);
    }
  });
}
