use std::process::{Command, Stdio};
use crate::anim::*;
use crate::gfx::*;
use crate::ir::*;
use crate::text::*;
use resvg::{tiny_skia::*, usvg};
use std::collections::HashMap;

pub struct Sprite { pub pm: Pixmap, pub ox: f32, pub oy: f32, pub sc: f32, pub soft: bool }

pub struct WordPrep { pub white: Sprite, pub acc: Sprite, pub x: f32, pub y: f32, pub s: f32, pub e: f32 }

pub enum Extra {
    Fx(String),
    None,
    Words(Vec<WordPrep>),
    Counter(HashMap<String, Sprite>),
    Pattern { pm: Pixmap, tile: f32, mask: Option<Mask> },
    Wedges,
    Darken(Vec<f32>),
    /// grano de película: mosaico repetido que se suma al lienzo (ver grain.rs); None si la imagen no se pudo leer
    Grain(Option<crate::grain::Grain>),
    Gif { frames: Vec<(Pixmap, f32)>, total: f32 },
    /// foto con profundidad: se desplaza e ilumina en cada fotograma (ver parallax.rs)
    Parallax(Option<crate::parallax::ParData>),
}

pub struct Prep { pub n: Node, pub bx: f32, pub by: f32, pub bw: f32, pub bh: f32, pub base: f32, pub sprite: Option<Sprite>, pub extra: Extra, pub kids: Vec<Prep> }

fn pm(w: f32, h: f32) -> Pixmap { Pixmap::new(w.ceil().max(1.0) as u32, h.ceil().max(1.0) as u32).expect("pixmap") }

fn shadows(n: &Node, key: &str) -> Vec<(f32, f32, f32, String)> {
    let one = |v: &serde_json::Value| (v.get("dx").and_then(|x| x.as_f64()).unwrap_or(0.0) as f32, v.get("dy").and_then(|x| x.as_f64()).unwrap_or(0.0) as f32,
        v.get("b").and_then(|x| x.as_f64()).unwrap_or(0.0) as f32, v.get("c").and_then(|x| x.as_str()).unwrap_or("#000000").to_string());
    match n.v(key) { Some(serde_json::Value::Array(a)) => a.iter().map(one).collect(), Some(v @ serde_json::Value::Object(_)) => vec![one(v)], _ => vec![] }
}

fn tstyle(n: &Node) -> TStyle {
    let sh = shadows(n, "tsh").into_iter().next();
    TStyle { fs: n.f("fs", 32.0), fw: n.f("fw", 700.0) as u32, color: n.s("color").unwrap_or("#ffffff").to_string(), ls: n.f("ls", 0.0), lh: n.f("lh", 1.2),
        width: n.f("tw", n.w), align: n.s("align").unwrap_or("left").to_string(), upper: n.b("upper"), balance: n.b("balance"), mono: n.b("mono"), shadow: sh }
}

fn rect_sprite(n: &Node, w: f32, h: f32) -> Sprite {
    let r = n.f("rad", 0.0).max(n.f("radp", 0.0) / 100.0 * w.min(h));
    let mut shape = pm(w, h);
    if let Some(fill) = n.v("fill")
        && let (Some(path), Some(shader)) = (rrect_path(0.0, 0.0, w, h, r), fill_shader(fill, 0.0, 0.0, w, h)) {
            let mut p = Paint::default(); p.shader = shader; p.anti_alias = true;
            shape.fill_path(&path, &p, FillRule::Winding, Transform::identity(), None);
        }
    let sw = n.f("bw", 0.0);
    if sw > 0.0
        && let (Some(path), Some(c)) = (rrect_path(sw / 2.0, sw / 2.0, w - sw, h - sw, (r - sw / 2.0).max(0.0)), n.s("bc")) {
            let mut p = Paint::default(); p.set_color(parse_color(c)); p.anti_alias = true;
            let mut stroke = Stroke { width: sw, ..Default::default() };
            if let Some(d) = n.v("bdash").and_then(|v| v.as_array()) { let v: Vec<f32> = d.iter().filter_map(|x| x.as_f64()).map(|x| x as f32).collect(); if v.len() >= 2 { stroke.dash = StrokeDash::new(v, 0.0); } }
            shape.stroke_path(&path, &p, &stroke, Transform::identity(), None);
        }
    if let Some(ac) = n.s("accentBar") { // borde izquierdo de 8 px que sigue la curva de la esquina
        let mut a = pm(w, h);
        if let Some(path) = rrect_path(0.0, 0.0, w, h, r) { let mut p = Paint::default(); p.set_color(parse_color(ac)); p.anti_alias = true; a.fill_path(&path, &p, FillRule::Winding, Transform::identity(), None); }
        let aw = a.width() as usize;
        for (i, px) in a.data_mut().chunks_exact_mut(4).enumerate() { if (i % aw) >= 8 { px.copy_from_slice(&[0, 0, 0, 0]); } }
        shape.draw_pixmap(0, 0, a.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    }
    if let Some(hl) = n.s("hl") { // sombra interior superior de 2 px (inset 0 2px 0)
        let mut a = pm(w, h);
        if let Some(path) = rrect_path(0.0, 0.0, w, h, r) { let mut p = Paint::default(); p.set_color(parse_color(hl)); p.anti_alias = true; a.fill_path(&path, &p, FillRule::Winding, Transform::identity(), None); }
        if let Some(path) = rrect_path(0.0, 2.0, w, h, r) { let mut p = Paint::default(); p.set_color_rgba8(0, 0, 0, 255); p.blend_mode = BlendMode::DestinationOut; p.anti_alias = true; a.fill_path(&path, &p, FillRule::Winding, Transform::identity(), None); }
        shape.draw_pixmap(0, 0, a.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    }
    let sh = shadows(n, "sh");
    if sh.is_empty() { return Sprite { pm: shape, ox: 0.0, oy: 0.0, sc: 1.0, soft: false }; }
    let pad = sh.iter().map(|(dx, dy, b, _)| (b / 2.0 * 3.0 + dx.abs().max(dy.abs())).ceil() as u32).max().unwrap_or(0) + 2;
    let mut out = Pixmap::new(shape.width() + 2 * pad, shape.height() + 2 * pad).unwrap();
    for (dx, dy, b, c) in &sh {
        let mut s = shadow_of(&shape, pad, *dx, *dy, b / 2.0, parse_color(c));
        // el box-shadow exterior no se ve bajo la propia caja
        let mut cut = Paint::default(); cut.blend_mode = BlendMode::DestinationOut;
        s.draw_pixmap(pad as i32, pad as i32, shape.as_ref(), &PixmapPaint { blend_mode: BlendMode::DestinationOut, ..Default::default() }, Transform::identity(), None);
        out.draw_pixmap(0, 0, s.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    }
    out.draw_pixmap(pad as i32, pad as i32, shape.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    Sprite { pm: out, ox: -(pad as f32), oy: -(pad as f32), sc: 1.0, soft: false }
}

fn radial_sprite(n: &Node, w: f32, h: f32) -> Sprite {
    let sigma = n.f("blur", 0.0);
    let sc = if sigma > 6.0 { 0.5 } else { 1.0 };
    let pad = (sigma * 3.0 * sc).ceil();
    let (sw, sh) = (w * sc, h * sc);
    let mut out = pm(sw + 2.0 * pad, sh + 2.0 * pad);
    if let Some(fill) = n.v("fill")
        && let Some(shader) = fill_shader(fill, pad, pad, sw, sh) {
            let mut p = Paint::default(); p.shader = shader; p.anti_alias = true;
            if fill.get("rad").is_some() { out.fill_rect(Rect::from_xywh(pad, pad, sw, sh).unwrap(), &p, Transform::identity(), None); }
            else if let Some(path) = ellipse_path(pad, pad, sw, sh) { out.fill_path(&path, &p, FillRule::Winding, Transform::identity(), None); }
        }
    if sigma > 0.0 { blur(&mut out, sigma * sc); }
    if sc != 1.0 {
        // el desenfoque se calcula a media resolución (barato), pero se amplía UNA vez aquí: dibujarlo a media resolución reescalado en cada fotograma costaba ≈ 5 ms por mancha grande
        let (fw, fh) = ((out.width() as f32 / sc).round().max(1.0), (out.height() as f32 / sc).round().max(1.0));
        if let Some(mut full) = Pixmap::new(fw as u32, fh as u32) {
            full.draw_pixmap(0, 0, out.as_ref(), &PixmapPaint { quality: FilterQuality::Bilinear, blend_mode: BlendMode::Source, ..Default::default() }, Transform::from_scale(fw / out.width() as f32, fh / out.height() as f32), None);
            return Sprite { pm: full, ox: -pad / sc, oy: -pad / sc, sc: 1.0, soft: true };
        }
    }
    Sprite { pm: out, ox: -pad / sc, oy: -pad / sc, sc, soft: true }
}

/// Bloque de texto (varias líneas) en un único sprite.
fn text_sprite(f: &Fonts, n: &Node, text: &str, st: &TStyle) -> (Sprite, f32, f32) {
    let lay = f.layout(text, st);
    let lh = st.lh * st.fs;
    let pad = st.shadow.as_ref().map(|(dx, dy, b, _)| (b / 2.0 * 3.0 + dx.abs().max(dy.abs()) + 4.0).ceil()).unwrap_or(0.0);
    let (bw, bh) = (lay.w.max(1.0), lay.h.max(lh));
    let mut out = pm(bw + 2.0 * pad, bh + 2.0 * pad);
    let mut lines: Vec<(f32, Vec<&str>)> = vec![];
    for wb in &lay.words { while lines.len() <= wb.line { lines.push((wb.x, vec![])); } lines[wb.line].1.push(&wb.text); }
    for (i, (x0, ws)) in lines.iter().enumerate() {
        let (r, rx, ry) = f.render_run(&ws.join(" "), st, &st.color);
        out.draw_pixmap((pad + x0 + rx).round() as i32, (pad + i as f32 * lh + ry).round() as i32, r.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    }
    let _ = n;
    (Sprite { pm: out, ox: -pad, oy: -pad, sc: 1.0, soft: false }, bw, bh)
}

fn label_sprite(f: &Fonts, n: &Node) -> (Sprite, f32, f32) {
    let fs = n.f("fs", 32.0);
    let st = TStyle { fs, fw: n.f("fw", 700.0) as u32, ls: n.f("ls", 0.0), lh: 1.21, color: n.s("color").unwrap_or("#ffffff").to_string(), upper: n.b("upper"), mono: n.b("mono"),
        align: n.s("align").unwrap_or("left").to_string(), ..Default::default() };
    let (py, px, lead, gap) = (n.f("py", 0.0), n.f("px", 0.0), n.f("lead", 0.0), n.f("gap", 0.0));
    let icon = n.s("icon");
    let isz = n.f("iconSize", 24.0);
    let icon_w = if icon.is_some() { isz + gap } else { 0.0 };
    let mut text = if st.upper { n.s("text").unwrap_or("").to_uppercase() } else { n.s("text").unwrap_or("").to_string() };
    let fixed = n.f("fixedw", 0.0);
    let maxw = n.f("maxw", 0.0);
    let mut s2 = st.clone(); s2.upper = false;
    if fixed <= 0.0 && maxw > 0.0 {
        let avail = maxw - 2.0 * px - lead - icon_w;
        if f.text_w(&text, &s2) > avail {
            let mut chars: Vec<char> = text.chars().collect();
            while chars.len() > 1 && f.text_w(&format!("{}…", chars.iter().collect::<String>()), &s2) > avail { chars.pop(); }
            text = format!("{}…", chars.iter().collect::<String>());
        }
    }
    let lay = if fixed > 0.0 { let mut ls = s2.clone(); ls.width = fixed - 2.0 * px; f.layout(&text, &ls) } else { f.layout(&text, &s2) };
    let tw = lay.w;
    let w = if fixed > 0.0 { fixed } else { 2.0 * px + lead + icon_w + tw };
    let h = lay.h.max(fs * 1.21) + 2.0 * py;
    let mut base = rect_sprite(n, w, h);
    let (padx, pady) = (-base.ox, -base.oy);
    let lh = fs * 1.21;
    let mut lines: Vec<(f32, Vec<&str>)> = vec![];
    for wb in &lay.words { while lines.len() <= wb.line { lines.push((wb.x, vec![])); } lines[wb.line].1.push(&wb.text); }
    for (i, (x0, ws)) in lines.iter().enumerate() {
        let (r, rx, ry) = f.render_run(&ws.join(" "), &s2, &st.color);
        base.pm.draw_pixmap((padx + px + lead + icon_w + x0 + rx).round() as i32, (pady + py + i as f32 * lh + ry).round() as i32, r.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    }
    if let Some(svg) = icon {
        let col = n.s("iconColor").unwrap_or("#ffffff");
        if let Ok(tree) = usvg::Tree::from_str(&svg.replace("currentColor", col), &f.opt) {
            let s = tree.size(); let k = (isz / s.width()).min(isz / s.height());
            let mut ip = pm(isz, isz);
            resvg::render(&tree, Transform::from_scale(k, k), &mut ip.as_mut());
            base.pm.draw_pixmap((padx + px + lead).round() as i32, (pady + (h - isz) / 2.0).round() as i32, ip.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
        }
    }
    (base, w, h)
}

fn svg_sprite(f: &Fonts, n: &Node, w: f32, h: f32) -> Option<Sprite> {
    let src = n.s("svg")?;
    let color = n.s("color").unwrap_or("#ffffff");
    let src = src.replace("currentColor", color);
    let tree = usvg::Tree::from_str(&src, &f.opt).ok()?;
    let sh = shadows(n, "sh");
    let pad = sh.iter().map(|(dx, dy, b, _)| (b / 2.0 * 3.0 + dx.abs().max(dy.abs())).ceil() as u32).max().unwrap_or(0) + 1;
    let mut shape = pm(w, h);
    let s = tree.size();
    let sc = (w / s.width()).min(h / s.height());
    let mut tf = if n.b("stretch") { Transform::from_scale(w / s.width(), h / s.height()) } else { Transform::from_translate((w - s.width() * sc) / 2.0, (h - s.height() * sc) / 2.0).pre_scale(sc, sc) };
    if n.b("flipx") { tf = Transform::from_translate(w, 0.0).pre_scale(-1.0, 1.0).post_concat(Transform::identity()).pre_concat(tf); }
    resvg::render(&tree, tf, &mut shape.as_mut());
    let mut out = Pixmap::new(shape.width() + 2 * pad, shape.height() + 2 * pad).unwrap();
    for (dx, dy, b, c) in &sh {
        let s = shadow_of(&shape, pad, *dx, *dy, b / 2.0, parse_color(c));
        out.draw_pixmap(0, 0, s.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    }
    out.draw_pixmap(pad as i32, pad as i32, shape.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    Some(Sprite { pm: out, ox: -(pad as f32), oy: -(pad as f32), sc: 1.0, soft: false })
}

/// Límites contra imágenes hostiles (bombas de descompresión): lado máximo 8192 px y 256 MiB de memoria de decodificación.
fn open_limited(path: &str) -> Option<image::RgbaImage> {
    let mut r = image::ImageReader::open(path).ok()?.with_guessed_format().ok()?;
    let mut lim = image::Limits::default();
    lim.max_image_width = Some(8192); lim.max_image_height = Some(8192); lim.max_alloc = Some(256 * 1024 * 1024);
    r.limits(lim);
    Some(r.decode().ok()?.to_rgba8())
}

fn img_sprite(n: &Node, w: f32, h: f32) -> Option<Sprite> {
    let path = n.s("path")?;
    let im = open_limited(path)?;
    let (iw, ih) = (im.width() as f32, im.height() as f32);
    let sc = (w / iw).max(h / ih);
    let mut src = Pixmap::new(im.width(), im.height())?;
    for (s, d) in im.pixels().zip(src.data_mut().chunks_exact_mut(4)) { let a = s.0[3] as u32; d[0] = (s.0[0] as u32 * a / 255) as u8; d[1] = (s.0[1] as u32 * a / 255) as u8; d[2] = (s.0[2] as u32 * a / 255) as u8; d[3] = s.0[3]; }
    let mut out = pm(w, h);
    out.draw_pixmap(0, 0, src.as_ref(), &PixmapPaint { quality: FilterQuality::Bilinear, ..Default::default() }, Transform::from_translate((w - iw * sc) / 2.0, (h - ih * sc) / 2.0).pre_scale(sc, sc), None);
    // velo de cristal esmerilado a pantalla completa: la foto se desenfoca UNA vez al cargar (coste cero por fotograma)
    let sigma = n.f("blur", 0.0);
    if sigma > 0.0 { blur(&mut out, sigma); }
    Some(Sprite { pm: out, ox: 0.0, oy: 0.0, sc: 1.0, soft: false })
}

/// Máscara radial CSS: alfa = 1 - d/stop, con d la distancia normalizada a la elipse (cx, cy, rx, ry en píxeles).
fn radial_mask(w: u32, h: u32, m: &serde_json::Value) -> Option<Mask> {
    let g = |k: &str| m.get(k).and_then(|v| v.as_f64()).map(|v| v as f32);
    let (cx, cy, rx, ry, stop) = (g("cx")?, g("cy")?, g("rx")?, g("ry")?, g("stop").unwrap_or(1.0));
    let mut mask = Mask::new(w, h)?;
    let data = mask.data_mut();
    for y in 0..h as usize {
        let dy = (y as f32 - cy) / ry;
        for x in 0..w as usize {
            let dx = (x as f32 - cx) / rx;
            let d = (dx * dx + dy * dy).sqrt() / stop;
            data[y * w as usize + x] = ((1.0 - d).clamp(0.0, 1.0) * 255.0) as u8;
        }
    }
    Some(mask)
}

pub fn prepare(n: &Node, f: &Fonts, fps: u32, dur: f32, w: u32, h: u32) -> Prep {
    let (mut bx, mut by, mut bw, mut bh) = (n.x, n.y, n.w, n.h);
    let mut sprite = None;
    let mut extra = Extra::None;
    let mut base_off = 0.0f32;
    let mut flow_kids: Option<Vec<Prep>> = None;
    match n.k.as_str() {
        "rect" => sprite = Some(rect_sprite(n, n.w, n.h)),
        "radial" => sprite = Some(radial_sprite(n, n.w, n.h)),
        "svg" => sprite = svg_sprite(f, n, n.w, n.h),
        "img" => sprite = img_sprite(n, n.w, n.h),
        "text" => {
            let st = tstyle(n);
            let (sp, tw, th) = text_sprite(f, n, n.s("text").unwrap_or(""), &st);
            bw = tw; bh = th; base_off = f.baseline(&st);
            bx = match n.s("ha") { Some("center") => n.x - bw / 2.0, Some("right") => n.x - bw, _ => n.x };
            by = match n.s("va") { Some("bottom") => n.y - bh, Some("middle") => n.y - bh / 2.0, _ => n.y };
            sprite = Some(sp);
        }
        "label" => {
            let (sp, lw, lh) = label_sprite(f, n);
            bw = lw; bh = lh;
            // línea base del texto dentro de la etiqueta: así una «hrow» la alinea con las palabras de al lado
            base_off = n.f("py", 0.0) + f.baseline(&TStyle { fs: n.f("fs", 32.0), lh: 1.21, ..Default::default() });
            bx = match n.s("ha") { Some("center") => n.x - bw / 2.0, Some("right") => n.x - bw, _ => n.x };
            by = match n.s("va") { Some("bottom") => n.y - bh, Some("middle") => n.y - bh / 2.0, _ => n.y };
            sprite = Some(sp);
        }
        "flow" => {
            // texto revelado palabra a palabra: cada palabra vive dentro de una máscara (overflow: hidden) y sube desde abajo
            let st = tstyle(n);
            let words: Vec<String> = n.v("words").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
            let lay = f.layout(&words.join(" "), &st);
            let lh = st.lh * st.fs;
            let acc_i = n.f("accentIdx", -1.0) as i32;
            // rango de palabras resaltadas [accentIdx, accentTo] (p. ej. «CHANGE DETECTION»); sin accentTo, solo una
            let acc_to = n.f("accentTo", acc_i as f32) as i32;
            let mut ks = vec![];
            for (i, wb) in lay.words.iter().enumerate() {
                let color = if i as i32 >= acc_i && i as i32 <= acc_to && acc_i >= 0 { n.s("accent").unwrap_or(&st.color).to_string() } else { st.color.clone() };
                let mut tn = Node { k: "text".into(), ..Default::default() };
                tn.x = 8.0;
                tn.st = serde_json::json!({ "text": wb.text, "fs": st.fs, "fw": st.fw, "lh": st.lh, "ls": st.ls, "color": color, "tsh": n.st.get("tsh").cloned().unwrap_or(serde_json::Value::Null) });
                tn.tw = n.kids.get(i).map(|k| k.tw.clone()).unwrap_or_default();
                let wn = Node { k: "group".into(), x: wb.x - 8.0, y: wb.line as f32 * lh, w: wb.w + 16.0, h: lh + 0.08 * st.fs, st: serde_json::json!({ "clip": true }), kids: vec![tn], ..Default::default() };
                ks.push(prepare(&wn, f, fps, dur, w, h));
            }
            flow_kids = Some(ks);
            bw = n.w; bh = lay.h;
            by = match n.s("va") { Some("bottom") => n.y - bh, Some("middle") => n.y - bh / 2.0, _ => n.y };
        }
        "hrow" => {
            // fila horizontal alineada por la línea base y centrada en x (o anclada a la izquierda con `left`)
            let mut ks: Vec<Prep> = n.kids.iter().map(|k| prepare(k, f, fps, dur, w, h)).collect();
            let gap = n.f("gap", 0.0);
            let total: f32 = ks.iter().map(|k| k.bw).sum::<f32>() + gap * (ks.len().saturating_sub(1)) as f32;
            let maxb = ks.iter().map(|k| k.base).fold(0.0, f32::max);
            let mut cx = if n.b("left") { n.x } else { n.x - total / 2.0 };
            for k in ks.iter_mut() { k.bx = cx; k.by = n.y + (maxb - k.base); cx += k.bw + gap; }
            bx = 0.0; by = 0.0; bw = total; bh = n.h;
            flow_kids = Some(ks);
        }
        "words" => {
            // línea de subtítulos con palabra activa resaltada: cada palabra tiene su sprite blanco (con sombra) y su sprite de acento
            let st = tstyle(n);
            let words: Vec<(String, f32, f32)> = n.v("words").and_then(|v| v.as_array()).map(|a| a.iter().map(|e| (
                e.get("t").and_then(|x| x.as_str()).unwrap_or("").to_string(), e.get("s").and_then(|x| x.as_f64()).unwrap_or(0.0) as f32, e.get("e").and_then(|x| x.as_f64()).unwrap_or(0.0) as f32)).collect()).unwrap_or_default();
            let text = words.iter().map(|w| w.0.as_str()).collect::<Vec<_>>().join(" ");
            let lay = f.layout(&text, &st);
            let lh = st.lh * st.fs;
            bw = n.w; bh = lay.h;
            bx = n.x; by = match n.s("va") { Some("bottom") => n.y - bh, _ => n.y };
            let accent = n.s("accent").unwrap_or("#ffffff").to_string();
            let mut acc_st = st.clone(); acc_st.shadow = None;
            let mut out = vec![];
            for (i, wb) in lay.words.iter().enumerate() {
                let (wp, wx, wy) = f.render_run(&wb.text, &st, "#ffffff");
                let (ap, ax, ay) = f.render_run(&wb.text, &acc_st, &accent);
                let (s, e) = words.get(i).map(|w| (w.1, w.2)).unwrap_or((0.0, 0.0));
                out.push(WordPrep { white: Sprite { pm: wp, ox: wx, oy: wy, sc: 1.0, soft: false }, acc: Sprite { pm: ap, ox: ax, oy: ay, sc: 1.0, soft: false }, x: wb.x, y: wb.line as f32 * lh, s, e });
            }
            extra = Extra::Words(out);
        }
        "pattern" => {
            let tile = n.f("tile", 64.0);
            let stripe_v = n.s("kind") == Some("stripe") && n.s("dir") == Some("v");
            let (pw, ph) = if n.s("kind") == Some("stripe") { if stripe_v { (n.w, n.h + tile) } else { (n.w + tile, n.h) } } else { (n.w + tile, n.h + tile) };
            let mut p = pm(pw, ph);
            let color = parse_color(n.s("color").unwrap_or("#ffffff"));
            let mut paint = Paint::default(); paint.set_color(color); paint.anti_alias = true;
            if n.s("kind") == Some("stripe") {
                let on = n.f("on", tile / 2.0);
                if n.s("dir") == Some("v") { let mut y = 0.0; while y < ph { p.fill_rect(Rect::from_xywh(0.0, y, pw, on).unwrap(), &paint, Transform::identity(), None); y += tile; } }
                else { let mut x = 0.0; while x < pw { p.fill_rect(Rect::from_xywh(x, 0.0, on, ph).unwrap(), &paint, Transform::identity(), None); x += tile; } }
            } else if n.s("kind") == Some("dots") {
                let r = n.f("r", 3.0);
                let mut y = 0.0;
                while y < ph { let mut x = 0.0; while x < pw { if let Some(path) = ellipse_path(x + tile / 2.0 - r, y + tile / 2.0 - r, 2.0 * r, 2.0 * r) { p.fill_path(&path, &paint, FillRule::Winding, Transform::identity(), None); } x += tile; } y += tile; }
            } else {
                let lw = n.f("lw", 2.0);
                let mut y = 0.0; while y < ph { p.fill_rect(Rect::from_xywh(0.0, y, pw, lw).unwrap(), &paint, Transform::identity(), None); y += tile; }
                let mut x = 0.0; while x < pw { p.fill_rect(Rect::from_xywh(x, 0.0, lw, ph).unwrap(), &paint, Transform::identity(), None); x += tile; }
            }
            let mut mask = None;
            if n.b("bake") {
                if let Some(m) = n.v("mask").and_then(|m| radial_mask(p.width(), p.height(), m)) {
                    for (px, a) in p.data_mut().chunks_exact_mut(4).zip(m.data().iter()) { for c in px.iter_mut() { *c = (*c as u32 * *a as u32 / 255) as u8; } }
                }
            } else { mask = n.v("mask").and_then(|m| radial_mask(w, h, m)); }
            extra = Extra::Pattern { pm: p, tile, mask };
        }
        "gif" => {
            // GIF animado: se decodifican todos los fotogramas (con sus retardos) y se reproducen en bucle desde el inicio de la ventana de visibilidad
            use image::AnimationDecoder;
            let mut frames = vec![]; let mut total = 0.0f32;
            let is_video = n.s("path").map(|p| { let l = p.to_ascii_lowercase(); l.ends_with(".mp4") || l.ends_with(".webm") || l.ends_with(".mov") }).unwrap_or(false);
            if is_video {
                // clip de vídeo: ffmpeg lo decodifica a RGBA crudo (≤ 8 s, 15 fps, lado ≤ 720 px, sin audio) y se reproduce en bucle como un GIF
                if let Some(path) = n.s("path") {
                    let side = (n.w.max(n.h).round() as u32).clamp(64, 720) & !1;
                    let (w, h) = ((n.w / n.w.max(n.h).max(1.0) * side as f32).round().max(2.0) as u32 & !1, (n.h / n.w.max(n.h).max(1.0) * side as f32).round().max(2.0) as u32 & !1);
                    let ff = std::env::var("CMS_FFMPEG").unwrap_or_else(|_| "ffmpeg".into());
                    let vf = format!("fps=15,scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}");
                    if let Ok(o) = Command::new(ff).args(["-v", "error", "-t", "8", "-i", path, "-an", "-vf", &vf, "-f", "rawvideo", "-pix_fmt", "rgba", "-"]).stdin(Stdio::null()).stderr(Stdio::null()).output() {
                        let fsz = (w * h * 4) as usize;
                        if o.status.success() && fsz > 0 {
                            for ch in o.stdout.chunks_exact(fsz).take((192usize * 1024 * 1024 / fsz).min(120)) {
                                if let Some(mut pmx) = Pixmap::new(w, h) {
                                    for (s, d) in ch.chunks_exact(4).zip(pmx.data_mut().chunks_exact_mut(4)) { let a = s[3] as u32; d[0] = (s[0] as u32 * a / 255) as u8; d[1] = (s[1] as u32 * a / 255) as u8; d[2] = (s[2] as u32 * a / 255) as u8; d[3] = s[3]; }
                                    total += 1.0 / 15.0; frames.push((pmx, 1.0 / 15.0));
                                }
                            }
                        }
                    }
                }
            } else if let Some(path) = n.s("path")
                && let Ok(file) = std::fs::File::open(path)
                    && let Ok(dec) = image::codecs::gif::GifDecoder::new(std::io::BufReader::new(file)) {
                        // GIF: lado ≤ 2048 px y ≤ 192 MiB de fotogramas decodificados en total
                        let (gw, gh) = image::ImageDecoder::dimensions(&dec);
                        let max_frames = if gw == 0 || gh == 0 || gw > 2048 || gh > 2048 { 0 } else { (192usize * 1024 * 1024 / (gw as usize * gh as usize * 4)).min(200) };
                        for fr in dec.into_frames().flatten().take(max_frames) {
                            let (num, den) = fr.delay().numer_denom_ms();
                            let delay = ((num as f32 / den.max(1) as f32) / 1000.0).max(0.02);
                            let im = fr.into_buffer();
                            if let Some(mut pmx) = Pixmap::new(im.width(), im.height()) {
                                for (s, d) in im.pixels().zip(pmx.data_mut().chunks_exact_mut(4)) { let a = s.0[3] as u32; d[0] = (s.0[0] as u32 * a / 255) as u8; d[1] = (s.0[1] as u32 * a / 255) as u8; d[2] = (s.0[2] as u32 * a / 255) as u8; d[3] = s.0[3]; }
                                total += delay; frames.push((pmx, delay));
                            }
                        }
                    }
            extra = Extra::Gif { frames, total };
        }
        "par" => {
            // foto con parallax: `path` (foto) y `depth` (mapa de profundidad, gris: blanco = cerca) se alinean al tamaño del nodo (cubrir)
            let photo = n.s("path").and_then(|_| img_sprite(n, n.w, n.h));
            let depth_im = n.s("depth").and_then(open_limited);
            extra = Extra::Parallax(match (photo, depth_im) {
                (Some(ph), Some(dm)) => {
                    let (pw, ph_) = (ph.pm.width() as usize, ph.pm.height() as usize);
                    let mut dp = Pixmap::new(pw as u32, ph_ as u32).unwrap();
                    let mut src = Pixmap::new(dm.width(), dm.height()).unwrap();
                    for (s, d) in dm.pixels().zip(src.data_mut().chunks_exact_mut(4)) { d.copy_from_slice(&[s.0[0], s.0[0], s.0[0], 255]); }
                    let (iw, ih) = (dm.width() as f32, dm.height() as f32);
                    // la foto original se «cubre» al nodo con la misma regla que img_sprite: el mapa (que cubre TODA la foto) usa la misma transformación
                    let (nw, nh) = (n.w, n.h);
                    let sc = (nw / iw).max(nh / ih);
                    dp.draw_pixmap(0, 0, src.as_ref(), &PixmapPaint { quality: FilterQuality::Bilinear, ..Default::default() }, Transform::from_translate((nw - iw * sc) / 2.0, (nh - ih * sc) / 2.0).pre_scale(sc, sc), None);
                    let mut depth: Vec<f32> = dp.data().chunks_exact(4).map(|p| p[0] as f32 / 255.0).collect();
                    // un suavizado leve del mapa evita bordes dentados al desplazar
                    let mut g = Pixmap::new(pw as u32, ph_ as u32).unwrap();
                    for (v, d) in depth.iter().zip(g.data_mut().chunks_exact_mut(4)) { let b = (v * 255.0) as u8; d.copy_from_slice(&[b, b, b, 255]); }
                    blur(&mut g, n.f("dblur", 3.5));
                    for (v, p) in depth.iter_mut().zip(g.data().chunks_exact(4)) { *v = p[0] as f32 / 255.0; }
                    let nrm = crate::parallax::normals(&depth, pw, ph_, n.f("relief", 60.0));
                    let rgb = ph.pm.data().to_vec();
                    {
                        let mut pdata = crate::parallax::ParData { w: pw, h: ph_, rgb, depth, nrm, gpu: None };
                        if let Some(g) = crate::gpu::current() { pdata.gpu = crate::gpu::GpuPar::new(g, &pdata); }
                        Some(pdata)
                    }
                }
                _ => None,
            });
            // sin profundidad (fichero ausente o ilegible) la foto se dibuja plana, como una imagen normal
            if matches!(extra, Extra::Parallax(None)) { sprite = img_sprite(n, n.w, n.h); }
        }
        "fx" => { extra = Extra::Fx(n.s("kind").unwrap_or("mosaic").to_string()); }
        "grain" => {
            extra = Extra::Grain(n.s("path").and_then(|p| crate::grain::Grain::new(p, n.f("amount", 0.5), w as usize)));
        }
        "darken" => {
            // alfa por fila a partir de paradas [[pos, alfa]] (negro); h = alto del lienzo
            let stops: Vec<(f32, f32)> = n.v("stops").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|e| Some((e.get(0)?.as_f64()? as f32, e.get(1)?.as_f64()? as f32))).collect()).unwrap_or_default();
            let rows = (0..h).map(|y| {
                let p = y as f32 / (h as f32 - 1.0);
                let mut al = stops.first().map(|s| s.1).unwrap_or(0.0);
                for win in stops.windows(2) { if p >= win[0].0 && p <= win[1].0 { let k = (p - win[0].0) / (win[1].0 - win[0].0).max(1e-6); al = win[0].1 + (win[1].1 - win[0].1) * k; } }
                al
            }).collect();
            extra = Extra::Darken(rows);
        }
        "wedges" => {
            extra = Extra::Wedges;
        }
        "counter" => {
            let st = tstyle(n);
            let dec = n.f("dec", 0.0) as usize;
            let (dsep, gsep) = (n.s("dsep").unwrap_or(".").to_string(), n.s("gsep").unwrap_or("").to_string());
            let mut cache = HashMap::new();
            let frames = (dur * fps as f32).ceil() as u32 + 1;
            // prefijo/sufijo fijos («×136», «+51 %»): van dentro del contador para que todo el valor se centre junto
            let (pre, suf) = (n.s("pre").unwrap_or("").to_string(), n.s("suf").unwrap_or("").to_string());
            for fr in 0..frames {
                let pr = eval(&n.tw, fr as f32 / fps as f32);
                let s = format!("{}{}{}", pre, fmt_number(pr.val, dec, &dsep, &gsep), suf);
                cache.entry(s.clone()).or_insert_with(|| {
                    // cifras tabulares: cada dígito ocupa el ancho del «0»
                    let cell = f.advance('0', &st);
                    let mut xs = vec![]; let mut cx = 0.0;
                    for ch in s.chars() { let a = if ch.is_ascii_digit() { cell } else { f.advance(ch, &st) }; xs.push((ch, cx, a)); cx += a; }
                    let pad = st.shadow.as_ref().map(|(dx, dy, b, _)| (b / 2.0 * 3.0 + dx.abs().max(dy.abs()) + 4.0).ceil()).unwrap_or(0.0);
                    let mut out = pm(cx + 2.0 * pad, st.lh * st.fs + 2.0 * pad);
                    for (ch, x, a) in xs {
                        let (r, rx, ry) = f.render_run(&ch.to_string(), &st, &st.color);
                        let ox = if ch.is_ascii_digit() { (a - f.text_w(&ch.to_string(), &st)) / 2.0 } else { 0.0 };
                        out.draw_pixmap((pad + x + ox + rx).round() as i32, (pad + ry).round() as i32, r.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
                    }
                    Sprite { pm: out, ox: -pad, oy: -pad, sc: 1.0, soft: false }
                });
            }
            // la caja se ajusta al valor final (centrado por el emisor mediante ha/x)
            let last = format!("{}{}{}", pre, fmt_number(eval(&n.tw, dur).val, dec, &dsep, &gsep), suf);
            let sp = cache.get(&last);
            let (cw, ch) = sp.map(|s| (s.pm.width() as f32 + 2.0 * s.ox, s.pm.height() as f32 + 2.0 * s.oy)).unwrap_or((n.w, n.h));
            bw = cw; bh = ch; base_off = f.baseline(&st);
            bx = match n.s("ha") { Some("center") => n.x - bw / 2.0, Some("right") => n.x - bw, _ => n.x };
            by = match n.s("va") { Some("bottom") => n.y - bh, Some("middle") => n.y - bh / 2.0, _ => n.y };
            extra = Extra::Counter(cache);
        }
        _ => {}
    }
    let kids = match flow_kids { Some(k) => k, None => n.kids.iter().map(|k| prepare(k, f, fps, dur, w, h)).collect() };
    Prep { n: n.clone(), bx, by, bw, bh, base: base_off, sprite, extra, kids }
}

pub fn fmt_number(v: f32, dec: usize, dsep: &str, gsep: &str) -> String {
    let s = format!("{:.*}", dec, v);
    let (int, frac) = s.split_once('.').map(|(a, b)| (a.to_string(), Some(b.to_string()))).unwrap_or((s.clone(), None));
    let mut grouped = String::new();
    for (i, c) in int.chars().enumerate() { if i > 0 && (int.len() - i) % 3 == 0 && !gsep.is_empty() && int.len() > 4 { grouped.push_str(gsep); } grouped.push(c); }
    match frac { Some(f) => format!("{grouped}{dsep}{f}"), None => grouped }
}

/// Cristal esmerilado: desenfoca lo que hay DETRÁS de la caja (lienzo ya dibujado) y le añade un velo oscuro suave, recortado a un rectángulo redondeado.
/// Mejora la legibilidad de subtítulos, títulos e iconos sobre fondos claros o con movimiento.
#[allow(clippy::too_many_arguments)]
fn glass(cv: &mut Pixmap, tf: Transform, x: f32, y: f32, w: f32, h: f32, rad: f32, sigma: f32, tint: Color, alpha: f32, mask: Option<&Mask>) {
    let mut pts = [Point::from_xy(x, y), Point::from_xy(x + w, y), Point::from_xy(x, y + h), Point::from_xy(x + w, y + h)];
    tf.map_points(&mut pts);
    let (cw, ch) = (cv.width() as i32, cv.height() as i32);
    let fx = |f: fn(f32, f32) -> f32, init: f32, g: fn(&Point) -> f32| pts.iter().map(g).fold(init, f);
    let (x0, y0) = (fx(f32::min, f32::MAX, |p| p.x).floor().max(0.0) as i32, fx(f32::min, f32::MAX, |p| p.y).floor().max(0.0) as i32);
    let (x1, y1) = (fx(f32::max, f32::MIN, |p| p.x).ceil().min(cw as f32) as i32, fx(f32::max, f32::MIN, |p| p.y).ceil().min(ch as f32) as i32);
    if x1 <= x0 || y1 <= y0 || alpha <= 0.01 { return; }
    // se desenfoca una región ampliada (el borde del desenfoque no debe oscurecerse) y luego se recorta
    let m = (sigma * 3.0).ceil() as i32;
    let (rx0, ry0, rx1, ry1) = ((x0 - m).max(0), (y0 - m).max(0), (x1 + m).min(cw), (y1 + m).min(ch));
    let (rw, rh) = ((rx1 - rx0) as u32, (ry1 - ry0) as u32);
    let mut reg = match Pixmap::new(rw, rh) { Some(p) => p, None => return };
    reg.draw_pixmap(-rx0, -ry0, cv.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
    let f = if sigma >= 8.0 { 4u32 } else { 2 };
    let (sw, sh) = ((rw / f).max(1), (rh / f).max(1));
    let mut small = Pixmap::new(sw, sh).unwrap();
    small.draw_pixmap(0, 0, reg.as_ref(), &PixmapPaint { quality: FilterQuality::Bilinear, ..Default::default() }, Transform::from_scale(sw as f32 / rw as f32, sh as f32 / rh as f32), None);
    blur(&mut small, sigma / f as f32);
    let mut up = Pixmap::new(rw, rh).unwrap();
    up.draw_pixmap(0, 0, small.as_ref(), &PixmapPaint { quality: FilterQuality::Bilinear, ..Default::default() }, Transform::from_scale(rw as f32 / sw as f32, rh as f32 / sh as f32), None);
    let mut p = Paint::default(); p.set_color(tint);
    up.fill_rect(Rect::from_xywh(0.0, 0.0, rw as f32, rh as f32).unwrap(), &p, Transform::identity(), None);
    if let (Some(path), Some(mut mk)) = (rrect_path(x, y, w, h, rad), Mask::new(rw, rh)) {
        mk.fill_path(&path, FillRule::Winding, true, tf.post_translate(-(rx0 as f32), -(ry0 as f32)));
        up.apply_mask(&mk);
        cv.draw_pixmap(rx0, ry0, up.as_ref(), &PixmapPaint { opacity: alpha.clamp(0.0, 1.0), ..Default::default() }, Transform::identity(), mask);
    }
}

fn draw_sprite_blend(cv: &mut Pixmap, sp: &Sprite, tf: Transform, x: f32, y: f32, alpha: f32, mask: Option<&Mask>, blend: BlendMode) {
    if alpha <= 0.002 { return; }
    let t = tf.pre_translate(x + sp.ox, y + sp.oy).pre_scale(1.0 / sp.sc, 1.0 / sp.sc);
    // camino rápido: source-over sin escala ni giro (solo traslación) → bucle de enteros en vez del recorrido general de tiny-skia
    if blend == BlendMode::SourceOver && sp.sc == 1.0 && t.sx == 1.0 && t.sy == 1.0 && t.kx == 0.0 && t.ky == 0.0
        && crate::blit::over(cv, &sp.pm, t.tx.round() as i32, t.ty.round() as i32, alpha, mask) { return; }
    let q = if sp.soft || ((t.is_identity() || t.is_translate()) && sp.sc == 1.0) { FilterQuality::Nearest } else { FilterQuality::Bilinear };
    cv.draw_pixmap(0, 0, sp.pm.as_ref(), &PixmapPaint { opacity: alpha.clamp(0.0, 1.0), quality: q, blend_mode: blend, ..Default::default() }, t, mask);
}

fn draw_sprite(cv: &mut Pixmap, sp: &Sprite, tf: Transform, x: f32, y: f32, alpha: f32, mask: Option<&Mask>) {
    draw_sprite_blend(cv, sp, tf, x, y, alpha, mask, BlendMode::SourceOver);
}

/// Modo de mezcla del estilo `blend` de un nodo (como `mix-blend-mode` de CSS): permite superponer texturas, como el grano, sin tapar lo de debajo.
fn blend_of(name: Option<&str>) -> BlendMode {
    match name {
        Some("soft-light") => BlendMode::SoftLight,
        Some("overlay") => BlendMode::Overlay,
        Some("multiply") => BlendMode::Multiply,
        Some("screen") => BlendMode::Screen,
        Some("hard-light") => BlendMode::HardLight,
        Some("lighten") => BlendMode::Lighten,
        _ => BlendMode::SourceOver,
    }
}


pub fn draw(p: &Prep, cv: &mut Pixmap, parent: Transform, alpha: f32, mask: Option<&Mask>, t: f32, _w: u32, _h: u32) {
    let n = &p.n;
    if let Some([a, b]) = n.vis && (t < a || t > b) { return; }
    let (cw, ch) = (cv.width(), cv.height());
    let pr = eval(&n.tw, t);
    let op = n.f("op", 1.0) * pr.op;
    let a = alpha * op;
    if a <= 0.002 { return; }
    let (ox, oy) = (p.bx + p.bw * n.ox.unwrap_or(0.5), p.by + p.bh * n.oy.unwrap_or(0.5));
    let tf = parent.pre_translate(pr.x + pr.xp * p.bw / 100.0, pr.y + pr.yp * p.bh / 100.0).pre_translate(ox, oy).pre_rotate(pr.rot).pre_scale(pr.sx, pr.sy)
        .pre_concat(Transform::from_skew(n.f("skx", 0.0).to_radians().tan(), 0.0)).pre_translate(-ox, -oy);
    let layer = n.b("layer") && a < 0.999;
    // grupo de CÁMARA con zoom/giro: sus hijos se dibujan a escala 1 en una capa (con los caminos rápidos de traslación) y la capa se transforma UNA vez;
    // si no, cada sprite del grupo (tarjetas, SVG de gráficos, fondos) se reescalaría por separado en cada fotograma
    if n.b("cam") && !layer && !(tf.sx == 1.0 && tf.sy == 1.0 && tf.kx == 0.0 && tf.ky == 0.0) {
        let (lw, lh) = (p.bw.ceil().max(1.0) as u32, p.bh.ceil().max(1.0) as u32);
        if let Some(mut l) = Pixmap::new(lw, lh) {
            for k in &p.kids { draw(k, &mut l, Transform::identity(), 1.0, None, t, lw, lh); }
            cv.draw_pixmap(0, 0, l.as_ref(), &PixmapPaint { opacity: a.clamp(0.0, 1.0), quality: FilterQuality::Bilinear, ..Default::default() }, tf.pre_translate(p.bx, p.by), mask);
            return;
        }
    }
    // un recorte rectangular que ya cubre el lienzo entero (p. ej. el grupo de una foto a pantalla completa) no recorta nada: se evita crear y aplicar la máscara en cada fotograma
    let covers_canvas = pr.clip_r <= 0.01 && n.f("rad", 0.0) <= 0.0 && n.f("radp", 0.0) <= 0.0 && tf.is_identity()
        && p.bx <= 0.0 && p.by <= 0.0 && p.bx + p.bw >= cw as f32 && p.by + p.bh >= ch as f32;
    let want_clip = (n.b("clip") || pr.clip_r > 0.01) && !covers_canvas;
    let clip_path = if want_clip {
        let r = n.f("rad", 0.0).max(n.f("radp", 0.0) / 100.0 * p.bw.min(p.bh));
        rrect_path(p.bx, p.by, (p.bw * (1.0 - pr.clip_r / 100.0)).max(0.1), p.bh, if n.b("clip") { r } else { 0.0 })
    } else { None };
    // los hijos usan coordenadas relativas a la esquina superior izquierda del padre (como en CSS)
    if layer {
        // capa del tamaño de la caja transformada (no del lienzo entero)
        let mut pts = [Point::from_xy(p.bx, p.by), Point::from_xy(p.bx + p.bw, p.by), Point::from_xy(p.bx, p.by + p.bh), Point::from_xy(p.bx + p.bw, p.by + p.bh)];
        tf.map_points(&mut pts);
        let (x0, y0) = (pts.iter().map(|q| q.x).fold(f32::MAX, f32::min).floor().max(0.0) as i32, pts.iter().map(|q| q.y).fold(f32::MAX, f32::min).floor().max(0.0) as i32);
        let (x1, y1) = (pts.iter().map(|q| q.x).fold(f32::MIN, f32::max).ceil().min(cw as f32) as i32, pts.iter().map(|q| q.y).fold(f32::MIN, f32::max).ceil().min(ch as f32) as i32);
        if x1 <= x0 || y1 <= y0 { return; }
        let (lw, lh) = ((x1 - x0) as u32, (y1 - y0) as u32);
        let ltf = tf.post_translate(-(x0 as f32), -(y0 as f32));
        let lmask = clip_path.as_ref().and_then(|path| { let mut m = Mask::new(lw, lh)?; m.fill_path(path, FillRule::Winding, true, ltf); Some(m) });
        let mut l = Pixmap::new(lw, lh).unwrap();
        draw_self(p, &mut l, ltf, 1.0, None, &pr, t);
        let ktf = ltf.pre_translate(p.bx, p.by);
        for k in &p.kids { draw(k, &mut l, ktf, 1.0, lmask.as_ref(), t, lw, lh); }
        if !crate::blit::over(cv, &l, x0, y0, a, mask) { cv.draw_pixmap(x0, y0, l.as_ref(), &PixmapPaint { opacity: a.clamp(0.0, 1.0), ..Default::default() }, Transform::identity(), mask); }
        return;
    }
    let own_mask: Option<Mask> = clip_path.as_ref().and_then(|path| match mask {
        Some(m) => { let mut m = m.clone(); m.intersect_path(path, FillRule::Winding, true, tf); Some(m) }
        None => { let mut m = Mask::new(cw, ch)?; m.fill_path(path, FillRule::Winding, true, tf); Some(m) }
    });
    let eff_mask: Option<&Mask> = own_mask.as_ref().or(mask);
    let ktf = tf.pre_translate(p.bx, p.by);
    draw_self(p, cv, tf, a, mask, &pr, t);
    for k in &p.kids { draw(k, cv, ktf, a, eff_mask, t, cw, ch); }
}

#[allow(clippy::too_many_arguments)]
fn draw_self(p: &Prep, cv: &mut Pixmap, tf: Transform, a: f32, mask: Option<&Mask>, pr: &Props, t: f32) {
    let (w, h) = (cv.width(), cv.height());
    let n = &p.n;
    if let Some(g) = n.v("glass") {
        let gf = |k: &str, d: f32| g.get(k).and_then(|v| v.as_f64()).map(|v| v as f32).unwrap_or(d);
        let pad = gf("pad", 0.0);
        let rad = g.get("rad").and_then(|v| v.as_f64()).map(|v| v as f32).unwrap_or_else(|| n.f("rad", 0.0).max(n.f("radp", 0.0) / 100.0 * p.bw.min(p.bh)));
        let tint = g.get("tint").and_then(|v| v.as_str()).map(parse_color).unwrap_or(Color::from_rgba8(0, 0, 0, 60));
        glass(cv, tf, p.bx - pad, p.by - pad, p.bw + 2.0 * pad, p.bh + 2.0 * pad, rad, gf("sigma", 12.0), tint, a, mask);
    }
    match &p.extra {
        Extra::Words(ws) => {
            for wd in ws {
                let (s, e) = (wd.s, wd.e.max(wd.s + 0.08));
                let (white_a, acc_a) = if t < s { (0.72, 0.0) } else if t < s + 0.07 { let k = (t - s) / 0.07; (0.72 + 0.28 * k, k) } else if t < e { (1.0, 1.0) } else if t < e + 0.2 { (1.0, 1.0 - (t - e) / 0.2) } else { (1.0, 0.0) };
                draw_sprite(cv, &wd.white, tf, p.bx + wd.x, p.by + wd.y, a * white_a, mask);
                if acc_a > 0.0 { draw_sprite(cv, &wd.acc, tf, p.bx + wd.x, p.by + wd.y, a * acc_a, mask); }
            }
            return;
        }
        Extra::Counter(map) => {
            let dec = n.f("dec", 0.0) as usize;
            let s = format!("{}{}{}", n.s("pre").unwrap_or(""), fmt_number(pr.val, dec, n.s("dsep").unwrap_or("."), n.s("gsep").unwrap_or("")), n.s("suf").unwrap_or(""));
            if let Some(sp) = map.get(&s) {
                // la caja mide el valor final; con grow=center/right los valores intermedios (más cortos) se centran o se alinean a la derecha
                let cw = sp.pm.width() as f32 + 2.0 * sp.ox;
                let off = match n.s("grow") { Some("center") => (p.bw - cw) / 2.0, Some("right") => p.bw - cw, _ => 0.0 };
                draw_sprite(cv, sp, tf, p.bx + off, p.by, a, mask);
            }
            return;
        }
        Extra::Pattern { pm, tile, mask: pmask } if pmask.is_some() && (n.s("kind") == Some("grid") || n.s("kind") == Some("dots")) && (tf.is_identity() || tf.is_translate()) && mask.is_none() => {
            // rejilla/puntos con máscara radial: se pintan solo los píxeles que cubre el patrón (≈ 1-4 % del lienzo)
            let _ = pm;
            let m = pmask.as_ref().unwrap();
            let col = parse_color(n.s("color").unwrap_or("#ffffff"));
            let (cr, cg, cb, ca) = (col.red(), col.green(), col.blue(), col.alpha() * a);
            let tile_i = tile.round().max(1.0) as i32;
            let (sx, sy) = (pr.scx.round() as i32 % tile_i, pr.scy.round() as i32 % tile_i);
            let (cw, ch) = (cv.width() as i32, cv.height() as i32);
            let md = m.data();
            let data = cv.data_mut();
            let mut put = |x: i32, y: i32, cov: f32| {
                if x < 0 || y < 0 || x >= cw || y >= ch { return; }
                let sa = ca * cov * (md[(y * cw + x) as usize] as f32 / 255.0);
                if sa <= 0.003 { return; }
                let i = ((y * cw + x) * 4) as usize;
                let inv = 1.0 - sa;
                data[i] = (cr * sa * 255.0 + data[i] as f32 * inv) as u8;
                data[i + 1] = (cg * sa * 255.0 + data[i + 1] as f32 * inv) as u8;
                data[i + 2] = (cb * sa * 255.0 + data[i + 2] as f32 * inv) as u8;
                data[i + 3] = (255.0 * sa + data[i + 3] as f32 * inv) as u8;
            };
            if n.s("kind") == Some("grid") {
                let lw = n.f("lw", 2.0) as i32;
                let ox = p.bx as i32; let oy = p.by as i32;
                let mut hrows = vec![false; ch as usize];
                for y in 0..ch { if (y - oy + sy).rem_euclid(tile_i) < lw { hrows[y as usize] = true; for x in 0..cw { put(x, y, 1.0); } } }
                for x in 0..cw { if (x - ox + sx).rem_euclid(tile_i) < lw { for y in 0..ch { if !hrows[y as usize] { put(x, y, 1.0); } } } }
            } else {
                let r = n.f("r", 3.0);
                let ri = r.ceil() as i32 + 1;
                let (ox, oy) = (p.bx as i32 - sx, p.by as i32 - sy);
                let mut cy = oy + tile_i / 2 - tile_i * 2;
                while cy < ch + tile_i { let mut cx = ox + tile_i / 2 - tile_i * 2; while cx < cw + tile_i {
                    for dy in -ri..=ri { for dx in -ri..=ri { let d = ((dx * dx + dy * dy) as f32).sqrt(); let cov = (r + 0.5 - d).clamp(0.0, 1.0); if cov > 0.0 { put(cx + dx, cy + dy, cov); } } }
                    cx += tile_i; } cy += tile_i; }
            }
            return;
        }
        Extra::Pattern { pm, tile, mask: pmask } => {
            let (sx, sy) = (pr.scx.rem_euclid(*tile), pr.scy.rem_euclid(*tile));
            let mut layer = Pixmap::new(w, h).unwrap();
            let tt = tf.pre_translate(p.bx - sx, p.by - sy);
            layer.draw_pixmap(0, 0, pm.as_ref(), &PixmapPaint::default(), tt, None);
            if let Some(m) = pmask { layer.apply_mask(m); }
            cv.draw_pixmap(0, 0, layer.as_ref(), &PixmapPaint { opacity: a.clamp(0.0, 1.0), ..Default::default() }, Transform::identity(), mask);
            return;
        }
        Extra::Wedges => {
            // cada rayo se rellena con un degradado radial (el desvanecido de la máscara): sin capas ni máscaras por píxel
            let color = parse_color(n.s("color").unwrap_or("#ffffff"));
            let (from, on, period, r) = (n.f("from", 0.0), n.f("on", 7.0), n.f("period", 22.0), n.f("r", 2000.0));
            let (cx, cy) = (p.bx + p.bw / 2.0, p.by + p.bh / 2.0);
            let fade = n.v("mask").and_then(|m| m.get("rx")).and_then(|v| v.as_f64()).unwrap_or(r as f64) as f32;
            let mut paint = Paint::default();
            paint.anti_alias = true;
            if let Some(sh) = RadialGradient::new(Point::from_xy(cx, cy), 0.0, Point::from_xy(cx, cy), fade,
                vec![GradientStop::new(0.0, with_alpha(color, a)), GradientStop::new(1.0, with_alpha(color, 0.0))], SpreadMode::Pad, Transform::identity()) { paint.shader = sh; } else { return; }
            let k = (360.0 / period).round() as i32;
            let mut pb = PathBuilder::new();
            for i in 0..k {
                let a0 = (from + i as f32 * period - 90.0).to_radians();
                pb.move_to(cx, cy);
                for s in 0..=3 { let a1 = a0 + on.to_radians() * s as f32 / 3.0; pb.line_to(cx + r * a1.cos(), cy + r * a1.sin()); }
                pb.close();
            }
            if let Some(path) = pb.finish() { cv.fill_path(&path, &paint, FillRule::Winding, tf, mask); }
            return;
        }
        Extra::Gif { frames, total } => {
            if frames.is_empty() || *total <= 0.0 { return; }
            let start = n.vis.map(|v| v[0]).unwrap_or(0.0);
            let mut local = (t - start).max(0.0) % *total;
            let mut idx = frames.len() - 1;
            for (i, (_, d)) in frames.iter().enumerate() { if local < *d { idx = i; break; } local -= d; }
            let (pmx, _) = &frames[idx];
            let (sx, sy) = (p.bw / pmx.width() as f32, p.bh / pmx.height() as f32);
            let tt = tf.pre_translate(p.bx, p.by).pre_scale(sx, sy);
            cv.draw_pixmap(0, 0, pmx.as_ref(), &PixmapPaint { opacity: a.clamp(0.0, 1.0), quality: FilterQuality::Bilinear, ..Default::default() }, tt, mask);
            return;
        }
        Extra::Parallax(Some(pd)) => {
            let u = pr.val.clamp(0.0, 1.0);
            let arr = |k: &str, d: [f32; 4]| -> [f32; 4] { n.v(k).and_then(|v| v.as_array()).filter(|a| a.len() == 4).map(|a| [a[0].as_f64().unwrap_or(0.0) as f32, a[1].as_f64().unwrap_or(0.0) as f32, a[2].as_f64().unwrap_or(0.0) as f32, a[3].as_f64().unwrap_or(0.0) as f32]).unwrap_or(d) };
            let (cam, light) = (arr("cam", [-1.0, -0.4, 1.0, 0.4]), arr("light", [-0.7, -0.6, 0.7, -0.2]));
            let l = |a: f32, b: f32| a + (b - a) * u;
            let fr = crate::parallax::ParFrame { cx: l(cam[0], cam[2]), cy: l(cam[1], cam[3]), amp: n.f("amp", 24.0), focus: n.f("focus", 0.45), lx: l(light[0], light[2]), ly: l(light[1], light[3]), lit: n.f("lit", 0.45), fog: n.f("fog", 0.25) };
            let data = pd.gpu.as_ref().and_then(|g| g.render(&fr)).unwrap_or_else(|| crate::parallax::render(pd, &fr));
            if let Some(mut pmx) = Pixmap::new(pd.w as u32, pd.h as u32) {
                pmx.data_mut().copy_from_slice(&data);
                let tt = tf.pre_translate(p.bx, p.by);
                cv.draw_pixmap(0, 0, pmx.as_ref(), &PixmapPaint { opacity: a.clamp(0.0, 1.0), quality: FilterQuality::Bilinear, ..Default::default() }, tt, mask);
            }
            return;
        }
        Extra::Fx(kind) => {
            // val = intensidad 0..1 (la anima el plan)
            let v = pr.val.clamp(0.0, 1.0);
            if v > 0.01 {
                // se aplica a TODO el lienzo ya dibujado (fondo y escena): una región más pequeña dejaría un borde visible
                let (x, y, fw, fh) = (0.0, 0.0, w as f32, h as f32);
                match kind.as_str() {
                    "blur" => crate::fxpost::soften(cv, x, y, fw, fh, v * 26.0),
                    "white" | "black" | "burn" | "bands" => crate::fxpost::tint(cv, kind, v),
                    _ => crate::fxpost::mosaic(cv, x, y, fw, fh, 2.0 + v * v * 70.0),
                }
            }
            return;
        }
        Extra::Grain(g) => {
            if let Some(g) = g { g.apply(cv); }
            return;
        }
        Extra::Darken(rows) => {
            // oscurecimiento vertical (sombreado de legibilidad): una multiplicación por fila, sin mezclar píxel a píxel
            let (cw, ch) = (cv.width() as usize, cv.height() as usize);
            let data = cv.data_mut();
            for y in 0..ch.min(rows.len()) {
                let m = ((1.0 - rows[y] * a).clamp(0.0, 1.0) * 256.0) as u32;
                for px in data[y * cw * 4..(y + 1) * cw * 4].chunks_exact_mut(4) { px[0] = ((px[0] as u32 * m) >> 8) as u8; px[1] = ((px[1] as u32 * m) >> 8) as u8; px[2] = ((px[2] as u32 * m) >> 8) as u8; }
            }
            return;
        }
        Extra::None | Extra::Parallax(None) => {}
    }
    if n.b("opaque") && a >= 0.999 && mask.is_none() && tf.is_identity()
        && let Some(sp) = &p.sprite && sp.pm.width() == cv.width() && sp.pm.height() == cv.height() { cv.data_mut().copy_from_slice(sp.pm.data()); return; }
    if let Some(sp) = &p.sprite {
        // `wp`: anchura animada (barras de progreso): se escala el sprite desde el borde izquierdo
        let tf2 = if (pr.wp - 100.0).abs() > 0.01 { tf.pre_translate(p.bx, 0.0).pre_scale((pr.wp / 100.0).max(0.0001), 1.0).pre_translate(-p.bx, 0.0) } else { tf };
        draw_sprite_blend(cv, sp, tf2, p.bx, p.by, a, mask, blend_of(n.s("blend")));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn el_modo_de_mezcla_se_lee_del_estilo() {
        assert!(matches!(blend_of(Some("soft-light")), BlendMode::SoftLight));
        assert!(matches!(blend_of(Some("overlay")), BlendMode::Overlay));
        assert!(matches!(blend_of(Some("desconocido")), BlendMode::SourceOver));
        assert!(matches!(blend_of(None), BlendMode::SourceOver));
    }

    #[test]
    fn la_luz_suave_con_gris_medio_no_cambia_el_fondo_y_con_gris_claro_aclara() {
        // una textura gris 128 en «soft-light» deja el fondo igual; una más clara lo aclara (así el grano solo aporta textura, no tinte)
        let mut bg = Pixmap::new(2, 1).unwrap();
        bg.fill(Color::from_rgba8(60, 60, 60, 255));
        let mut mid = Pixmap::new(2, 1).unwrap();
        mid.fill(Color::from_rgba8(128, 128, 128, 255));
        let sp = Sprite { pm: mid, ox: 0.0, oy: 0.0, sc: 1.0, soft: false };
        draw_sprite_blend(&mut bg, &sp, Transform::identity(), 0.0, 0.0, 1.0, None, BlendMode::SoftLight);
        assert!((bg.data()[0] as i32 - 60).abs() <= 2);
        let mut light = Pixmap::new(2, 1).unwrap();
        light.fill(Color::from_rgba8(220, 220, 220, 255));
        let sp = Sprite { pm: light, ox: 0.0, oy: 0.0, sc: 1.0, soft: false };
        draw_sprite_blend(&mut bg, &sp, Transform::identity(), 0.0, 0.0, 1.0, None, BlendMode::SoftLight);
        assert!(bg.data()[0] > 62);
    }

    #[test]
    fn numeros_con_separadores() {
        assert_eq!(fmt_number(4.5, 1, ",", "."), "4,5");
        assert_eq!(fmt_number(1234.0, 0, ",", "."), "1234"); // es-ES no agrupa los de 4 cifras
        assert_eq!(fmt_number(12345.0, 0, ",", "."), "12.345");
        assert_eq!(fmt_number(0.0, 1, ",", "."), "0,0");
        assert_eq!(fmt_number(1.2, 1, ".", ","), "1.2");
    }
}
