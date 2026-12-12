import { randomBytes } from "node:crypto";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { generateKey } from "@cms/secrets";
import { ROOT } from "./paths.js";
import type { Flags } from "./types.js";

/** Sustituye `CLAVE=...` por el valor dado (función de reemplazo: el valor puede llevar `$`). */
const set = (s: string, k: string, v: string): string => s.replace(new RegExp(`^${k}=.*$`, "m"), () => `${k}=${v}`);

/** Crea el .env con secretos generados (sin pisar uno existente: se perderían las credenciales cifradas). */
export async function init(flags: Flags, root: string = ROOT): Promise<void> {
  const file = path.join(process.cwd(), ".env");
  const exists = await access(file).then(
    () => true,
    () => false
  );
  if (exists && !flags.force) {
    console.log(
      ".env ya existe: no se modifica (usa --force para regenerarlo; las credenciales cifradas existentes dejarían de descifrarse)."
    );
    return;
  }
  const pg = randomBytes(18).toString("base64url");
  const dataRoot = flags["data-root"] ?? path.join(process.cwd(), "data");
  const tpl = await readFile(path.join(root, ".env.example"), "utf8");
  let out = tpl;
  out = set(out, "API_KEY", randomBytes(32).toString("base64url"));
  out = set(out, "DATABASE_URL", `postgresql://media:${pg}@127.0.0.1:5432/media`);
  out = set(out, "DATA_ROOT", dataRoot);
  out = set(out, "CREDENTIALS_ENCRYPTION_KEY", generateKey());
  out = set(out, "POSTGRES_PASSWORD", pg);
  await writeFile(file, out, { mode: 0o600 });
  console.log(
    `.env creado. DATA_ROOT=${dataRoot}\nSiguiente: define OLLAMA_MODEL, 'docker compose up -d', 'npm run cms -- migrate'.`
  );
}

/** Crea n8n/.env con una clave de cifrado generada para el n8n propio de Media Factory. */
export async function n8nInit(flags: Flags, root: string): Promise<void> {
  const file = path.join(root, "n8n", ".env");
  const exists = await access(file).then(
    () => true,
    () => false
  );
  if (exists && !flags.force) {
    console.log(
      "n8n/.env ya existe: no se modifica (--force lo regenera; los datos cifrados de n8n dejarían de leerse)."
    );
    return;
  }
  const tpl = await readFile(path.join(root, "n8n", ".env.example"), "utf8");
  await writeFile(
    file,
    tpl.replace(/^N8N_ENCRYPTION_KEY=.*$/m, () => `N8N_ENCRYPTION_KEY=${randomBytes(32).toString("hex")}`),
    { mode: 0o600 }
  );
  console.log(
    "Creado n8n/.env con una clave de cifrado generada (no la compartas ni la subas a git).\n\nSiguiente:\n  1) cd n8n ; docker compose up -d\n  2) docker compose run --rm n8n import:workflow --input=/import/media-factory-feeds.json\n  3) abre http://127.0.0.1:5679, crea el usuario propietario y, en Credentials, una «Header Auth» llamada «Media Factory API key» (nombre x-api-key, valor tu API_KEY)\n  4) elige feeds: npm run cms -- feeds:subscribe --group Spain --limit 10\n  5) prueba con «Disparo manual» y activa el workflow\nVer docs/n8n.md (incluye cómo permitir que el contenedor llegue a la API sin abrirla a tu red)."
  );
}
