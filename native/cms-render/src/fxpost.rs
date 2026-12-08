//! Efectos de transición que operan sobre lo ya dibujado (nodo `fx`): mosaico (pixelado) y desenfoque. Solo cuestan durante la
//! ventana de la transición (≈ 0,6 s): fuera de ella el nodo no está visible y no se evalúa.
use crate::gfx::blur;
use resvg::tiny_skia::*;

fn region(cv: &Pixmap, x: f32, y: f32, w: f32, h: f32) -> Option<(usize, usize, usize, usize)> {
    let x0 = x.floor().max(0.0) as usize;
    let y0 = y.floor().max(0.0) as usize;
    let x1 = ((x + w).ceil().max(0.0) as usize).min(cv.width() as usize);
    let y1 = ((y + h).ceil().max(0.0) as usize).min(cv.height() as usize);
    (x1 > x0 && y1 > y0).then_some((x0, y0, x1 - x0, y1 - y0))
}

/// Pixelado: cada baldosa de `tile` píxeles toma el color medio de su contenido (RGBA premultiplicado).
pub fn mosaic(cv: &mut Pixmap, x: f32, y: f32, w: f32, h: f32, tile: f32) {
    let t = tile.round() as usize;
    if t < 2 { return; }
    let Some((rx, ry, rw, rh)) = region(cv, x, y, w, h) else { return };
    let stride = cv.width() as usize * 4;
    let d = cv.data_mut();
    let mut ty = 0;
    while ty < rh {
        let th = t.min(rh - ty);
        let mut tx = 0;
        while tx < rw {
            let tw = t.min(rw - tx);
            let mut s = [0u32; 4];
            for yy in 0..th {
                let row = (ry + ty + yy) * stride + (rx + tx) * 4;
                for xx in 0..tw { for c in 0..4 { s[c] += d[row + xx * 4 + c] as u32; } }
            }
            let n = (tw * th) as u32;
            let avg = [(s[0] / n) as u8, (s[1] / n) as u8, (s[2] / n) as u8, (s[3] / n) as u8];
            for yy in 0..th {
                let row = (ry + ty + yy) * stride + (rx + tx) * 4;
                for xx in 0..tw { d[row + xx * 4..row + xx * 4 + 4].copy_from_slice(&avg); }
            }
            tx += t;
        }
        ty += t;
    }
}

/// Desenfoque gaussiano de la región. Con sigma alto se hace a mitad de resolución (el resultado es igual de difuso y cuesta una cuarta parte).
pub fn soften(cv: &mut Pixmap, x: f32, y: f32, w: f32, h: f32, sigma: f32) {
    if sigma < 0.6 { return; }
    let Some((rx, ry, rw, rh)) = region(cv, x, y, w, h) else { return };
    let Some(mut sub) = Pixmap::new(rw as u32, rh as u32) else { return };
    sub.draw_pixmap(-(rx as i32), -(ry as i32), cv.as_ref(), &PixmapPaint { blend_mode: BlendMode::Source, ..Default::default() }, Transform::identity(), None);
    if sigma > 6.0 && rw >= 8 && rh >= 8 {
        let (sw, sh) = ((rw / 2).max(1) as u32, (rh / 2).max(1) as u32);
        let Some(mut small) = Pixmap::new(sw, sh) else { return };
        let down = Transform::from_scale(sw as f32 / rw as f32, sh as f32 / rh as f32);
        let q = FilterQuality::Bilinear;
        small.draw_pixmap(0, 0, sub.as_ref(), &PixmapPaint { quality: q, blend_mode: BlendMode::Source, ..Default::default() }, down, None);
        blur(&mut small, sigma / 2.0);
        let up = Transform::from_scale(rw as f32 / sw as f32, rh as f32 / sh as f32);
        sub.draw_pixmap(0, 0, small.as_ref(), &PixmapPaint { quality: q, blend_mode: BlendMode::Source, ..Default::default() }, up, None);
    } else {
        blur(&mut sub, sigma);
    }
    // el desenfoque de caja trata lo de fuera como transparente y deja los bordes más débiles: el lienzo es opaco, así que se normaliza el alfa (equivale a repetir el borde)
    for px in sub.data_mut().chunks_exact_mut(4) {
        let a = px[3] as u32;
        if a > 0 && a < 255 {
            for c in 0..3 { px[c] = ((px[c] as u32 * 255 + a / 2) / a).min(255) as u8; }
            px[3] = 255;
        }
    }
    cv.draw_pixmap(rx as i32, ry as i32, sub.as_ref(), &PixmapPaint { blend_mode: BlendMode::Source, ..Default::default() }, Transform::identity(), None);
}

/// Tinte de transición sobre TODO el lienzo (nunca una forma): `white`, `black`, `burn` (sobreexposición cálida) y `bands` (persianas
/// horizontales a todo el ancho). La intensidad `v` (0..1) tiene un TOPE por tipo para que ningún fotograma quede liso (nada de «parpadeos»
/// completamente blancos o negros): como mucho se mezcla un 34-55 % con el color.
pub fn tint(cv: &mut Pixmap, kind: &str, v: f32) {
    let v = v.clamp(0.0, 1.0);
    if v < 0.01 { return; }
    let (w, h) = (cv.width() as usize, cv.height() as usize);
    let d = cv.data_mut();
    let mix = |c: u8, to: f32, k: f32| (c as f32 + (to - c as f32) * k).round().clamp(0.0, 255.0) as u8;
    match kind {
        "white" | "black" => {
            let (to, k) = if kind == "white" { (255.0, 0.34 * v) } else { (0.0, 0.55 * v) };
            for px in d.chunks_exact_mut(4) { for c in 0..3 { px[c] = mix(px[c], to, k); } }
        }
        "burn" => {
            // sobreexposición: se aclara (ganancia) y se tiñe de cálido; techo del 40 % hacia el blanco cálido
            let k = 0.4 * v;
            for px in d.chunks_exact_mut(4) {
                let g = 1.0 + 0.5 * v;
                let (r, gr, b) = ((px[0] as f32 * g).min(255.0), (px[1] as f32 * g).min(255.0), (px[2] as f32 * g).min(255.0));
                px[0] = mix(r as u8, 255.0, k);
                px[1] = mix(gr as u8, 226.0, k);
                px[2] = mix(b as u8, 176.0, k);
            }
        }
        _ => {
            // bandas: 10 franjas a todo el ancho que se oscurecen escalonadas (máx. 60 %), alternando el orden
            let n = 10usize;
            for y in 0..h {
                let k = (y * n / h).min(n - 1);
                let stag = if k % 2 == 0 { 0.0 } else { 0.25 };
                let p = ((v * 1.25 - stag).clamp(0.0, 1.0)) * 0.6;
                if p < 0.005 { continue; }
                let row = &mut d[y * w * 4..(y + 1) * w * 4];
                for px in row.chunks_exact_mut(4) { for c in 0..3 { px[c] = mix(px[c], 0.0, p); } }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn grad() -> Pixmap {
        let mut p = Pixmap::new(64, 32).unwrap();
        for (i, px) in p.pixels_mut().iter_mut().enumerate() {
            let v = ((i % 64) * 4) as u8;
            *px = PremultipliedColorU8::from_rgba(v, v, v, 255).unwrap();
        }
        p
    }
    #[test]
    fn mosaico_deja_baldosas_uniformes_y_conserva_la_media() {
        let mut p = grad();
        let m0: u64 = p.data().iter().map(|&b| b as u64).sum();
        mosaic(&mut p, 0.0, 0.0, 64.0, 32.0, 8.0);
        let (a, b) = (p.pixel(0, 0).unwrap(), p.pixel(7, 7).unwrap());
        assert_eq!((a.red(), a.alpha()), (b.red(), b.alpha()));
        assert_ne!(p.pixel(0, 0).unwrap().red(), p.pixel(8, 0).unwrap().red());
        let m1: u64 = p.data().iter().map(|&b| b as u64).sum();
        assert!((m0 as f64 - m1 as f64).abs() / (m0 as f64) < 0.01);
    }
    #[test]
    fn mosaico_respeta_la_region_y_el_desenfoque_suaviza() {
        let mut p = grad();
        let fuera = p.pixel(40, 5).unwrap().red();
        mosaic(&mut p, 0.0, 0.0, 16.0, 16.0, 8.0);
        assert_eq!(p.pixel(40, 5).unwrap().red(), fuera);
        let mut q = Pixmap::new(40, 40).unwrap();
        q.fill(Color::BLACK);
        for x in 20..40 { for y in 0..40 { q.pixels_mut()[y * 40 + x] = PremultipliedColorU8::from_rgba(255, 255, 255, 255).unwrap(); } }
        soften(&mut q, 0.0, 0.0, 40.0, 40.0, 4.0);
        let m = q.pixel(20, 20).unwrap().red();
        assert!(m > 20 && m < 235, "el borde se difumina: {m}");
        let mut g = Pixmap::new(80, 80).unwrap();
        g.fill(Color::BLACK);
        for x in 40..80 { for y in 0..80 { g.pixels_mut()[y * 80 + x] = PremultipliedColorU8::from_rgba(255, 255, 255, 255).unwrap(); } }
        soften(&mut g, 0.0, 0.0, 80.0, 80.0, 20.0);
        let m2 = g.pixel(40, 40).unwrap().red();
        assert!(m2 > 60 && m2 < 200 && g.pixel(40, 40).unwrap().alpha() == 255, "sigma alto (media resolución): {m2}");
    }
    fn plano(v: u8) -> Pixmap {
        let mut p = Pixmap::new(40, 40).unwrap();
        p.fill(Color::from_rgba8(v, v, v, 255));
        p
    }
    #[test]
    fn tinte_nunca_deja_el_fotograma_liso() {
        // el máximo de cada tipo no vuelve blanco/negro un fotograma de color medio ni uno oscuro/claro
        for (kind, base) in [("white", 40u8), ("black", 200), ("burn", 40), ("bands", 200)] {
            let mut p = plano(base);
            tint(&mut p, kind, 1.0);
            let r = p.pixel(5, 5).unwrap();
            match kind {
                "white" | "burn" => assert!(r.green() < 200, "{kind}: {}", r.green()),
                _ => assert!(r.red() > 40, "{kind}: {}", r.red()),
            }
            assert_eq!(r.alpha(), 255);
        }
    }
    #[test]
    fn tinte_es_gradual_y_cero_no_toca() {
        let mut p = plano(100);
        tint(&mut p, "white", 0.0);
        assert_eq!(p.pixel(0, 0).unwrap().red(), 100);
        let (mut a, mut b) = (plano(100), plano(100));
        tint(&mut a, "white", 0.3);
        tint(&mut b, "white", 0.9);
        assert!(a.pixel(0, 0).unwrap().red() > 100 && b.pixel(0, 0).unwrap().red() > a.pixel(0, 0).unwrap().red());
    }
    #[test]
    fn bandas_cubren_todo_el_ancho_sin_recuadro() {
        let mut p = plano(200);
        tint(&mut p, "bands", 1.0);
        for y in [0usize, 20, 39] { assert_eq!(p.pixel(0, y as u32).unwrap().red(), p.pixel(39, y as u32).unwrap().red()); }
    }
}
