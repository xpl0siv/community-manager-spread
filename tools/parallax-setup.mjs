/**
 * Prepara el efecto «parallax» (profundidad en CPU): instala onnxruntime-node (sin tocar package.json) y deja el modelo de profundidad
 * Depth Anything V2 Small (Apache-2.0, 19 MB) en <DATA_ROOT>/models/. El modelo se toma del paquete npm `img-auto-parallax` (MIT, de Anthony Fu),
 * que lo incluye sin modificar, y se comprueba su SHA-256 antes de usarlo.
 *
 *   npm run parallax:setup          (lee DATA_ROOT de tu .env; o:  npm run parallax:setup -- <carpeta de datos>)
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const PKG = "img-auto-parallax@0.3.2";
const ORT = "onnxruntime-node@1.31.1";
const FILE = "depth-anything-v2-small-q4f16.onnx";
const SHA256 = "eca72971aea64216d767c70c534160de53b5435b588d362bac6dbd5a73f9bf1e";

/** Si no se indica, DATA_ROOT se lee del .env de la carpeta actual (el de la instalación normal; docker.env no sirve: ahí es la ruta del contenedor). */
function dataRootFromEnvFile() {
  try {
    const m = /^\s*DATA_ROOT\s*=\s*(.+?)\s*$/m.exec(readFileSync(path.resolve(".env"), "utf8"));
    return m ? m[1].replace(/^["']|["']$/g, "") : "";
  } catch {
    return "";
  }
}
const root = process.argv[2] || process.env.DATA_ROOT || dataRootFromEnvFile();
if (!root) {
  console.error(
    "No encuentro DATA_ROOT. Ejecuta el comando desde la carpeta del proyecto (lee DATA_ROOT de tu .env) o indícalo:\n  npm run parallax:setup -- <carpeta de datos>"
  );
  process.exit(1);
}
console.log(`DATA_ROOT: ${path.resolve(root)}`);
/** npm se lanza con el mismo Node (ruta que expone `npm run`), sin shell: así no hay aviso de seguridad en Windows ni se interpretan argumentos. */
const npmCli = process.env.npm_execpath && /\.c?js$/.test(process.env.npm_execpath) ? process.env.npm_execpath : "";
const runNpm = (args, stdio) =>
  npmCli
    ? execFileSync(process.execPath, [npmCli, ...args], { stdio })
    : execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", args, {
        stdio,
        shell: process.platform === "win32"
      });
const dest = path.join(path.resolve(root), "models", FILE);

console.log(`▶ 1/2 ${ORT} (inferencia en CPU)`);
runNpm(["install", "--no-save", "--no-audit", "--no-fund", ORT], "inherit");

console.log(`▶ 2/2 modelo de profundidad (${FILE}) → ${dest}`);
const tmp = mkdtempSync(path.join(os.tmpdir(), "cms-parallax-"));
try {
  runNpm(["pack", PKG, "--silent", "--pack-destination", tmp], ["ignore", "pipe", "inherit"]);
  const tgz = readdirSync(tmp).find((f) => f.endsWith(".tgz"));
  if (!tgz) throw new Error("npm pack no descargó el paquete");
  // `tar` viene con Windows 10+, macOS y Linux
  execFileSync("tar", ["-xzf", tgz, "-C", tmp, `package/models/${FILE}`], { cwd: tmp, stdio: "inherit" });
  const src = path.join(tmp, "package", "models", FILE);
  const got = createHash("sha256").update(readFileSync(src)).digest("hex");
  if (got !== SHA256)
    throw new Error(`El SHA-256 del modelo no coincide (esperado ${SHA256}, obtenido ${got}): no se instala.`);
  mkdirSync(path.dirname(dest), { recursive: true });
  copyFileSync(src, dest);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(
  "✔ Listo. Activa «Parallax» en la edición de un vídeo (Fondos) o PARALLAX_DEFAULT=true, y reinicia los workers."
);
console.log("  Requiere el motor de render nativo (cms-render). Licencias: ver THIRD_PARTY_NOTICES.md.");
