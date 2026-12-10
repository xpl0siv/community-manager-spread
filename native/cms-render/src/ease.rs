//! Curvas de GSAP (las que usa el diseño): power1-4, sine, back, expo, bounce, none.
pub fn ease(name: &str, p: f32) -> f32 {
    let p = p.clamp(0.0, 1.0);
    // «elastic.out(1,0.4)» y «back.out(1.7)»: hasta dos argumentos numéricos
    let (base, args): (&str, Vec<f32>) = match name.find('(') {
        Some(i) => (&name[..i], name[i + 1..].trim_end_matches(')').split(',').filter_map(|x| x.trim().parse::<f32>().ok()).collect()),
        None => (name, vec![]),
    };
    let arg = args.first().copied();
    let arg2 = args.get(1).copied();
    let pw = |n: i32, kind: &str| -> f32 {
        let e = n + 1;
        match kind {
            "in" => p.powi(e),
            "out" => 1.0 - (1.0 - p).powi(e),
            _ => if p < 0.5 { 0.5 * (2.0 * p).powi(e) } else { 1.0 - 0.5 * (2.0 * (1.0 - p)).powi(e) },
        }
    };
    match base {
        "none" | "linear" | "" => p,
        "power1.out" => pw(1, "out"), "power1.in" => pw(1, "in"), "power1.inOut" => pw(1, "io"),
        "power2.out" => pw(2, "out"), "power2.in" => pw(2, "in"), "power2.inOut" => pw(2, "io"),
        "power3.out" => pw(3, "out"), "power3.in" => pw(3, "in"), "power3.inOut" => pw(3, "io"),
        "power4.out" => pw(4, "out"), "power4.in" => pw(4, "in"), "power4.inOut" => pw(4, "io"),
        "sine.out" => (p * std::f32::consts::FRAC_PI_2).sin(),
        "sine.in" => 1.0 - (p * std::f32::consts::FRAC_PI_2).cos(),
        "sine.inOut" => -((std::f32::consts::PI * p).cos() - 1.0) / 2.0,
        "expo.out" => if p >= 1.0 { 1.0 } else { 1.0 - 2f32.powf(-10.0 * p) },
        "expo.in" => if p <= 0.0 { 0.0 } else { 2f32.powf(10.0 * (p - 1.0)) },
        "back.out" => { let s = arg.unwrap_or(1.70158); let q = p - 1.0; q * q * ((s + 1.0) * q + s) + 1.0 }
        "back.in" => { let s = arg.unwrap_or(1.70158); p * p * ((s + 1.0) * p - s) }
        "back.inOut" => {
            let s = arg.unwrap_or(1.70158) * 1.525;
            if p < 0.5 { ((2.0 * p).powi(2) * ((s + 1.0) * 2.0 * p - s)) / 2.0 } else { ((2.0 * p - 2.0).powi(2) * ((s + 1.0) * (2.0 * p - 2.0) + s) + 2.0) / 2.0 }
        }
        "expo.inOut" => if p <= 0.0 { 0.0 } else if p >= 1.0 { 1.0 } else if p < 0.5 { 2f32.powf(20.0 * p - 10.0) / 2.0 } else { (2.0 - 2f32.powf(-20.0 * p + 10.0)) / 2.0 },
        "circ.out" => (1.0 - (p - 1.0).powi(2)).sqrt(),
        "circ.in" => 1.0 - (1.0 - p * p).sqrt(),
        "circ.inOut" => if p < 0.5 { (1.0 - (1.0 - (2.0 * p).powi(2)).sqrt()) / 2.0 } else { ((1.0 - (-2.0 * p + 2.0).powi(2)).sqrt() + 1.0) / 2.0 },
        // elástica de GSAP: amplitud (≥ 1) y periodo (por defecto 0,3)
        "elastic.out" | "elastic.in" | "elastic.inOut" => {
            let a = arg.unwrap_or(1.0).max(1.0);
            let per = arg2.unwrap_or(0.3).max(0.05);
            let s = per / (2.0 * std::f32::consts::PI) * (1.0 / a).asin();
            let tau = 2.0 * std::f32::consts::PI / per;
            let out = |q: f32| -> f32 { if q <= 0.0 { 0.0 } else if q >= 1.0 { 1.0 } else { a * 2f32.powf(-10.0 * q) * ((q - s) * tau).sin() + 1.0 } };
            match base {
                "elastic.out" => out(p),
                "elastic.in" => 1.0 - out(1.0 - p),
                _ => if p < 0.5 { (1.0 - out(1.0 - 2.0 * p)) / 2.0 } else { (1.0 + out(2.0 * p - 1.0)) / 2.0 },
            }
        }
        // curva Bézier de CSS/GSAP «cubic(x1,y1,x2,y2)» (p. ej. cubic(0.2,0.8,0.2,1)): se resuelve x(t) = p por bisección
        "cubic" => {
            let (x1, y1, x2, y2) = (arg.unwrap_or(0.25), arg2.unwrap_or(0.1), args.get(2).copied().unwrap_or(0.25), args.get(3).copied().unwrap_or(1.0));
            let bez = |a: f32, b: f32, s: f32| 3.0 * a * s * (1.0 - s).powi(2) + 3.0 * b * s * s * (1.0 - s) + s.powi(3);
            let (mut lo, mut hi) = (0.0f32, 1.0f32);
            for _ in 0..24 { let m = (lo + hi) / 2.0; if bez(x1, x2, m) < p { lo = m } else { hi = m } }
            bez(y1, y2, (lo + hi) / 2.0)
        }
        // sacudida que se amortigua: «wiggle(6)» = 6 oscilaciones alrededor de la recta, acaba exacta en 1
        "wiggle" => { let n = arg.unwrap_or(6.0).max(1.0); p + (p * n * 2.0 * std::f32::consts::PI).sin() * (1.0 - p) * 0.5 * p.min(1.0 - p) * 4.0 }
        // escalones: «steps(8)» avanza a saltos (útil para contadores y efectos de máquina de escribir)
        "steps" => { let n = arg.unwrap_or(12.0).max(1.0); (p * n).ceil().min(n) / n }
        "bounce.out" => {
            let n1 = 7.5625; let d1 = 2.75;
            if p < 1.0 / d1 { n1 * p * p }
            else if p < 2.0 / d1 { let q = p - 1.5 / d1; n1 * q * q + 0.75 }
            else if p < 2.5 / d1 { let q = p - 2.25 / d1; n1 * q * q + 0.9375 }
            else { let q = p - 2.625 / d1; n1 * q * q + 0.984375 }
        }
        _ => p,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn extremos_y_curvas_conocidas() {
        for e in ["none", "power1.out", "power3.out", "power2.inOut", "sine.inOut", "expo.out", "back.out(1.4)", "bounce.out", "back.inOut", "expo.inOut", "circ.out", "circ.in", "circ.inOut", "elastic.out(1,0.6)", "elastic.in", "elastic.inOut(1.2,0.4)", "steps(6)", "cubic(0.2,0.8,0.2,1)", "wiggle(5)"] {
            assert!(ease(e, 0.0).abs() < 1e-5, "{e} en 0");
            assert!((ease(e, 1.0) - 1.0).abs() < 1e-4, "{e} en 1");
        }
        assert!((ease("power2.out", 0.5) - 0.875).abs() < 1e-5); // 1-(0.5)^3
        assert!((ease("power1.in", 0.5) - 0.25).abs() < 1e-5);
        assert!(ease("back.out(2.5)", 0.6) > 1.0); // sobrepasa el valor final
        assert!(ease("elastic.out(1,0.4)", 0.2) > 1.0); // la elástica rebasa y oscila
        assert!((ease("steps(4)", 0.3) - 0.5).abs() < 1e-5);
        // la curva lineal de CSS «cubic(0,0,1,1)» es la identidad; «cubic(0.2,0.8,0.2,1)» arranca más rápido que lineal
        assert!((ease("cubic(0,0,1,1)", 0.37) - 0.37).abs() < 1e-3);
        assert!(ease("cubic(0.2,0.8,0.2,1)", 0.25) > 0.5);
        assert!((ease("wiggle(5)", 1.0) - 1.0).abs() < 1e-5 && ease("wiggle(5)", 0.0).abs() < 1e-5);
        assert!((ease("circ.out", 0.5) - 0.8660254).abs() < 1e-5);
    }
}
