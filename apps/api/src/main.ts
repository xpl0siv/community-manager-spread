import { loadConfig } from "./config.js";
import { buildServer } from "./server.js";

const config = loadConfig();
const app = buildServer(config);
await app.listen({ host: config.API_HOST, port: config.API_PORT });
