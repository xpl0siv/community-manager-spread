//! Fotos con profundidad («parallax»): la foto se desplaza según un mapa de profundidad (lo cercano se mueve más que lo lejano) y se ilumina
//! con una luz que se mueve, usando las normales que salen del propio mapa. Todo en CPU, por filas en paralelo, sin GPU ni trazado de rayos:
//! es iluminación Lambert por píxel + niebla atmosférica, que da volumen sin coste de render apreciable.
use rayon::prelude::*;

/// Foto + profundidad ya alineadas al tamaño del nodo. `depth`: 0 = lejos, 1 = cerca. `nrm`: (nx, ny) de la normal (nz sale de ellas).
pub struct ParData {
    pub w: usize,
    pub h: usize,
    /// RGBA opaco (sin premultiplicar importa poco: la foto es opaca)
    pub rgb: Vec<u8>,
    pub depth: Vec<f32>,
    pub nrm: Vec<(f32, f32)>,
    /// copia en la GPU (si está activada y disponible): el fotograma se calcula allí
    pub gpu: Option<crate::gpu::GpuPar>,
}

/// Parámetros de un fotograma.
#[derive(Clone, Copy, Debug)]
pub struct ParFrame {
    /// posición de la cámara en [-1, 1] (horizontal, vertical)
    pub cx: f32,
    pub cy: f32,
    /// desplazamiento máximo en píxeles del plano más cercano respecto al plano de enfoque
    pub amp: f32,
    /// profundidad del plano que no se mueve (0..1)
    pub focus: f32,
    /// luz: dirección en el plano (x, y) en [-1, 1]; la altura sobre la foto es fija
    pub lx: f32,
    pub ly: f32,
    /// intensidad de la iluminación (0 = apagada)
    pub lit: f32,
    /// oscurecimiento de lo lejano (0 = sin niebla)
    pub fog: f32,
}

/// Normales a partir del mapa de profundidad (diferencias centrales). `relief`: cuánto se acentúa el relieve.
pub fn normals(depth: &[f32], w: usize, h: usize, relief: f32) -> Vec<(f32, f32)> {
    let mut out = vec![(0.0, 0.0); w * h];
    out.par_chunks_mut(w).enumerate().for_each(|(y, row)| {
        let (ya, yb) = (y.saturating_sub(1), (y + 1).min(h - 1));
        for (x, o) in row.iter_mut().enumerate() {
            let (xa, xb) = (x.saturating_sub(1), (x + 1).min(w - 1));
            let gx = (depth[y * w + xb] - depth[y * w + xa]) / (xb - xa).max(1) as f32;
            let gy = (depth[yb * w + x] - depth[ya * w + x]) / (yb - ya).max(1) as f32;
            *o = (-gx * relief, -gy * relief);
        }
    });
    out
}

/// Un fotograma: devuelve RGBA (w*h*4, opaco). Muestreo bilineal hacia atrás con la profundidad del píxel de destino.
pub fn render(d: &ParData, f: &ParFrame) -> Vec<u8> {
    let (w, h) = (d.w, d.h);
    let mut out = vec![255u8; w * h * 4];
    // dirección de la luz (altura fija 0,6) y brillo de una superficie plana, para que lo plano quede como la foto original
    let (lx, ly, lz) = {
        let (x, y, z) = (f.lx, f.ly, 0.6f32);
        let n = (x * x + y * y + z * z).sqrt();
        (x / n, y / n, z / n)
    };
    let flat = lz.max(0.05);
    // Trazado de rayos sobre el mapa de profundidad (como un «parallax occlusion mapping»): para cada píxel se baja el rayo por niveles de
    // profundidad, de lo más cercano (1) a lo más lejano (0), y gana la primera superficie que lo cruza. Así lo cercano tapa a lo lejano.
    // Pasos de ≈ 1 px y refinado lineal entre los dos últimos niveles: con pasos gruesos salían escalones y cortes en los bordes.
    let reach = f.cx.abs().max(f.cy.abs() * 0.7) * f.amp;
    let steps = ((reach * 0.8).ceil() as usize).clamp(4, 20);
    // profundidad con interpolación bilineal (bordes suaves, sin dientes de sierra)
    let depth_at = |x: f32, y: f32| -> f32 {
        let (x0, y0) = (x.floor() as usize, y.floor() as usize);
        let (x1, y1) = ((x0 + 1).min(w - 1), (y0 + 1).min(h - 1));
        let (tx, ty) = (x - x0 as f32, y - y0 as f32);
        let a = d.depth[y0 * w + x0] * (1.0 - tx) + d.depth[y0 * w + x1] * tx;
        let b = d.depth[y1 * w + x0] * (1.0 - tx) + d.depth[y1 * w + x1] * tx;
        a * (1.0 - ty) + b * ty
    };
    let at = |x: usize, y: usize, lvl: f32| -> (f32, f32) {
        let shift = (lvl - f.focus) * f.amp;
        ((x as f32 - f.cx * shift).clamp(0.0, (w - 1) as f32), (y as f32 - f.cy * shift * 0.7).clamp(0.0, (h - 1) as f32))
    };
    out.par_chunks_mut(w * 4).enumerate().for_each(|(y, row)| {
        for x in 0..w {
            let (mut sx, mut sy, mut dp) = (x as f32, y as f32, 0.0f32);
            let mut prev: Option<(f32, f32)> = None; // (nivel, d - nivel) del paso anterior (aún por encima de la superficie)
            for k in 0..=steps {
                let lvl = 1.0 - k as f32 / steps as f32;
                let (tx, ty) = at(x, y, lvl);
                // durante el descenso basta el vecino más cercano (el mapa ya está suavizado); el refinado y el resultado usan interpolación
                let dv = d.depth[(ty + 0.5) as usize * w + (tx + 0.5) as usize];
                let diff = dv - lvl;
                if k == steps || diff >= -1e-3 {
                    // refinado: el cruce está entre el nivel anterior (diff < 0) y este (diff ≥ 0)
                    let l = match prev {
                        Some((pl, pd)) if diff - pd > 1e-6 => pl + (lvl - pl) * (-pd / (diff - pd)).clamp(0.0, 1.0),
                        _ => lvl,
                    };
                    let (rx, ry) = at(x, y, l);
                    sx = rx;
                    sy = ry;
                    dp = depth_at(rx, ry);
                    break;
                }
                prev = Some((lvl, diff));
            }
            let (x0, y0) = (sx.floor() as usize, sy.floor() as usize);
            let (x1, y1) = ((x0 + 1).min(w - 1), (y0 + 1).min(h - 1));
            let (tx, ty) = (sx - x0 as f32, sy - y0 as f32);
            let px = |xx: usize, yy: usize, c: usize| d.rgb[(yy * w + xx) * 4 + c] as f32;
            // luz con las normales del píxel de ORIGEN (la superficie que se está viendo)
            let (nx, ny) = d.nrm[y0 * w + x0];
            let nz = 1.0 / (1.0 + nx * nx + ny * ny).sqrt();
            let diff = (nx * nz * lx + ny * nz * ly + nz * lz).max(0.0);
            let shade = 1.0 + f.lit * (diff / flat - 1.0);
            let haze = 1.0 - f.fog * (1.0 - dp);
            let kk = (shade * haze).clamp(0.0, 1.6);
            for c in 0..3 {
                let top = px(x0, y0, c) * (1.0 - tx) + px(x1, y0, c) * tx;
                let bot = px(x0, y1, c) * (1.0 - tx) + px(x1, y1, c) * tx;
                row[x * 4 + c] = ((top * (1.0 - ty) + bot * ty) * kk).clamp(0.0, 255.0) as u8;
            }
        }
    });
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 13×3: un fondo gris (lejos) con un bloque blanco cercano en x=4..=8.
    fn escena() -> ParData {
        let (w, h) = (13usize, 3usize);
        let mut rgb = vec![0u8; w * h * 4];
        let mut depth = vec![0.0f32; w * h];
        for y in 0..h {
            for x in 0..w {
                let i = y * w + x;
                let near = (4..=8).contains(&x);
                let v = if near { 255 } else { 40 };
                rgb[i * 4..i * 4 + 4].copy_from_slice(&[v, v, v, 255]);
                depth[i] = if near { 1.0 } else { 0.0 };
            }
        }
        let nrm = vec![(0.0, 0.0); w * h];
        ParData { w, h, rgb, depth, nrm, gpu: None }
    }
    fn f(cx: f32) -> ParFrame { ParFrame { cx, cy: 0.0, amp: 2.0, focus: 0.0, lx: 0.0, ly: 0.0, lit: 0.0, fog: 0.0 } }

    #[test]
    fn sin_camara_la_imagen_no_cambia() {
        let d = escena();
        let o = render(&d, &f(0.0));
        assert_eq!(&o[(1 * 13 + 4) * 4..(1 * 13 + 4) * 4 + 3], &[255, 255, 255]);
        assert_eq!(&o[(1 * 13 + 0) * 4..(1 * 13 + 0) * 4 + 3], &[40, 40, 40]);
    }

    #[test]
    fn lo_cercano_se_mueve_y_lo_lejano_no() {
        let d = escena();
        let o = render(&d, &f(1.0)); // cámara a la derecha: el plano cercano se desplaza 2 px a la derecha
        let px = |x: usize| o[(1 * 13 + x) * 4];
        assert_eq!(px(10), 255, "el borde derecho del bloque pasa de x=8 a x=10");
        assert_eq!(px(6), 255, "el interior sigue siendo bloque");
        assert_eq!(px(12), 40, "a la derecha sigue el fondo");
        assert_eq!(px(0), 40, "el fondo lejano no se mueve");
    }

    #[test]
    fn la_luz_ilumina_mas_las_superficies_que_la_miran() {
        let (w, h) = (3usize, 1usize);
        let rgb = vec![100u8; w * h * 4];
        let depth = vec![0.5f32; w * h];
        // normal inclinada hacia +x en el píxel central
        let nrm = vec![(0.0, 0.0), (1.0, 0.0), (0.0, 0.0)];
        let d = ParData { w, h, rgb, depth, nrm, gpu: None };
        let fr = |lx: f32| ParFrame { cx: 0.0, cy: 0.0, amp: 0.0, focus: 0.5, lx, ly: 0.0, lit: 0.8, fog: 0.0 };
        let hacia = render(&d, &fr(1.0))[4];
        let contra = render(&d, &fr(-1.0))[4];
        assert!(hacia > contra + 20, "{hacia} vs {contra}");
        assert_eq!(render(&d, &fr(1.0))[0], render(&d, &fr(-1.0))[0], "lo plano no cambia con la luz");
    }

    #[test]
    fn la_niebla_oscurece_lo_lejano() {
        let mut d = escena();
        d.nrm = vec![(0.0, 0.0); d.w * d.h];
        let fr = ParFrame { cx: 0.0, cy: 0.0, amp: 0.0, focus: 0.0, lx: 0.0, ly: 0.0, lit: 0.0, fog: 0.5 };
        let o = render(&d, &fr);
        assert_eq!(o[(1 * 13 + 4) * 4], 255, "lo cercano no se toca");
        assert_eq!(o[(1 * 13) * 4], 20, "lo lejano se oscurece a la mitad");
    }

    #[test]
    fn las_normales_siguen_la_pendiente() {
        let (w, h) = (5usize, 3usize);
        let depth: Vec<f32> = (0..h).flat_map(|_| (0..w).map(|x| x as f32 * 0.1)).collect();
        let n = normals(&depth, w, h, 10.0);
        let (nx, ny) = n[1 * w + 2];
        assert!(nx < -0.9 && ny.abs() < 1e-6, "{nx} {ny}"); // sube hacia +x: la normal mira a -x
    }
}
