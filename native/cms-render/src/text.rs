//! Texto: medición, ajuste de líneas (con equilibrado), y rasterizado con Inter incrustada (OFL).
use crate::gfx::*;
use resvg::{tiny_skia::*, usvg};
use std::collections::HashMap;

const FONTS: [(u32, &[u8]); 6] = [
    (400, include_bytes!("../fonts/Inter-Regular.otf")), (500, include_bytes!("../fonts/Inter-Medium.otf")),
    (600, include_bytes!("../fonts/Inter-SemiBold.otf")), (700, include_bytes!("../fonts/Inter-Bold.otf")),
    (800, include_bytes!("../fonts/Inter-ExtraBold.otf")), (900, include_bytes!("../fonts/Inter-Black.otf")),
];

/// Monoespaciada para código (JetBrains Mono, OFL 1.1): solo 400 y 700.
const MONO: [(u32, &[u8]); 2] = [(400, include_bytes!("../fonts/JetBrainsMono-Regular.ttf")), (700, include_bytes!("../fonts/JetBrainsMono-Bold.ttf"))];

pub struct Fonts {
    pub opt: usvg::Options<'static>,
    faces: Vec<(u32, ttf_parser::Face<'static>)>,
    mono: Vec<(u32, ttf_parser::Face<'static>)>,
    adv: std::cell::RefCell<HashMap<(u32, char), f32>>,
}
// Solo se usa desde un hilo (la preparación); el dibujo por fotograma no mide texto.
unsafe impl Sync for Fonts {}
unsafe impl Send for Fonts {}

#[derive(Clone, Debug)]
pub struct TStyle { pub fs: f32, pub fw: u32, pub color: String, pub ls: f32, pub lh: f32, pub width: f32, pub align: String, pub upper: bool, pub balance: bool, pub mono: bool, pub shadow: Option<(f32, f32, f32, String)> }
impl Default for TStyle { fn default() -> Self { Self { fs: 32.0, fw: 700, color: "#ffffff".into(), ls: 0.0, lh: 1.2, width: 0.0, align: "left".into(), upper: false, balance: false, mono: false, shadow: None } } }

pub struct WordBox { pub text: String, pub x: f32, pub w: f32, pub line: usize }
pub struct Layout { pub words: Vec<WordBox>, pub w: f32, pub h: f32 }

impl Fonts {
    pub fn new() -> Self {
        let mut opt = usvg::Options::default();
        for (_, d) in FONTS.iter().chain(MONO.iter()) { opt.fontdb_mut().load_font_data(d.to_vec()); }
        opt.font_family = "Inter".into();
        let faces = FONTS.iter().map(|(w, d)| (*w, ttf_parser::Face::parse(d, 0).expect("fuente"))).collect();
        let mono = MONO.iter().map(|(w, d)| (*w, ttf_parser::Face::parse(d, 0).expect("fuente mono"))).collect();
        Fonts { opt, faces, mono, adv: Default::default() }
    }
    fn set(&self, mono: bool) -> &Vec<(u32, ttf_parser::Face<'static>)> { if mono { &self.mono } else { &self.faces } }
    fn face(&self, fw: u32, mono: bool) -> &ttf_parser::Face<'static> {
        let w = self.set(mono).iter().min_by_key(|(w, _)| (*w as i32 - fw as i32).abs()).unwrap();
        &w.1
    }
    fn weight(&self, fw: u32, mono: bool) -> u32 { self.set(mono).iter().min_by_key(|(w, _)| (*w as i32 - fw as i32).abs()).unwrap().0 }
    pub fn advance(&self, ch: char, st: &TStyle) -> f32 {
        let wt = self.weight(st.fw, st.mono) + if st.mono { 10_000 } else { 0 };
        let base = *self.adv.borrow_mut().entry((wt, ch)).or_insert_with(|| {
            let f = self.face(wt % 10_000, st.mono);
            f.glyph_index(ch).and_then(|g| f.glyph_hor_advance(g)).map(|a| a as f32 / f.units_per_em() as f32).unwrap_or(0.55)
        });
        base * st.fs + st.ls * st.fs
    }
    pub fn text_w(&self, s: &str, st: &TStyle) -> f32 { s.chars().map(|c| self.advance(c, st)).sum() }
    /// ascendente y descendente (en fracción del cuerpo) de la hhea
    pub fn metrics(&self, st: &TStyle) -> (f32, f32) {
        let f = self.face(self.weight(st.fw, st.mono), st.mono);
        let u = f.units_per_em() as f32;
        (f.ascender() as f32 / u, -(f.descender() as f32) / u)
    }

    pub fn layout(&self, text: &str, st: &TStyle) -> Layout {
        let t = if st.upper { text.to_uppercase() } else { text.to_string() };
        let words: Vec<&str> = t.split_whitespace().collect();
        // cada palabra se mide sin su espaciado final, pero al dibujar la línea entera ese espaciado sí va antes del espacio: el hueco entre
        // palabras lo incluye (si no, con letter-spacing la caja quedaba más estrecha que la línea y el texto salía descentrado y cortado)
        let space = self.advance(' ', st) + st.ls * st.fs;
        let ww: Vec<f32> = words.iter().map(|w| self.text_w(w, st) - st.ls * st.fs).collect();
        let wrap = |max: f32| -> Vec<usize> {
            // devuelve el número de línea de cada palabra
            let mut lines = vec![]; let mut cur = 0.0; let mut ln = 0;
            for (i, w) in ww.iter().enumerate() {
                if i > 0 && cur + space + w > max && cur > 0.0 { ln += 1; cur = *w; } else { cur += if i == 0 || cur == 0.0 { *w } else { space + w }; }
                lines.push(ln);
            }
            lines
        };
        let mut max = if st.width > 0.0 { st.width } else { f32::MAX / 4.0 };
        let mut asg = wrap(max);
        if st.balance && st.width > 0.0 {
            let n = asg.last().copied().unwrap_or(0);
            if n > 0 { // estrecha el ancho mientras se mantenga el número de líneas
                let (mut lo, mut hi) = (st.width * 0.4, st.width);
                for _ in 0..14 { let mid = (lo + hi) / 2.0; if wrap(mid).last().copied() == Some(n) && ww.iter().all(|w| *w <= mid) { hi = mid; } else { lo = mid; } }
                max = hi; asg = wrap(max);
            }
        }
        let nl = asg.last().copied().map(|l| l + 1).unwrap_or(0);
        let mut widths = vec![0.0f32; nl];
        for (i, w) in ww.iter().enumerate() { let l = asg[i]; widths[l] += if widths[l] > 0.0 { space + w } else { *w }; }
        let block_w = if st.width > 0.0 { st.width } else { widths.iter().cloned().fold(0.0, f32::max) };
        let mut cursor = vec![0.0f32; nl];
        let mut out = Vec::new();
        for (i, w) in words.iter().enumerate() {
            let l = asg[i];
            let start = match st.align.as_str() { "center" => (block_w - widths[l]) / 2.0, "right" => block_w - widths[l], _ => 0.0 };
            let x = start + cursor[l];
            cursor[l] += ww[i] + space;
            out.push(WordBox { text: w.to_string(), x, w: ww[i], line: l });
        }
        Layout { words: out, w: block_w, h: nl as f32 * st.lh * st.fs }
    }

    /// Baseline (desde el borde superior de la caja de línea) según el modelo de CSS: semi-interlineado centrado.
    pub fn baseline(&self, st: &TStyle) -> f32 {
        let (a, d) = self.metrics(st);
        let lh = st.lh * st.fs;
        (lh - (a + d) * st.fs) / 2.0 + a * st.fs
    }

    /// Dibuja una cadena en una sola línea. Devuelve (pixmap, desplazamiento x, y respecto a la esquina superior izquierda de la caja de línea).
    pub fn render_run(&self, s: &str, st: &TStyle, color: &str) -> (Pixmap, f32, f32) {
        let s = if st.upper { s.to_uppercase() } else { s.to_string() };
        let w = self.text_w(&s, st).ceil().max(1.0);
        let lh = (st.lh * st.fs).ceil().max(1.0);
        let (sig, sdx, sdy) = st.shadow.as_ref().map(|(dx, dy, b, _)| (*b / 2.0, *dx, *dy)).unwrap_or((0.0, 0.0, 0.0));
        let pad = (sig * 3.0 + sdx.abs().max(sdy.abs()) + 4.0).ceil() as u32;
        let base = self.baseline(st);
        let svg = format!(
            "<svg xmlns='http://www.w3.org/2000/svg' width='{}' height='{}'><text x='0' y='{}' font-family='{}' font-weight='{}' font-size='{}' letter-spacing='{}' fill='{}'>{}</text></svg>",
            w as u32 + 2, lh as u32, base, if st.mono { "JetBrains Mono" } else { "Inter" }, self.weight(st.fw, st.mono), st.fs, st.ls * st.fs, color, xml_escape(&s));
        let mut pm = Pixmap::new(w as u32 + 2, lh as u32).unwrap();
        if let Ok(tree) = usvg::Tree::from_str(&svg, &self.opt) { resvg::render(&tree, Transform::identity(), &mut pm.as_mut()); }
        match &st.shadow {
            Some((dx, dy, b, c)) if st.shadow.is_some() => {
                let sh = shadow_of(&pm, pad, *dx, *dy, *b / 2.0, parse_color(c));
                let mut out = sh;
                out.draw_pixmap(pad as i32, pad as i32, pm.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
                (out, -(pad as f32), -(pad as f32))
            }
            _ => (pm, 0.0, 0.0),
        }
    }
}

fn xml_escape(s: &str) -> String { s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('\'', "&apos;") }


#[cfg(test)]
mod ls_tests {
    use super::*;
    #[test]
    fn con_espaciado_la_caja_de_la_linea_mide_lo_que_se_dibuja() {
        // «REPASO · 2003 – 2026» con letter-spacing salía cortado: la caja se medía sin el espaciado previo a cada espacio
        let f = Fonts::new();
        for ls in [0.0f32, 0.14, 0.5] {
            let st = TStyle { fs: 40.0, fw: 800, ls, align: "center".into(), ..Default::default() };
            let txt = "REPASO · 2003 – 2026";
            let lay = f.layout(txt, &st);
            let run = f.text_w(txt, &st);
            // la línea dibujada (todo seguido) mide su anchura menos el espaciado tras el último carácter, que no se ve
            assert!((lay.w - (run - ls * 40.0)).abs() < 0.5, "ls={ls}: caja {} vs línea {}", lay.w, run - ls * 40.0);
            // y cada palabra empieza donde la pondría el dibujo seguido
            let w0 = f.text_w("REPASO ", &st);
            assert!((lay.words[1].x - lay.words[0].x - w0).abs() < 0.5);
        }
    }
}
