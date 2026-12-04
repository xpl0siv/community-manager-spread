//! Curvas de GSAP (las que usa el diseño): power1-4, sine, back, expo, bounce, none.
pub fn ease(name: &str, p: f32) -> f32 {
    let p = p.clamp(0.0, 1.0);
    let (base, arg) = match name.find('(') {
        Some(i) => (&name[..i], name[i + 1..].trim_end_matches(')').parse::<f32>().ok()),
        None => (name, None),
    };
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
        for e in ["none", "power1.out", "power3.out", "power2.inOut", "sine.inOut", "expo.out", "back.out(1.4)", "bounce.out"] {
            assert!(ease(e, 0.0).abs() < 1e-5, "{e} en 0");
            assert!((ease(e, 1.0) - 1.0).abs() < 1e-4, "{e} en 1");
        }
        assert!((ease("power2.out", 0.5) - 0.875).abs() < 1e-5); // 1-(0.5)^3
        assert!((ease("power1.in", 0.5) - 0.25).abs() < 1e-5);
        assert!(ease("back.out(2.5)", 0.6) > 1.0); // sobrepasa el valor final
    }
}
