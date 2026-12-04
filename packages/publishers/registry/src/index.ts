import type { Platform } from "@cms/contracts";
import type { Publisher } from "@cms/publisher-core";
import { TelegramPublisher } from "@cms/publisher-telegram";
import { YouTubePublisher } from "@cms/publisher-youtube";
import { FacebookPublisher } from "@cms/publisher-facebook";
import { InstagramPublisher } from "@cms/publisher-instagram";
import { TikTokPublisher } from "@cms/publisher-tiktok";
import { LinkedInPublisher } from "@cms/publisher-linkedin";
import { XPublisher } from "@cms/publisher-x";

type Rotate = (patch: Record<string, string>) => Promise<void> | void;
const s = (v: unknown) => (typeof v === "string" ? v : "");

/** Construye el adaptador de una cuenta a partir de su configuración (no secreta) y credenciales (descifradas). */
export function createPublisher(
  platform: Platform,
  cfg: Record<string, unknown>,
  cred: Record<string, string>,
  onRotate?: Rotate
): Publisher | undefined {
  switch (platform) {
    case "telegram":
      return new TelegramPublisher({ botToken: s(cred.botToken), chatId: s(cfg.chatId) });
    case "youtube":
      return new YouTubePublisher({
        clientId: s(cred.clientId),
        clientSecret: s(cred.clientSecret),
        refreshToken: s(cred.refreshToken),
        privacy: (["private", "unlisted", "public"].includes(s(cfg.privacy)) ? cfg.privacy : "private") as "private"
      });
    case "facebook":
      return new FacebookPublisher({ pageId: s(cfg.pageId), pageAccessToken: s(cred.pageAccessToken) });
    case "instagram":
      return new InstagramPublisher({ igUserId: s(cfg.igUserId), accessToken: s(cred.accessToken), onRotate });
    case "tiktok":
      return new TikTokPublisher({
        clientKey: s(cred.clientKey),
        clientSecret: s(cred.clientSecret),
        refreshToken: s(cred.refreshToken),
        onRotate,
        privacy: (["SELF_ONLY", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "PUBLIC_TO_EVERYONE"].includes(
          s(cfg.privacy)
        )
          ? cfg.privacy
          : "SELF_ONLY") as "SELF_ONLY"
      });
    case "linkedin":
      return new LinkedInPublisher({ accessToken: s(cred.accessToken), authorUrn: s(cfg.authorUrn) });
    case "x":
      return new XPublisher({
        clientId: s(cred.clientId),
        clientSecret: cred.clientSecret,
        refreshToken: s(cred.refreshToken),
        onRotate
      });
    default:
      return undefined;
  }
}

/** Qué campos pide cada plataforma: `config` es público (se lista), `secret` va cifrado. Lo usa el CLI. */
export const ACCOUNT_FIELDS: Record<Exclude<Platform, never>, { config: string[]; secret: string[] }> = {
  telegram: { config: ["chatId"], secret: ["botToken"] },
  youtube: { config: [], secret: ["clientId", "clientSecret", "refreshToken"] },
  facebook: { config: ["pageId"], secret: ["pageAccessToken"] },
  instagram: { config: ["igUserId"], secret: ["accessToken"] },
  tiktok: { config: [], secret: ["clientKey", "clientSecret", "refreshToken"] },
  linkedin: { config: ["authorUrn"], secret: ["accessToken"] },
  x: { config: [], secret: ["clientId", "clientSecret", "refreshToken"] }
};
