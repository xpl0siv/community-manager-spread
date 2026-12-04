import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { buildProject, buildNativePlan, renderNative } from "/home/user/community-manager-spread/packages/renderer/src/index.ts";
const S = "/tmp/claude-0/s/246058116696/scratchpad/par";
const name = process.argv[2] ?? "A";
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=14", "-c:a", "libmp3lame", `${S}/a.mp3`]);
const SCRIPT = "El pleno del Ayuntamiento de Valencia aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto. Las obras empezarán en septiembre y costarán 1,2 millones de euros. El portavoz de la oposición criticó la falta de consulta a los comerciantes de la zona.";
const base: any = { template: "news-vertical", title: "El Ayuntamiento de Valencia aprueba un nuevo carril bici en la avenida del Puerto", script: SCRIPT, audioPath: `${S}/a.mp3`, audioDurationSec: 14,
  cues: [{ start: 0.2, end: 5.3, text: "El pleno del Ayuntamiento de Valencia aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto." }, { start: 5.6, end: 9.8, text: "Las obras empezarán en septiembre y costarán 1,2 millones de euros." }, { start: 10.1, end: 13.6, text: "El portavoz de la oposición criticó la falta de consulta a los comerciantes de la zona." }],
  language: "es", category: "local", urgency: 0.2, location: "Valencia", sourceLabel: "example.com", images: [] };
const SETS: Record<string, any> = {
  A: { scenes: [{ layout: "place", anchor: "El pleno del Ayuntamiento", icons: ["pin"], keyword: "Valencia" }, { layout: "stat", anchor: "carril bici de 4,5", value: 4.5, unit: "km", label: "carril bici" }, { layout: "travel", anchor: "Las obras empezarán", icons: ["bicycle"], keyword: "carril bici" }, { layout: "hero", anchor: "El portavoz de la oposición", icons: ["microphone"] }], direction: { palette: "teal", mood: "calm", background: "aurora", transition: "fade" }, dataPoints: [{ label: "Presupuesto", value: 1.2, unit: "M€", excerpt: "x" }] },
  B: { scenes: [{ layout: "duo", anchor: "El pleno del Ayuntamiento", icons: ["city hall", "bicycle"] }, { layout: "compare", anchor: "carril bici de 4,5", items: [{ label: "Longitud", value: "4,5 km" }, { label: "Presupuesto", value: "1,2 M€" }] }, { layout: "steps", anchor: "Las obras empezarán", items: [{ label: "Aprobación", icon: "city hall" }, { label: "Obras" , icon: "construction" }, { label: "Apertura" }] }, { layout: "quote", anchor: "El portavoz de la oposición", text: "falta de consulta a los comerciantes", by: "Luis Ferrer" }], direction: { palette: "amber", mood: "serious", background: "grid", transition: "push" } },
  C: { scenes: [{ layout: "rise", anchor: "El pleno del Ayuntamiento", icons: ["money-bag"] }, { layout: "headline", anchor: "carril bici de 4,5", text: "Nuevo carril bici" }, { layout: "orbit", anchor: "Las obras empezarán", icons: ["city", "bicycle", "money-bag", "calendar"] }, { layout: "alert", anchor: "El portavoz de la oposición", icons: ["siren"], text: "Sin consulta previa" }, { layout: "crowd", anchor: "los comerciantes", icons: ["person"] }], direction: { palette: "crimson", mood: "urgent", background: "rays", transition: "wipe" }, urgency: 0.9 },
  D: { scenes: [{ layout: "fall", anchor: "El pleno del Ayuntamiento", icons: ["car"] }, { layout: "hero", anchor: "Las obras empezarán", icons: ["bicycle"], keyword: "carril bici" }], direction: { palette: "violet", mood: "positive", background: "dots", transition: "zoom" }, dataPoints: [{ label: "Longitud", value: 4.5, unit: "km", excerpt: "x" }, { label: "Presupuesto", value: 1.2, unit: "km", excerpt: "y" }] },
  E: { scenes: [{ layout: "hero", anchor: "El pleno del Ayuntamiento", icons: ["bicycle"] }, { layout: "place", anchor: "Las obras empezarán", icons: ["pin"], keyword: "Valencia" }], direction: { palette: "azure", mood: "somber", background: "spotlight", transition: "fade" }, location: undefined },
  F: { scenes: [{ layout: "hero", anchor: "El pleno del Ayuntamiento", icons: ["bicycle"] }, { layout: "travel", anchor: "Las obras empezarán", icons: ["bicycle", "city"] }], direction: { palette: "emerald", mood: "energetic", background: "waves", transition: "push" }, category: "sports", dataPoints: [{ label: "Presupuesto", value: 1.2, unit: "M€", excerpt: "x" }] }
};
const inp = { ...base, ...SETS[name] };
mkdirSync(`${S}/${name}`, { recursive: true });
const times = (process.argv[3] ?? "1.5,3.5,6,8,11").split(",").map(Number);
await buildProject({ ...inp, projectDir: `${S}/${name}/proj` });
const { plan } = buildNativePlan(inp);
await renderNative({ plan, output: "", planPath: `${S}/${name}/plan.json`, snap: times, snapDir: `${S}/${name}` }); await renderNative({ plan, output: `${S}/${name}/viral.mp4`, planPath: `${S}/${name}/plan2.json` }); console.log("sfx", plan.sfx?.length);
console.log("ok", name, times.join(","));
