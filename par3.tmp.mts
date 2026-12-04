import { buildNativePlan, renderNative } from "/home/user/community-manager-spread/packages/renderer/src/index.ts";
const S = "/tmp/claude-0/s/246058116696/scratchpad/par";
const inp: any = { template: "news-vertical", title: "El Ayuntamiento de Valencia aprueba un nuevo carril bici en la avenida del Puerto", script: "El Ayuntamiento de Valencia aprobó un carril bici de 4,5 kilómetros. Las obras empezarán en septiembre.", audioPath: `${S}/a.mp3`, audioDurationSec: 9, cues: [], language: "es", category: "local", urgency: 0.2, sourceLabel: "example.com", projectDir: S, location: "Valencia",
  images: [{ path: `${S}/photo.jpg`, credit: "Autor · CC0" }], viral: { hook: false, cta: false }, scenes: [{ layout: "hero", anchor: "El Ayuntamiento", icons: ["bicycle"] }, { layout: "place", anchor: "Las obras", icons: ["pin"], keyword: "Valencia" }] };
const { plan } = buildNativePlan(inp);
await renderNative({ plan, output: "", planPath: `${S}/photoplan.json`, snap: [3], snapDir: S });
console.log("ok");
