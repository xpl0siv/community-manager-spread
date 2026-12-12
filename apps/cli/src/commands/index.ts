import { devSession } from "../dev.js";
import { selfTest } from "../selftest.js";
import {
  addGeneric,
  addTelegram,
  listAccountsTable,
  reconcilePublication,
  toggleAccount,
  verifyAccount
} from "./accounts.js";
import { migrateDb } from "./database.js";
import { doctor } from "./doctor.js";
import { feedSubscriptions } from "./feed-subscriptions.js";
import { feedGroupsList, feedSelection, feedSources, importAtlasFeeds } from "./feeds.js";
import { giphyTest, imagesTest } from "./media.js";
import { newsFeed, newsSearch } from "./news.js";
import { addArticle, demoArticle, reviewDecide, reviewList, videoDecide, videoList } from "./review.js";
import { init, n8nInit } from "./setup.js";
import { setupTts, ttsSamples } from "./tts.js";
import { noEnv, withConfig, withDb, type Command } from "./types.js";

/** Los comandos de autodiagnóstico comparten implementación: el nombre decide qué pieza se prueba. */
const selfTestCommand = withConfig(({ cmd, config, flags }) =>
  selfTest(cmd as Parameters<typeof selfTest>[0], config, flags)
);

/**
 * Registro nombre → comando. Añadir un comando es añadir una entrada aquí (y su línea en `help.ts`);
 * `main()` no necesita conocer ninguno. Es un `Map` para que nombres como «constructor» no resuelvan a nada.
 */
export const COMMANDS: ReadonlyMap<string, Command> = new Map<string, Command>([
  // antes de exigir .env: su trabajo es crearlo o diagnosticarlo
  ["init", noEnv(({ flags, root }) => init(flags, root))],
  ["doctor", noEnv(() => doctor())],
  ["setup:tts", noEnv(({ flags }) => setupTts(flags))],
  // solo configuración
  [
    "dev",
    withConfig(({ config, flags, root }) =>
      devSession(config, { root, demo: "demo" in flags, verbose: "verbose" in flags })
    )
  ],
  ["ai:test", selfTestCommand],
  ["tts:test", selfTestCommand],
  ["render:test", selfTestCommand],
  ["render:bench", selfTestCommand],
  ["n8n:init", withConfig(({ flags, root }) => n8nInit(flags, root))],
  ["news:search", withConfig(newsSearch)],
  ["news:feed", withConfig(newsFeed)],
  ["feeds:import-atlas", withConfig(importAtlasFeeds)],
  ["feeds:sources", withConfig(() => feedSources())],
  ["feeds:groups", withConfig(feedGroupsList)],
  ["feeds:list", withConfig(feedSelection)],
  ["feeds:check", withConfig(feedSelection)],
  ["feeds:export", withConfig(feedSelection)],
  ["tts:samples", withConfig(ttsSamples)],
  ["giphy:test", withConfig(giphyTest)],
  ["images:test", withConfig(imagesTest)],
  // con base de datos
  ["migrate", withDb(({ pool }) => migrateDb(pool))],
  ["accounts:add-telegram", withDb(addTelegram)],
  ["accounts:add", withDb(addGeneric)],
  ["accounts:verify", withDb(verifyAccount)],
  ["accounts:enable", withDb(toggleAccount)],
  ["accounts:disable", withDb(toggleAccount)],
  ["accounts:list", withDb(listAccountsTable)],
  ["publications:reconcile", withDb(reconcilePublication)],
  ["article:add", withDb(addArticle)],
  ["demo:article", withDb(demoArticle)],
  ["feeds:subscribe", withDb(feedSubscriptions)],
  ["feeds:subscriptions", withDb(feedSubscriptions)],
  ["feeds:unsubscribe", withDb(feedSubscriptions)],
  ["review:list", withDb(reviewList)],
  ["review:approve", withDb(reviewDecide)],
  ["review:reject", withDb(reviewDecide)],
  ["video:list", withDb(videoList)],
  ["video:approve", withDb(videoDecide)],
  ["video:reject", withDb(videoDecide)]
]);
