use resvg::{tiny_skia::*, usvg};
use rayon::prelude::*;
use std::io::Write;
use std::process::{Command, Stdio};
use std::time::Instant;

const W: u32 = 1080;
const H: u32 = 1920;
const FPS: u32 = 24;
const SECS: u32 = 9;

fn svg_sprite(svg: &str, w: u32, h: u32, opt: &usvg::Options) -> Pixmap {
    let tree = usvg::Tree::from_str(svg, opt).expect("svg");
    let mut pm = Pixmap::new(w, h).unwrap();
    let s = tree.size();
    let sc = (w as f32 / s.width()).min(h as f32 / s.height());
    resvg::render(&tree, Transform::from_scale(sc, sc), &mut pm.as_mut());
    pm
}

fn main() {
    let t_all = Instant::now();
    let mut opt = usvg::Options::default();
    opt.fontdb_mut().load_system_fonts();
    let icon_svg = std::fs::read_to_string(std::env::args().nth(1).unwrap()).unwrap().replace("currentColor", "#fbbf24");
    let t0 = Instant::now();
    let icon = svg_sprite(&icon_svg, 360, 360, &opt);
    let mk_text = |s: &str, size: u32, weight: u32| {
        let svg = format!("<svg xmlns='http://www.w3.org/2000/svg' width='960' height='{}'><text x='480' y='{}' font-family='Inter' font-size='{}' font-weight='{}' fill='white' text-anchor='middle'>{}</text></svg>", size * 2, size * 3 / 2, size, weight, s);
        svg_sprite(&svg, 960, size * 2, &opt)
    };
    let t1 = mk_text("El Ayuntamiento de Valencia", 64, 700);
    let t2 = mk_text("aprueba un nuevo carril bici", 56, 600);
    let t3 = mk_text("4,5 km · 1,2 M€ de presupuesto", 48, 500);
    println!("sprites: {:.0} ms", t0.elapsed().as_secs_f32() * 1000.0);

    // fondo estático
    let mut bg = Pixmap::new(W, H).unwrap();
    {
        let mut p = Paint::default();
        p.shader = LinearGradient::new(Point::from_xy(0.0, 0.0), Point::from_xy(0.0, H as f32),
            vec![GradientStop::new(0.0, Color::from_rgba8(36, 20, 3, 255)), GradientStop::new(1.0, Color::from_rgba8(74, 42, 8, 255))],
            SpreadMode::Pad, Transform::identity()).unwrap();
        bg.fill_rect(Rect::from_xywh(0.0, 0.0, W as f32, H as f32).unwrap(), &p, Transform::identity(), None);
    }

    let mut child = Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", &format!("{}x{}", W, H), "-framerate", &FPS.to_string(), "-i", "-",
            "-f", "lavfi", "-i", &format!("sine=frequency=220:duration={}", SECS), "-c:v", "libx264", "-preset", &std::env::var("PRESET").unwrap_or("veryfast".into()), "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", "out.mp4"])
        .stdin(Stdio::piped()).spawn().unwrap();
    let mut stdin = child.stdin.take().unwrap();

    let frames = FPS * SECS;
    let start_render = Instant::now();
    let render_frame = |f: u32| -> Pixmap {
        let t = f as f32 / FPS as f32;
        let mut canvas = Pixmap::new(W, H).unwrap();
        // fondo + manchas a 1/4 de resolución y un único escalado bilineal (el degradado ya es suave: no necesita desenfoque)
        let mut lo = Pixmap::new(W / 4, H / 4).unwrap();
        {
            let mut p = Paint::default();
            p.shader = LinearGradient::new(Point::from_xy(0.0, 0.0), Point::from_xy(0.0, (H / 4) as f32),
                vec![GradientStop::new(0.0, Color::from_rgba8(36, 20, 3, 255)), GradientStop::new(1.0, Color::from_rgba8(74, 42, 8, 255))],
                SpreadMode::Pad, Transform::identity()).unwrap();
            lo.fill_rect(Rect::from_xywh(0.0, 0.0, (W / 4) as f32, (H / 4) as f32).unwrap(), &p, Transform::identity(), None);
        }
        for (i, (cx, cy, r, col)) in [(300.0f32, 500.0f32, 700.0f32, (251u8, 191u8, 36u8)), (800.0, 1300.0, 800.0, (251, 146, 60)), (200.0, 1600.0, 600.0, (120, 53, 15)), (900.0, 300.0, 500.0, (180, 83, 9))].iter().enumerate() {
            let dx = (t * 0.6 + i as f32).sin() * 120.0;
            let dy = (t * 0.45 + i as f32 * 1.7).cos() * 120.0;
            let c = Point::from_xy((cx + dx) / 4.0, (cy + dy) / 4.0);
            let r = r / 4.0;
            let mut p = Paint::default();
            p.shader = RadialGradient::new(c, 0.0, c, r, vec![GradientStop::new(0.0, Color::from_rgba8(col.0, col.1, col.2, 110)), GradientStop::new(1.0, Color::from_rgba8(col.0, col.1, col.2, 0))],
                SpreadMode::Pad, Transform::identity()).unwrap();
            lo.fill_rect(Rect::from_xywh(c.x - r, c.y - r, 2.0 * r, 2.0 * r).unwrap(), &p, Transform::identity(), None);
        }
        canvas.draw_pixmap(0, 0, lo.as_ref(), &PixmapPaint { quality: FilterQuality::Bilinear, ..Default::default() }, Transform::from_scale(4.0, 4.0), None);
        let mut pb = PathBuilder::new();
        pb.push_rect(Rect::from_xywh(240.0, 380.0, 600.0, 600.0).unwrap());
        let path = pb.finish().unwrap();
        let mut glass = Paint::default(); glass.set_color_rgba8(255, 255, 255, 36);
        canvas.fill_path(&path, &glass, FillRule::Winding, Transform::identity(), None);
        let pop = (1.0 - (-(t * 5.0)).exp()).min(1.0);
        let sc = pop * (1.0 + 0.04 * (t * 2.0).sin());
        let tf = Transform::from_translate(540.0 - 180.0 * sc, 680.0 - 180.0 * sc).pre_scale(sc, sc);
        canvas.draw_pixmap(0, 0, icon.as_ref(), &PixmapPaint { opacity: pop, quality: FilterQuality::Bilinear, ..Default::default() }, tf, None);
        for (k, (spr, y)) in [(&t1, 1060.0f32), (&t2, 1160.0), (&t3, 1260.0)].iter().enumerate() {
            let a = ((t - 0.3 - k as f32 * 0.35) * 3.0).clamp(0.0, 1.0);
            let off = (1.0 - a) * 40.0;
            canvas.draw_pixmap(60, (*y + off) as i32, spr.as_ref(), &PixmapPaint { opacity: a, quality: FilterQuality::Nearest, ..Default::default() }, Transform::identity(), None);
        }
        canvas
    };
    let batch = 16u32;
    let mut f0 = 0;
    while f0 < frames {
        let n = batch.min(frames - f0);
        let imgs: Vec<Pixmap> = (f0..f0 + n).into_par_iter().map(|f| render_frame(f)).collect();
        for im in &imgs { stdin.write_all(im.data()).unwrap(); }
        f0 += n;
    }
    let render_ms = start_render.elapsed().as_secs_f32() * 1000.0;
    let _ = &bg;
    drop(stdin);
    child.wait().unwrap();
    println!("fotogramas: {} · dibujo+pipe {:.1} ms/fotograma (con {} hilos) · TOTAL {:.1} s (incluye codificar con ffmpeg)", frames, render_ms / frames as f32, rayon::current_num_threads(), t_all.elapsed().as_secs_f32());
}
