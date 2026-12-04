mod anim; mod draw; mod ease; mod gfx; mod ir; mod text;
use anyhow::{Context, Result};
use rayon::prelude::*;
use resvg::tiny_skia::*;
use std::io::Write;
use std::process::{Command, Stdio};
use std::time::Instant;

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let get = |k: &str| args.iter().position(|a| a == k).and_then(|i| args.get(i + 1)).cloned();
    let plan_path = args.first().filter(|a| !a.starts_with("--")).context("uso: cms-render plan.json -o salida.mp4 [--ffmpeg ruta] [--encoder x264|nvenc] [--preset veryfast] [--snap 1.5,3 --snap-dir dir]")?;
    let out = get("-o");
    let ffmpeg = get("--ffmpeg").unwrap_or_else(|| "ffmpeg".into());
    let encoder = get("--encoder").unwrap_or_else(|| "x264".into());
    let preset = get("--preset").unwrap_or_else(|| "veryfast".into());
    let crf = get("--crf").unwrap_or_else(|| "20".into());
    let plan: ir::Plan = serde_json::from_slice(&std::fs::read(plan_path)?).context("plan.json no válido")?;
    anyhow::ensure!(plan.version == 1, "versión de plan no soportada: {}", plan.version);
    let (w, h, fps) = (plan.width, plan.height, plan.fps);
    let t0 = Instant::now();
    let fonts = text::Fonts::new();
    let prep = draw::prepare(&plan.root, &fonts, fps, plan.duration, w, h);
    let t_prep = t0.elapsed().as_secs_f32();
    let frames = (plan.duration * fps as f32).round() as u32;
    let render = |f: u32| -> Pixmap {
        let t = f as f32 / fps as f32;
        let mut cv = Pixmap::new(w, h).unwrap();
        draw::draw(&prep, &mut cv, Transform::identity(), 1.0, None, t, w, h);
        cv
    };
    if args.iter().any(|a| a == "--bench") {
        for s in [0.5f32, 2.0, 4.0, 6.0, 8.0, 10.0, 12.0] {
            let f = (s * fps as f32) as u32;
            let t1 = Instant::now();
            for k in 0..6 { let _ = render(f + k); }
            eprintln!("t={s:>4}s  {:.1} ms/fotograma", t1.elapsed().as_secs_f32() * 1000.0 / 6.0);
        }
        // desglose por nodo de primer nivel en t=8 s
        let tt = 8.0f32;
        let mut cv = Pixmap::new(w, h).unwrap();
        for (i, k) in prep.kids.iter().enumerate() {
            let t1 = Instant::now();
            for _ in 0..5 { draw::draw(k, &mut cv, Transform::identity(), 1.0, None, tt, w, h); }
            eprintln!("  [{i:>2}] {:<8} {:>6.1} ms  {}", k.n.k, t1.elapsed().as_secs_f32() * 200.0, k.n.st.get("text").and_then(|v| v.as_str()).unwrap_or("").chars().take(24).collect::<String>());
        }
        return Ok(());
    }
    // instantáneas para depuración / comparación de paridad
    if let Some(snaps) = get("--snap") {
        let dir = get("--snap-dir").unwrap_or_else(|| ".".into());
        for s in snaps.split(',') {
            let t: f32 = s.parse()?;
            let f = (t * fps as f32).round() as u32;
            render(f).save_png(format!("{dir}/snap_{s}.png"))?;
        }
        if out.is_none() { return Ok(()); }
    }
    let out = out.context("falta -o salida.mp4")?;
    let mut cmd = Command::new(&ffmpeg);
    cmd.args(["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", &format!("{w}x{h}"), "-framerate", &fps.to_string(), "-i", "-"]);
    let audio = get("--audio").or(plan.audio.clone());
    if let Some(a) = &audio { cmd.args(["-i", a]); }
    match encoder.as_str() {
        "nvenc" => { cmd.args(["-c:v", "h264_nvenc", "-preset", "p4", "-cq", &crf]); }
        _ => { cmd.args(["-c:v", "libx264", "-preset", &preset, "-crf", &crf]); }
    }
    cmd.args(["-pix_fmt", "yuv420p", "-movflags", "+faststart"]);
    // la locución dura 1 s menos que el vídeo: se rellena con silencio (sin -shortest, que cortaría el vídeo)
    if audio.is_some() { cmd.args(["-af", "apad", "-c:a", "aac", "-b:a", "160k", "-t", &format!("{:.3}", plan.duration)]); }
    cmd.arg(&out);
    let mut child = cmd.stdin(Stdio::piped()).spawn().context("no se pudo ejecutar ffmpeg")?;
    let mut stdin = child.stdin.take().unwrap();
    let batch = rayon::current_num_threads().max(2) as u32 * 2;
    let mut f0 = 0;
    while f0 < frames {
        let n = batch.min(frames - f0);
        let imgs: Vec<Pixmap> = (f0..f0 + n).into_par_iter().map(render).collect();
        for im in &imgs { stdin.write_all(im.data())?; }
        f0 += n;
    }
    drop(stdin);
    let st = child.wait()?;
    anyhow::ensure!(st.success(), "ffmpeg terminó con error");
    eprintln!("cms-render: {frames} fotogramas en {:.2} s (preparación {:.2} s, {} hilos)", t0.elapsed().as_secs_f32(), t_prep, rayon::current_num_threads());
    Ok(())
}
