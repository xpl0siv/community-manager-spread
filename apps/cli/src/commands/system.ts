import { execFile } from "node:child_process";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

/** `execFile` con promesas: lo comparten doctor, setup:tts y las comprobaciones de herramientas. */
export const run = promisify(execFile);

export const ENV_HINT = "No se encontró .env en la carpeta actual. Ejecuta primero: npm run cms -- init";

export async function hasEnvFile(): Promise<boolean> {
  return access(path.join(process.cwd(), ".env")).then(
    () => true,
    () => false
  );
}

/** Ejecuta un programa y devuelve su salida, o undefined si no existe o falla (nunca lanza). */
export async function tryRun(cmd: string, args: string[]): Promise<string | undefined> {
  try {
    return (await run(cmd, args, { timeout: 30_000, windowsHide: true })).stdout.trim();
  } catch {
    return undefined;
  }
}

export async function findPython(): Promise<{ cmd: string; pre: string[] } | undefined> {
  const candidates: [string, string[]][] =
    process.platform === "win32"
      ? [
          ["py", ["-3"]],
          ["python", []]
        ]
      : [
          ["python3", []],
          ["python", []]
        ];
  for (const [cmd, pre] of candidates)
    if ((await tryRun(cmd, [...pre, "--version"]))?.startsWith("Python 3")) return { cmd, pre };
  return undefined;
}

/** Cambia (o añade) una clave del .env conservando el resto; el fichero queda solo legible por el usuario. */
export async function setEnvValue(key: string, value: string): Promise<void> {
  const file = path.join(process.cwd(), ".env");
  const text = await readFile(file, "utf8");
  const re = new RegExp(`^${key}=.*$`, "m");
  await writeFile(
    file,
    re.test(text) ? text.replace(re, () => `${key}=${value}`) : `${text.replace(/\s*$/, "\n")}${key}=${value}\n`,
    { mode: 0o600 }
  );
}
