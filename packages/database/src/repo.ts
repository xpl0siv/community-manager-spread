/** Repositorio de datos: fachada (el código vive en ./repo/, un módulo por agregado). */
export { PgPool, createPool, withTx } from "./repo/core.js";
export type { Db } from "./repo/core.js";
export {
  receiveArticle,
  getArticle,
  claimArticle,
  getRenderInput,
  addReviewFlags,
  setArticleStatus,
  retryEditorial,
  replaceContentAndReanalyze,
  listAwaitingReview,
  saveAnalysis,
  decideReview,
  articlesLastHour,
  getArticleSource
} from "./repo/articles.js";
export type { ArticleRow, RenderInput } from "./repo/articles.js";
export {
  saveRender,
  listAwaitingVideo,
  decideVideo,
  publishVideoNow,
  getVideoEditRow,
  saveVideoEdits,
  requestRegenerate,
  listVideos,
  getVisuals,
  listReviewQueue,
  listVideoTargets
} from "./repo/videos.js";
export type { AssetInput, VisualRecord, RenderMeta, PublishNowResult, VideoEditRow } from "./repo/videos.js";
export {
  loadPublicationJob,
  claimPublication,
  setPublicationStatus,
  completePublication,
  requestReconcile,
  requeueFailedPublication,
  dispatchOutbox
} from "./repo/publications.js";
export type { PublicationJobRow } from "./repo/publications.js";
export {
  updateAccountCredentials,
  loadAccountCredentials,
  AccountBusyError,
  withAccountLock,
  getAccountSecrets,
  setAccountEnabled,
  listAccounts,
  addAccount
} from "./repo/accounts.js";
export {
  getSetting,
  setSetting,
  getChannelContext,
  listChannelContexts,
  setChannelContext,
  getDefaultChannelContext,
  parseArticleVisuals,
  setArticleVisuals,
  getArticleVisuals,
  setArticleContext,
  resolveArticleContext,
  getFeedSubscriptions,
  saveFeedSubscriptions
} from "./repo/settings.js";
export type { ChannelContext, ArticleVisuals, ArticleContextChoice, FeedSubscriptions } from "./repo/settings.js";
export { publicationsDueForMetrics, saveMetrics, latestMetrics } from "./repo/metrics.js";
export type { MetricsDueRow, MetricsInput, LatestMetricsRow } from "./repo/metrics.js";
