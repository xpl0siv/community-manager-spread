//! Primitivas de rasterizado: colores CSS, rectángulos redondeados, degradados, desenfoque y sombras.
use resvg::tiny_skia::*;
use serde_json::Value;

pub fn parse_color(s: &str) -> Color {
    let s = s.trim();
    if let Some(h) = s.strip_prefix('#') {
        let hex = |i: usize, n: usize| u8::from_str_radix(&h[i..i + n], 16).unwrap_or(0);
        return match h.len() {
            3 => { let c = |i| { let v = hex(i, 1); v * 16 + v }; Color::from_rgba8(c(0), c(1), c(2), 255) }
            6 => Color::from_rgba8(hex(0, 2), hex(2, 2), hex(4, 2), 255),
            8 => Color::from_rgba8(hex(0, 2), hex(2, 2), hex(4, 2), hex(6, 2)),
            _ => Color::BLACK,
        };
    }
    if let Some(r) = s.strip_prefix("rgba(").or_else(|| s.strip_prefix("rgb(")) {
        let p: Vec<f32> = r.trim_end_matches(')').split(',').filter_map(|x| x.trim().parse().ok()).collect();
        if p.len() >= 3 { return Color::from_rgba8(p[0] as u8, p[1] as u8, p[2] as u8, (p.get(3).copied().unwrap_or(1.0) * 255.0).round() as u8); }
    }
    Color::BLACK
}

pub fn with_alpha(c: Color, a: f32) -> Color { Color::from_rgba(c.red(), c.green(), c.blue(), (c.alpha() * a).clamp(0.0, 1.0)).unwrap_or(c) }

/// CSS `#rrggbb` → SVG hex tal cual (para inyectar en SVG).
pub fn svg_color(s: &str) -> String { s.to_string() }

pub fn rrect_path(x: f32, y: f32, w: f32, h: f32, r: f32) -> Option<Path> {
    let r = r.min(w / 2.0).min(h / 2.0).max(0.0);
    let mut pb = PathBuilder::new();
    if r <= 0.01 { pb.push_rect(Rect::from_xywh(x, y, w, h)?); return pb.finish(); }
    let k = 0.5522847 * r;
    pb.move_to(x + r, y);
    pb.line_to(x + w - r, y);
    pb.cubic_to(x + w - r + k, y, x + w, y + r - k, x + w, y + r);
    pb.line_to(x + w, y + h - r);
    pb.cubic_to(x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h);
    pb.line_to(x + r, y + h);
    pb.cubic_to(x + r - k, y + h, x, y + h - r + k, x, y + h - r);
    pb.line_to(x, y + r);
    pb.cubic_to(x, y + r - k, x + r - k, y, x + r, y);
    pb.close();
    pb.finish()
}

pub fn ellipse_path(x: f32, y: f32, w: f32, h: f32) -> Option<Path> {
    let (cx, cy, rx, ry) = (x + w / 2.0, y + h / 2.0, w / 2.0, h / 2.0);
    let (kx, ky) = (0.5522847 * rx, 0.5522847 * ry);
    let mut pb = PathBuilder::new();
    pb.move_to(cx + rx, cy);
    pb.cubic_to(cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry);
    pb.cubic_to(cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy);
    pb.cubic_to(cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry);
    pb.cubic_to(cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy);
    pb.close();
    pb.finish()
}

/// Relleno CSS: color sólido o `{lin: {a: grados, s: [[pos, color], ...]}}` o `{rad: {s: [[pos,color],...]}}` (elipse centrada).
pub fn fill_shader(fill: &Value, x: f32, y: f32, w: f32, h: f32) -> Option<Shader<'static>> {
    if let Some(c) = fill.as_str() { return Some(Shader::SolidColor(parse_color(c))); }
    let stops = |v: &Value| -> Vec<GradientStop> {
        v.get("s").and_then(|s| s.as_array()).map(|a| a.iter().filter_map(|e| {
            let p = e.get(0)?.as_f64()? as f32; let c = e.get(1)?.as_str()?;
            Some(GradientStop::new(p.clamp(0.0, 1.0), parse_color(c)))
        }).collect()).unwrap_or_default()
    };
    if let Some(l) = fill.get("lin") {
        let a = l.get("a").and_then(|v| v.as_f64()).unwrap_or(180.0) as f32;
        let rad = a.to_radians();
        let (dx, dy) = (rad.sin(), -rad.cos());
        let len = (w * rad.sin()).abs() + (h * rad.cos()).abs();
        let (cx, cy) = (x + w / 2.0, y + h / 2.0);
        let p0 = Point::from_xy(cx - dx * len / 2.0, cy - dy * len / 2.0);
        let p1 = Point::from_xy(cx + dx * len / 2.0, cy + dy * len / 2.0);
        return LinearGradient::new(p0, p1, stops(l), SpreadMode::Pad, Transform::identity());
    }
    if let Some(r) = fill.get("rad") {
        let (cx, cy) = (x + w / 2.0, y + h / 2.0);
        let rr = (w / 2.0).max(h / 2.0).max(1.0);
        let t = Transform::from_translate(cx, cy).pre_scale(w / 2.0 / rr, h / 2.0 / rr).pre_translate(-cx, -cy);
        return RadialGradient::new(Point::from_xy(cx, cy), 0.0, Point::from_xy(cx, cy), rr, stops(r), SpreadMode::Pad, t);
    }
    None
}

/// Desenfoque gaussiano aproximado (3 pasadas de caja) sobre RGBA premultiplicado.
pub fn blur(pm: &mut Pixmap, sigma: f32) {
    if sigma < 0.4 { return; }
    let (w, h) = (pm.width() as usize, pm.height() as usize);
    let n = (3.0f32).max(3.0);
    let wi = ((12.0 * sigma * sigma / n + 1.0).sqrt()).floor() as i32;
    let wl = if wi % 2 == 0 { wi - 1 } else { wi }.max(1);
    let wu = wl + 2;
    let m = ((12.0 * sigma * sigma - n * (wl * wl) as f32 - 4.0 * n * wl as f32 - 3.0 * n) / (-4.0 * wl as f32 - 4.0)).round() as i32;
    let sizes = [if 0 < m { wl } else { wu }, if 1 < m { wl } else { wu }, if 2 < m { wl } else { wu }];
    let mut a: Vec<u8> = pm.data().to_vec();
    let mut b = vec![0u8; a.len()];
    for s in sizes {
        box_h(&a, &mut b, w, h, ((s - 1) / 2) as usize);
        box_v(&b, &mut a, w, h, ((s - 1) / 2) as usize);
    }
    pm.data_mut().copy_from_slice(&a);
}

fn box_h(src: &[u8], dst: &mut [u8], w: usize, h: usize, r: usize) {
    let div = (2 * r + 1) as u32;
    for y in 0..h {
        for c in 0..4 {
            let row = y * w * 4 + c;
            let mut acc: u32 = 0;
            for x in 0..=r.min(w - 1) { acc += src[row + x * 4] as u32; }
            // borde: los píxeles fuera cuentan como 0 (transparente)
            for x in 0..w {
                dst[row + x * 4] = (acc / div) as u8;
                let add = x + r + 1; let sub = x as isize - r as isize;
                if add < w { acc += src[row + add * 4] as u32; }
                if sub >= 0 { acc -= src[row + sub as usize * 4] as u32; }
            }
        }
    }
}

fn box_v(src: &[u8], dst: &mut [u8], w: usize, h: usize, r: usize) {
    let div = (2 * r + 1) as u32;
    for x in 0..w {
        for c in 0..4 {
            let col = x * 4 + c;
            let mut acc: u32 = 0;
            for y in 0..=r.min(h - 1) { acc += src[col + y * w * 4] as u32; }
            for y in 0..h {
                dst[col + y * w * 4] = (acc / div) as u8;
                let add = y + r + 1; let sub = y as isize - r as isize;
                if add < h { acc += src[col + add * w * 4] as u32; }
                if sub >= 0 { acc -= src[col + sub as usize * w * 4] as u32; }
            }
        }
    }
}

/// Sombra de `src` (solo su alfa), teñida con `color`, desplazada y desenfocada. Devuelve un pixmap del tamaño de `src` ampliado en `pad`.
pub fn shadow_of(src: &Pixmap, pad: u32, dx: f32, dy: f32, sigma: f32, color: Color) -> Pixmap {
    let (w, h) = (src.width() + 2 * pad, src.height() + 2 * pad);
    let mut out = Pixmap::new(w, h).unwrap();
    // silueta teñida
    let mut sil = Pixmap::new(src.width(), src.height()).unwrap();
    let (r, g, b, a) = ((color.red() * 255.0) as u32, (color.green() * 255.0) as u32, (color.blue() * 255.0) as u32, color.alpha());
    for (s, d) in src.data().chunks_exact(4).zip(sil.data_mut().chunks_exact_mut(4)) {
        let al = s[3] as f32 / 255.0 * a;
        d[0] = (r as f32 * al) as u8; d[1] = (g as f32 * al) as u8; d[2] = (b as f32 * al) as u8; d[3] = (al * 255.0) as u8;
    }
    out.draw_pixmap(pad as i32 + dx.round() as i32, pad as i32 + dy.round() as i32, sil.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    blur(&mut out, sigma);
    out
}

pub fn over(dst: &mut Pixmap, src: &Pixmap, x: i32, y: i32, opacity: f32) {
    dst.draw_pixmap(x, y, src.as_ref(), &PixmapPaint { opacity, quality: FilterQuality::Nearest, ..Default::default() }, Transform::identity(), None);
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn colores_css() {
        let c = parse_color("#2dd4bf"); assert_eq!((c.red() * 255.0).round() as u8, 0x2d);
        let c = parse_color("rgba(255,255,255,.5)"); assert!((c.alpha() - 0.5).abs() < 0.01);
        let c = parse_color("#04201f66"); assert!((c.alpha() - 0.4).abs() < 0.01);
    }
    #[test]
    fn desenfoque_conserva_la_energia() {
        let mut p = Pixmap::new(64, 64).unwrap();
        for i in 0..p.data().len() / 4 { if (i % 64 > 28 && i % 64 < 36) && (i / 64 > 28 && i / 64 < 36) { p.data_mut()[i * 4 + 3] = 255; } }
        let before: u32 = p.data().chunks(4).map(|c| c[3] as u32).sum();
        blur(&mut p, 4.0);
        let after: u32 = p.data().chunks(4).map(|c| c[3] as u32).sum();
        assert!((after as f32 - before as f32).abs() / (before as f32) < 0.08);
    }
}
