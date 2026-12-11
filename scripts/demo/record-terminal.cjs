/**
 * Graba la demo de la terminal de dev.ps1 (fotogramas de scripts/demo/terminal.mts) → docs/media/dev-terminal-demo.mp4 (+ GIF y póster).
 *   node --import tsx scripts/demo/terminal.mts && node scripts/demo/record-terminal.cjs   (Chromium de Playwright + ffmpeg; Playwright solo con require)
 */
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const { mkdirSync, readFileSync, readdirSync, rmSync } = require("node:fs");
const path = require("node:path");

const media = path.resolve(__dirname, "../../docs/media");
const data = JSON.parse(readFileSync(path.join(media, ".dev-terminal.json"), "utf8"));
const tmp = path.join(media, ".rec-term");
const PAGE = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;background:#05070d}
#win{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);background:#0b0e17;border:1px solid #2a3350;border-radius:10px;box-shadow:0 10px 40px #000a;overflow:hidden}
#bar{height:30px;background:#141a2b;display:flex;align-items:center;gap:7px;padding:0 12px;font:600 13px system-ui;color:#9aa6c4}
#bar i{width:12px;height:12px;border-radius:50%;display:inline-block}
pre{margin:0;padding:10px 14px;font:15px/20px "DejaVu Sans Mono","Cascadia Mono",Consolas,monospace;color:#d6dbe8;white-space:pre}
.b{font-weight:700}.d{opacity:.55}
</style><div id="win"><div id="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span style="margin-left:10px">PowerShell · .\\\\scripts\\\\dev.ps1</span></div><pre id="t"></pre></div>
<script>
const COL={30:"#2b3040",31:"#ff6b6b",32:"#4ade80",33:"#facc15",34:"#60a5fa",35:"#e879f9",36:"#22d3ee",37:"#d6dbe8",90:"#6b7488",91:"#ff8f8f",92:"#86efac",93:"#fde047",94:"#93c5fd",95:"#f0abfc",96:"#67e8f9"};
const esc=s=>s.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
function html(line){let out="",open=false,bold=false,dim=false,fg=null;
  const flush=()=>{};const re=/\\x1b\\[([0-9;]*)m/g;let last=0,m;const chunks=[];
  while((m=re.exec(line))){chunks.push([line.slice(last,m.index),{bold,dim,fg}]);
    for(const c of (m[1]||"0").split(";").map(Number)){if(c===0){bold=dim=false;fg=null}else if(c===1)bold=true;else if(c===2)dim=true;else if(c===22){bold=dim=false}else if(c===39)fg=null;else if(COL[c])fg=COL[c];}
    last=re.lastIndex}
  chunks.push([line.slice(last),{bold,dim,fg}]);
  return chunks.filter(c=>c[0]).map(([t,s])=>'<span'+(s.fg||s.bold||s.dim?' class="'+(s.bold?'b ':'')+(s.dim?'d':'')+'"'+(s.fg?' style="color:'+s.fg+'"':''):'')+'>'+esc(t)+'</span>').join("");}
window.start=(frames,ms)=>{const el=document.getElementById("t");const t0=performance.now();let k=-1;
  const step=()=>{const i=Math.min(frames.length-1,Math.floor((performance.now()-t0)/ms));if(i!==k){k=i;el.innerHTML=frames[i].map(html).join("\\n");}
    if(i<frames.length-1)requestAnimationFrame(step);else window.done=true;};step();};
</script>`;

(async () => {
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({
    viewport: { width: 1180, height: 720 },
    recordVideo: { dir: tmp, size: { width: 1180, height: 720 } }
  });
  const p = await ctx.newPage();
  await p.setContent(PAGE);
  await p.waitForTimeout(400);
  await p.evaluate(([f]) => window.start(f, 100), [data.frames]);
  await p.waitForFunction(() => window.done === true, null, { timeout: 120000 });
  await p.waitForTimeout(600);
  await ctx.close();
  await b.close();
  const webm = path.join(
    tmp,
    readdirSync(tmp).find((f) => f.endsWith(".webm"))
  );
  const mp4 = path.join(media, "dev-terminal-demo.mp4");
  const ff = (a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a]);
  ff([
    "-ss",
    "0.4",
    "-i",
    webm,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "24",
    "-preset",
    "slow",
    "-movflags",
    "+faststart",
    "-an",
    mp4
  ]);
  ff([
    "-i",
    mp4,
    "-t",
    "22",
    "-vf",
    "fps=8,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=bayer:bayer_scale=4",
    path.join(media, "dev-terminal-demo-preview.gif")
  ]);
  ff(["-ss", "6", "-i", mp4, "-frames:v", "1", path.join(media, "dev-terminal-demo-poster.png")]);
  rmSync(tmp, { recursive: true, force: true });
  console.log("ok", mp4);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
