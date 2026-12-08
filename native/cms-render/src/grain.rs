//! Grano de película: un MOSAICO pequeño (p. ej. 256×256, ~30 KB) que se repite por todo el lienzo y se SUMA al fotograma con un paso
//! vectorizable (sumas/restas saturadas de bytes). Sustituye a mezclar una imagen del tamaño del lienzo con `soft-light` cada fotograma
//! (≈ +16 % de tiempo de render): este paso cuesta del orden de 1 ms por fotograma a 1080×1920.
//!
//! Detalles: la tabla se guarda ya expandida a RGBA (alfa = 0, el alfa no se toca) y en dos mitades (positivos y negativos) para que cada fila
//! sea `saturating_add` + `saturating_sub` sobre bytes. Cada fila de la tabla está repetida hasta cubrir el ancho del lienzo más un mosaico, así que
//! cualquier desplazamiento horizontal es un trozo contiguo; las bandas de filas se desplazan 89 px entre sí para que la repetición no forme rejilla.
//! Solo es correcto sobre píxeles OPACOS (el lienzo y las capas de fondo lo son).
use resvg::tiny_skia::Pixmap;

pub struct Grain {
    pub tile_w: usize,
    pub tile_h: usize,
    stride: usize, // bytes por fila de la tabla = (ancho del lienzo + tile_w) * 4
    pos: Vec<u8>,
    neg: Vec<u8>,
}

impl Grain {
    /// `amount` 0..1 (0,5 ≈ el aspecto de `soft-light` al 50 % que se usaba antes). None si la imagen falta o es absurda.
    pub fn new(path: &str, amount: f32, canvas_w: usize) -> Option<Grain> {
        let im = image::open(path).ok()?;
        let (tw, th) = (im.width() as usize, im.height() as usize);
        if !(8..=1024).contains(&tw) || !(8..=1024).contains(&th) || canvas_w == 0 || canvas_w > 16384 { return None; }
        let luma = im.to_luma8();
        let k = amount.clamp(0.0, 1.0) * 0.37; // calibrado: con 0,5 la desviación es ≈ 5,5 niveles, el aspecto sutil del `soft-light` anterior
        let stride = (canvas_w + tw) * 4;
        let mut pos = vec![0u8; th * stride];
        let mut neg = vec![0u8; th * stride];
        for y in 0..th {
            for x in 0..canvas_w + tw {
                let g = luma.get_pixel((x % tw) as u32, y as u32).0[0] as f32;
                let d = ((g - 128.0) * k).round() as i32;
                let o = y * stride + x * 4;
                let (p, n) = (d.clamp(0, 255) as u8, (-d).clamp(0, 255) as u8);
                pos[o..o + 3].fill(p);
                neg[o..o + 3].fill(n);
            }
        }
        Some(Grain { tile_w: tw, tile_h: th, stride, pos, neg })
    }

    /// Suma el grano al lienzo (en su sitio). El alfa no cambia.
    pub fn apply(&self, cv: &mut Pixmap) {
        let w = cv.width() as usize;
        if (w + self.tile_w) * 4 > self.stride { return; } // tabla hecha para un lienzo más estrecho
        for (y, row) in cv.data_mut().chunks_exact_mut(w * 4).enumerate() {
            let ty = y % self.tile_h;
            let off = ((y / self.tile_h) * 89) % self.tile_w;
            let base = ty * self.stride + off * 4;
            let (p, n) = (&self.pos[base..base + w * 4], &self.neg[base..base + w * 4]);
            for (a, b) in row.iter_mut().zip(p) { *a = a.saturating_add(*b); }
            for (a, b) in row.iter_mut().zip(n) { *a = a.saturating_sub(*b); }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const ASSET: &str = "../../packages/renderer/assets/grain.jpg";

    fn flat(w: u32, h: u32, v: u8) -> Pixmap {
        let mut p = Pixmap::new(w, h).unwrap();
        for px in p.data_mut().chunks_exact_mut(4) { px.copy_from_slice(&[v, v, v, 255]); }
        p
    }

    #[test]
    fn el_asset_es_un_mosaico_pequeno_y_ligero() {
        let len = std::fs::metadata(ASSET).unwrap().len();
        assert!(len < 80_000, "el mosaico pesa {len} bytes");
        let g = Grain::new(ASSET, 0.5, 1080).unwrap();
        assert!(g.tile_w <= 512 && g.tile_h <= 512);
    }

    #[test]
    fn sobre_gris_medio_hay_grano_en_los_dos_sentidos_sin_cambiar_la_media_ni_el_alfa() {
        let g = Grain::new(ASSET, 0.5, 600).unwrap();
        let mut cv = flat(600, 400, 128);
        g.apply(&mut cv);
        let (mut sum, mut up, mut down, mut n) = (0i64, 0, 0, 0i64);
        for px in cv.data().chunks_exact(4) {
            assert_eq!(px[3], 255);
            assert!(px[0] == px[1] && px[1] == px[2]); // grano monocromo
            sum += px[0] as i64; n += 1;
            if px[0] > 128 { up += 1 } else if px[0] < 128 { down += 1 }
        }
        let mean = sum as f32 / n as f32;
        assert!((mean - 128.0).abs() < 1.0, "media {mean}");
        assert!(up > n / 4 && down > n / 4, "sube {up} baja {down} de {n}");
    }

    #[test]
    fn satura_en_negro_y_en_blanco_sin_dar_la_vuelta() {
        let g = Grain::new(ASSET, 1.0, 300).unwrap();
        let mut black = flat(300, 40, 0);
        g.apply(&mut black);
        assert!(black.data().chunks_exact(4).all(|p| p[0] <= 48)); // el máximo de la tabla (127 × 0,37 ≈ 47): nunca «da la vuelta» a blanco
        let mut white = flat(300, 40, 255);
        g.apply(&mut white);
        assert!(white.data().chunks_exact(4).all(|p| p[0] >= 207));
    }

    #[test]
    fn la_repeticion_no_forma_rejilla_y_es_determinista() {
        let g = Grain::new(ASSET, 0.5, 800).unwrap();
        let mut a = flat(800, 600, 128);
        g.apply(&mut a);
        let mut b = flat(800, 600, 128);
        g.apply(&mut b);
        assert_eq!(a.data(), b.data());
        // el píxel (x, y) y el (x, y + alto del mosaico) no son iguales: las bandas están desplazadas
        let (w, th) = (800usize, g.tile_h);
        let diff = (0..200).filter(|&x| a.data()[(10 * w + x) * 4] != a.data()[((10 + th) * w + x) * 4]).count();
        assert!(diff > 100, "{diff}");
    }

    #[test]
    fn rechaza_rutas_inexistentes_y_lienzos_absurdos() {
        assert!(Grain::new("/no/existe.jpg", 0.5, 1080).is_none());
        assert!(Grain::new(ASSET, 0.5, 0).is_none());
        assert!(Grain::new(ASSET, 0.5, 100_000).is_none());
    }
}
