mod anim; mod draw; mod ease; mod gfx; mod gpu; mod blit;
mod fxpost;
mod grain; mod ir; mod parallax; mod text;
use anyhow::{Context, Result};
use rayon::prelude::*;
use resvg::tiny_skia::*;
use std::io::Write;
use std::process::{Command, Stdio};
use std::time::Instant;

/// RGBA (opaco) → I420 (BT.709, rango limitado). Enviar YUV420 a ffmpeg reduce los bytes de la tubería de 4 a 1,5 por píxel.
/// Exige ancho y alto PARES (lo comprueba `validate`): cada Y se calcula de su píxel y cada U/V del promedio de un bloque 2×2.
/// Se recorre con iteradores por filas/bloques (sin indexar) para que el compilador no compruebe límites en cada píxel.
fn rgba_to_i420(src: &[u8], w: usize, h: usize) -> Vec<u8> {
    debug_assert!(w.is_multiple_of(2) && h.is_multiple_of(2) && src.len() >= w * h * 4);
    let mut out = vec![0u8; w * h * 3 / 2];
    let (yp, rest) = out.split_at_mut(w * h);
    let (up, vp) = rest.split_at_mut(w * h / 4);
    for (row, yrow) in src.chunks_exact(w * 4).zip(yp.chunks_exact_mut(w)) {
        for (px, y) in row.chunks_exact(4).zip(yrow.iter_mut()) {
            let (r, g, b) = (px[0] as i32, px[1] as i32, px[2] as i32);
            *y = (16 + ((47 * r + 157 * g + 16 * b + 128) >> 8)) as u8;
        }
    }
    // croma: dos filas de origen → una fila de U y una de V
    for ((rows, urow), vrow) in src.chunks_exact(w * 8).zip(up.chunks_exact_mut(w / 2)).zip(vp.chunks_exact_mut(w / 2)) {
        let (top, bottom) = rows.split_at(w * 4);
        for (((t, b), u), v) in top.chunks_exact(8).zip(bottom.chunks_exact(8)).zip(urow.iter_mut()).zip(vrow.iter_mut()) {
            let sum = |c: usize| t[c] as i32 + t[4 + c] as i32 + b[c] as i32 + b[4 + c] as i32;
            let (r, g, bl) = (sum(0) / 4, sum(1) / 4, sum(2) / 4);
            *u = (128 + ((-26 * r - 87 * g + 112 * bl + 128) >> 8)).clamp(0, 255) as u8;
            *v = (128 + ((112 * r - 102 * g - 10 * bl + 128) >> 8)).clamp(0, 255) as u8;
        }
    }
    out
}

/// Un plan mal formado no debe tumbar el proceso con un `unwrap` (el perfil de release aborta): se rechaza con un mensaje claro.
fn validate(plan: &ir::Plan) -> Result<()> {
    anyhow::ensure!(plan.version == 1, "versión de plan no soportada: {}", plan.version);
    anyhow::ensure!(
        (16..=8192).contains(&plan.width) && (16..=8192).contains(&plan.height),
        "tamaño de lienzo fuera de rango (16..8192): {}x{}",
        plan.width,
        plan.height
    );
    anyhow::ensure!(
        plan.width.is_multiple_of(2) && plan.height.is_multiple_of(2),
        "el ancho y el alto deben ser pares (yuv420p): {}x{}",
        plan.width,
        plan.height
    );
    anyhow::ensure!((1..=120).contains(&plan.fps), "fps fuera de rango (1..120): {}", plan.fps);
    anyhow::ensure!(
        plan.duration.is_finite() && plan.duration > 0.0 && plan.duration <= 3600.0,
        "duración fuera de rango (0..3600 s): {}",
        plan.duration
    );
    Ok(())
}

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let get = |k: &str| args.iter().position(|a| a == k).and_then(|i| args.get(i + 1)).cloned();
    if args.iter().any(|a| a == "--gpu-selftest") { std::process::exit(gpu::selftest()); }
    let plan_path = args.first().filter(|a| !a.starts_with("--")).context("uso: cms-render plan.json -o salida.mp4 [--ffmpeg ruta] [--encoder x264|nvenc] [--preset veryfast] [--snap 1.5,3 --snap-dir dir]")?;
    let out = get("-o");
    let ffmpeg = get("--ffmpeg").unwrap_or_else(|| "ffmpeg".into());
    // el decodificador de clips de vídeo (nodo `gif` con MP4/WebM) usa el mismo ffmpeg
    unsafe { std::env::set_var("CMS_FFMPEG", &ffmpeg); }
    let encoder = get("--encoder").unwrap_or_else(|| "x264".into());
    let preset = get("--preset").unwrap_or_else(|| "veryfast".into());
    let crf = get("--crf").unwrap_or_else(|| "20".into());
    let plan: ir::Plan = serde_json::from_slice(&std::fs::read(plan_path)?).context("plan.json no válido")?;
    validate(&plan)?;
    let (w, h, fps) = (plan.width, plan.height, plan.fps);
    // GPU opcional (parallax): --gpu on|off (o CMS_GPU). Sin GPU utilizable se sigue en CPU, con el mismo resultado.
    let gpu_mode = get("--gpu").or_else(|| std::env::var("CMS_GPU").ok()).unwrap_or_else(|| "off".into());
    if matches!(gpu_mode.as_str(), "on" | "true" | "auto" | "1")
        && let Some(g) = gpu::init() { eprintln!("cms-render: GPU {}", g.name); }
    let t0 = Instant::now();
    let fonts = text::Fonts::new();
    let prep = draw::prepare(&plan.root, &fonts, fps, plan.duration, w, h);
    let t_prep = t0.elapsed().as_secs_f32();
    let frames = (plan.duration * fps as f32).round() as u32;
    let render_rgba = |f: u32| -> Pixmap {
        let t = f as f32 / fps as f32;
        let mut cv = Pixmap::new(w, h).unwrap();
        draw::draw(&prep, &mut cv, Transform::identity(), 1.0, None, t, w, h);
        cv
    };
    if args.iter().any(|a| a == "--bench") {
        for s in [0.5f32, 2.0, 4.0, 6.0, 8.0, 10.0, 12.0] {
            let f = (s * fps as f32) as u32;
            let t1 = Instant::now();
            for k in 0..6 { let _ = render_rgba(f + k); }
            eprintln!("t={s:>4}s  {:.1} ms/fotograma", t1.elapsed().as_secs_f32() * 1000.0 / 6.0);
        }
        // coste de la conversión RGBA → I420 (por fotograma)
        let cv = render_rgba((8.0 * fps as f32) as u32);
        let t1 = Instant::now();
        for _ in 0..20 { std::hint::black_box(rgba_to_i420(cv.data(), w as usize, h as usize)); }
        eprintln!("conversión I420: {:.2} ms/fotograma", t1.elapsed().as_secs_f32() * 1000.0 / 20.0);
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
            render_rgba(f).save_png(format!("{dir}/snap_{s}.png"))?;
        }
        if out.is_none() { return Ok(()); }
    }
    let out = out.context("falta -o salida.mp4")?;
    let rgba_pipe = std::env::var("CMS_RGBA_PIPE").is_ok();
    let mut cmd = Command::new(&ffmpeg);
    cmd.args(["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", if rgba_pipe { "rgba" } else { "yuv420p" }, "-s", &format!("{w}x{h}"), "-framerate", &fps.to_string(), "-i", "-"]);
    let audio = get("--audio").or(plan.audio.clone());
    if let Some(a) = &audio { cmd.args(["-i", a]); }
    // efectos de sonido sintetizados (sin ficheros externos ni licencias): una entrada lavfi por efecto
    let src = |k: &str| match k {
        "pop" => "sine=f=880:d=0.14,afade=t=out:st=0.04:d=0.1,volume=0.5",
        "hit" => "sine=f=96:d=0.3,afade=t=out:st=0.04:d=0.26,volume=0.9",
        _ => "anoisesrc=d=0.45:c=pink:a=0.6,highpass=f=350,lowpass=f=5500,afade=t=in:d=0.18,afade=t=out:st=0.18:d=0.27,volume=0.7",
    };
    let sfx: Vec<&ir::Sfx> = if audio.is_some() { plan.sfx.iter().take(24).collect() } else { vec![] };
    for s in &sfx { cmd.args(["-f", "lavfi", "-i", src(&s.k)]); }
    match encoder.as_str() {
        "nvenc" => { cmd.args(["-c:v", "h264_nvenc", "-preset", "p4", "-cq", &crf]); }
        _ => { cmd.args(["-c:v", "libx264", "-preset", &preset, "-crf", &crf]); }
    }
    cmd.args(["-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart"]);
    // la locución dura 1 s menos que el vídeo: se rellena con silencio (sin -shortest, que cortaría el vídeo)
    if audio.is_some() {
        if sfx.is_empty() {
            cmd.args(["-af", "apad"]);
        } else {
            let mut f = String::from("[1:a]apad[v];");
            let mut labels = String::from("[v]");
            for (i, s) in sfx.iter().enumerate() {
                let ms = (s.t.max(0.0) * 1000.0) as i64;
                f.push_str(&format!("[{}:a]adelay={}|{},volume=0.22[s{}];", i + 2, ms, ms, i));
                labels.push_str(&format!("[s{}]", i));
            }
            f.push_str(&format!("{}amix=inputs={}:duration=first:normalize=0[aout]", labels, sfx.len() + 1));
            cmd.args(["-filter_complex", &f, "-map", "0:v", "-map", "[aout]"]);
        }
        cmd.args(["-c:a", "aac", "-b:a", "160k", "-t", &format!("{:.3}", plan.duration)]);
    }
    cmd.arg(&out);
    let mut child = cmd.stdin(Stdio::piped()).spawn().context("no se pudo ejecutar ffmpeg")?;
    let mut stdin = child.stdin.take().unwrap();
    let batch = rayon::current_num_threads().max(2) as u32 * 2;
    // un hilo escribe en ffmpeg mientras los demás dibujan el siguiente lote (canal acotado: como mucho 2 lotes en memoria)
    let (tx, rx) = std::sync::mpsc::sync_channel::<Vec<u8>>(batch as usize * 2);
    let writer = std::thread::spawn(move || -> std::io::Result<()> { for f in rx { stdin.write_all(&f)?; } Ok(()) });
    let mut f0 = 0;
    // si ffmpeg termina antes de tiempo (audio inexistente, filtro inválido…) la tubería se cierra: se deja de dibujar al instante
    // en vez de renderizar el resto del vídeo para nada (el emisor de TypeScript reintenta sin efectos de sonido: ese reintento cuesta lo mismo)
    let mut aborted = false;
    while f0 < frames && !aborted {
        let n = batch.min(frames - f0);
        let imgs: Vec<Vec<u8>> = (f0..f0 + n).into_par_iter().map(|f| { let p = render_rgba(f); if rgba_pipe { p.data().to_vec() } else { rgba_to_i420(p.data(), w as usize, h as usize) } }).collect();
        for im in imgs { if tx.send(im).is_err() { aborted = true; break; } }
        f0 += n;
    }
    drop(tx);
    let written = writer.join().map_err(|_| anyhow::anyhow!("fallo en el hilo escritor"))?;
    let st = child.wait()?;
    // primero el código de ffmpeg (explica el motivo en su stderr); el error de tubería rota solo es su consecuencia
    anyhow::ensure!(st.success(), "ffmpeg terminó con error (código {:?}) tras {f0} de {frames} fotogramas", st.code());
    written.context("no se pudo escribir en ffmpeg")?;
    eprintln!("cms-render: {frames} fotogramas en {:.2} s (preparación {:.2} s, {} hilos)", t0.elapsed().as_secs_f32(), t_prep, rayon::current_num_threads());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Implementación original (con índices): la nueva debe dar EXACTAMENTE lo mismo.
    fn i420_ref(src: &[u8], w: usize, h: usize) -> Vec<u8> {
        let mut out = vec![0u8; w * h * 3 / 2];
        let (yp, rest) = out.split_at_mut(w * h);
        let (up, vp) = rest.split_at_mut(w * h / 4);
        for y in 0..h {
            for x in 0..w {
                let i = (y * w + x) * 4;
                let (r, g, b) = (src[i] as i32, src[i + 1] as i32, src[i + 2] as i32);
                yp[y * w + x] = (16 + ((47 * r + 157 * g + 16 * b + 128) >> 8)) as u8;
            }
        }
        for y in 0..h / 2 {
            for x in 0..w / 2 {
                let (mut r, mut g, mut b) = (0i32, 0i32, 0i32);
                for (dy, dx) in [(0, 0), (0, 1), (1, 0), (1, 1)] {
                    let i = ((2 * y + dy) * w + 2 * x + dx) * 4;
                    r += src[i] as i32;
                    g += src[i + 1] as i32;
                    b += src[i + 2] as i32;
                }
                let (r, g, b) = (r / 4, g / 4, b / 4);
                up[y * (w / 2) + x] = (128 + ((-26 * r - 87 * g + 112 * b + 128) >> 8)).clamp(0, 255) as u8;
                vp[y * (w / 2) + x] = (128 + ((112 * r - 102 * g - 10 * b + 128) >> 8)).clamp(0, 255) as u8;
            }
        }
        out
    }

    #[test]
    fn la_conversion_nueva_es_identica_a_la_original() {
        // generador congruencial: reproducible y sin dependencias
        let mut s = 0x2545F491u32;
        let mut next = || { s = s.wrapping_mul(1664525).wrapping_add(1013904223); (s >> 24) as u8 };
        for (w, h) in [(2usize, 2usize), (16, 16), (64, 34), (130, 70)] {
            let src: Vec<u8> = (0..w * h * 4).map(|_| next()).collect();
            assert_eq!(rgba_to_i420(&src, w, h), i420_ref(&src, w, h), "{w}x{h}");
        }
    }

    #[test]
    fn blanco_y_negro_dan_los_niveles_de_rango_limitado() {
        let (w, h) = (4usize, 4usize);
        let white = vec![255u8; w * h * 4];
        let o = rgba_to_i420(&white, w, h);
        assert!(o[..w * h].iter().all(|&y| y == 235));
        // el redondeo aritmético del desplazamiento deja el croma del blanco en 127 (igual que la versión original, ver el test de equivalencia)
        assert!(o[w * h..].iter().all(|&c| (127..=129).contains(&c)));
        let black: Vec<u8> = (0..w * h).flat_map(|_| [0u8, 0, 0, 255]).collect();
        let o = rgba_to_i420(&black, w, h);
        assert!(o[..w * h].iter().all(|&y| y == 16));
        assert!(o[w * h..].iter().all(|&c| c == 128));
    }

    fn plan(w: u32, h: u32, fps: u32, d: f32) -> ir::Plan {
        serde_json::from_value(serde_json::json!({
            "version": 1, "width": w, "height": h, "fps": fps, "duration": d,
            "root": { "k": "group", "w": w, "h": h }
        })).unwrap()
    }

    #[test]
    fn un_plan_mal_formado_se_rechaza_con_mensaje_en_vez_de_abortar() {
        assert!(validate(&plan(1080, 1920, 24, 12.0)).is_ok());
        for (w, h, fps, d, msg) in [
            (0, 1920, 24, 12.0, "fuera de rango"),
            (1080, 99999, 24, 12.0, "fuera de rango"),
            (1081, 1920, 24, 12.0, "pares"),
            (1080, 1920, 0, 12.0, "fps"),
            (1080, 1920, 24, 0.0, "duración"),
            (1080, 1920, 24, 1e9, "duración"),
        ] {
            let e = validate(&plan(w, h, fps, d)).unwrap_err().to_string();
            assert!(e.contains(msg), "{w}x{h} {fps} {d}: {e}");
        }
        // NaN no cabe en JSON: se comprueba asignándolo
        let mut nan = plan(1080, 1920, 24, 12.0);
        nan.duration = f32::NAN;
        assert!(validate(&nan).unwrap_err().to_string().contains("duración"));
        let mut p = plan(1080, 1920, 24, 12.0);
        p.version = 2;
        assert!(validate(&p).unwrap_err().to_string().contains("versión"));
    }
}
