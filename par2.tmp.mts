import { execFileSync } from "node:child_process";
import { buildNativePlan, renderNative } from "/home/user/community-manager-spread/packages/renderer/src/index.ts";
const S = "/tmp/claude-0/s/246058116696/scratchpad/par";
const inp: any = { template: "news-vertical", title: "Prueba de sticker", script: "Frase uno de prueba. Frase dos de prueba.", audioPath: `${S}/a.mp3`, audioDurationSec: 8, cues: [], language: "es", category: "local", urgency: 0.2, sourceLabel: "example.com", images: [], projectDir: S,
  sticker: { path: `${S}/s.gif`, width: 200, height: 200, credit: "GIF vía GIPHY" } };
const { plan } = buildNativePlan(inp);
await renderNative({ plan, output: "", planPath: `${S}/gifplan.json`, snap: [1, 3.0, 3.6, 4.2], snapDir: S });
console.log("ok");
