import { Platform } from "@cms/contracts";
import {
  addAccount,
  getAccountSecrets,
  listAccounts,
  requestReconcile,
  setAccountEnabled,
  updateAccountCredentials
} from "@cms/database";
import { ACCOUNT_FIELDS, createPublisher } from "@cms/publishers";
import { decrypt, encrypt, parseKey } from "@cms/secrets";
import { askHidden } from "../secret-input.js";
import type { DbContext } from "./types.js";

async function readToken(): Promise<string> {
  if (process.env.TELEGRAM_BOT_TOKEN) return process.env.TELEGRAM_BOT_TOKEN;
  return askHidden("Token del bot de Telegram (no se muestra): ");
}

/** Alta de una cuenta de Telegram: el token va por variable o prompt (nunca por argumento) y se guarda cifrado. */
export async function addTelegram({ flags, config, pool }: DbContext): Promise<void> {
  if (!flags.label || !flags["chat-id"]) throw new Error("Faltan --label y --chat-id");
  const { TelegramPublisher } = await import("@cms/publisher-telegram");
  const token = await readToken();
  const pub = new TelegramPublisher({ botToken: token, chatId: flags["chat-id"] });
  const v = await pub.validate();
  if (!v.ok) throw new Error(v.problems.join("; "));
  if (!flags["skip-verify"]) {
    await pub.connect();
    console.log(`Verificado: ${(await pub.getAccountInfo()).name}`);
  }
  const id = await addAccount(pool, {
    platform: "telegram",
    label: flags.label,
    credentials: encrypt(parseKey(config.CREDENTIALS_ENCRYPTION_KEY), JSON.stringify({ botToken: token })),
    config: { chatId: flags["chat-id"] },
    enabled: true
  });
  console.log(`Cuenta guardada (cifrada): ${id}`);
}

/** Alta genérica: campos de configuración por flag, secretos por prompt o CMS_<CAMPO>; nace desactivada salvo Telegram. */
export async function addGeneric({ pos, flags, config, pool }: DbContext): Promise<void> {
  const platform = Platform.safeParse(pos[0]);
  if (!platform.success) throw new Error(`Plataforma no válida. Usa: ${Platform.options.join(", ")}`);
  if (!flags.label) throw new Error("Falta --label");
  const spec = ACCOUNT_FIELDS[platform.data];
  const cfgv: Record<string, string> = {};
  for (const k of spec.config) {
    if (!flags[k]) throw new Error(`Falta --${k}`);
    cfgv[k] = flags[k]!;
  }
  const secret: Record<string, string> = {};
  // los secretos no se ven al teclearlos (ni quedan en el historial del terminal); también valen las variables CMS_<CAMPO>
  for (const k of spec.secret) {
    secret[k] = (process.env[`CMS_${k.toUpperCase()}`] ?? (await askHidden(`${k} (no se muestra): `))).trim();
  }
  const pub = createPublisher(platform.data, cfgv, secret);
  const v = await pub!.validate();
  if (!v.ok) throw new Error(v.problems.join("; "));
  const id = await addAccount(pool, {
    platform: platform.data,
    label: flags.label,
    credentials: encrypt(parseKey(config.CREDENTIALS_ENCRYPTION_KEY), JSON.stringify(secret)),
    config: cfgv,
    enabled: platform.data === "telegram"
  });
  console.log(
    `Cuenta guardada (cifrada): ${id}${platform.data === "telegram" ? "" : "\nNace DESACTIVADA. Compruébala con 'accounts:verify' y actívala con 'accounts:enable'."}`
  );
}

/** Comprueba una cuenta guardada con una llamada de solo lectura (no publica nada). */
export async function verifyAccount({ pos, config, pool }: DbContext): Promise<void> {
  if (!pos[0]) throw new Error("Falta el id");
  const a = await getAccountSecrets(pool, pos[0]);
  if (!a) throw new Error("Cuenta inexistente");
  const key = parseKey(config.CREDENTIALS_ENCRYPTION_KEY);
  const creds = JSON.parse(decrypt(key, a.credentials_encrypted)) as Record<string, string>;
  const pub = createPublisher(a.platform, a.config, creds, async (patch) =>
    updateAccountCredentials(pool, a.id, (cur) => ({ ...cur, ...patch }), {
      decrypt: (b) => decrypt(key, b),
      encrypt: (s) => encrypt(key, s)
    })
  );
  if (!pub) throw new Error("Plataforma no implementada");
  const v = await pub.validate();
  if (!v.ok) throw new Error(v.problems.join("; "));
  const info = await pub.getAccountInfo();
  console.log(`OK  ${a.platform}/${a.label}: ${info.name} (${info.id})`);
}

/** `accounts:enable` y `accounts:disable` comparten código: el nombre del comando decide el sentido. */
export async function toggleAccount({ cmd, pos, pool }: DbContext): Promise<void> {
  if (!pos[0]) throw new Error("Falta el id");
  console.log((await setAccountEnabled(pool, pos[0], cmd === "accounts:enable")) ? "Hecho." : "Cuenta inexistente.");
}

export async function reconcilePublication({ pos, pool }: DbContext): Promise<void> {
  if (!pos[0]) throw new Error("Falta el id");
  const r = await requestReconcile(pool, pos[0]);
  console.log(
    r === "queued"
      ? "Encolado: el worker consultará a la plataforma."
      : r === "no_hint"
        ? "Este trabajo no guardó pista: resuélvelo a mano (POST /v1/publications/:id/resolve)."
        : "El trabajo no está en estado UNKNOWN."
  );
}

export async function listAccountsTable({ pool }: DbContext): Promise<void> {
  console.table(await listAccounts(pool));
}
