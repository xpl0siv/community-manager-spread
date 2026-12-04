use crate::ease::ease;
use crate::ir::Tween;

#[derive(Clone, Copy, Debug)]
pub struct Props { pub x: f32, pub y: f32, pub sx: f32, pub sy: f32, pub rot: f32, pub op: f32, pub xp: f32, pub yp: f32, pub wp: f32, pub clip_r: f32, pub scx: f32, pub scy: f32, pub val: f32, pub draw: f32 }

fn eval_prop(list: &[&Tween], t: f32, base: f32) -> f32 {
    let mut cur = base;
    let mut first = true;
    for tw in list {
        let from = tw.f.unwrap_or(cur);
        if t < tw.at { return if first && tw.f.is_some() { from } else { cur }; }
        first = false;
        let d = tw.d.max(1e-4);
        let cycles = (tw.rep.max(0) + 1) as f32;
        if t >= tw.at + d * cycles {
            cur = if tw.yoyo && (cycles as i32) % 2 == 0 { from } else { tw.t };
            continue;
        }
        let local = (t - tw.at) / d;
        let cyc = local.floor();
        let mut p = local - cyc;
        if tw.yoyo && (cyc as i32) % 2 == 1 { p = 1.0 - p; }
        return from + (tw.t - from) * ease(&tw.e, p);
    }
    cur
}

pub fn eval(tws: &[Tween], t: f32) -> Props {
    let get = |name: &str, base: f32| -> f32 {
        let mut l: Vec<&Tween> = tws.iter().filter(|w| w.p == name).collect();
        if l.is_empty() { return base; }
        l.sort_by(|a, b| a.at.partial_cmp(&b.at).unwrap());
        eval_prop(&l, t, base)
    };
    let s = get("s", 1.0);
    Props {
        x: get("x", 0.0), y: get("y", 0.0), sx: get("sx", 1.0) * s, sy: get("sy", 1.0) * s, rot: get("rot", 0.0), op: get("op", 1.0),
        xp: get("xp", 0.0), yp: get("yp", 0.0), wp: get("wp", 100.0), clip_r: get("clipR", 0.0), scx: get("scx", 0.0), scy: get("scy", 0.0),
        val: get("val", 0.0), draw: get("draw", 1.0),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tw(p: &str, f: Option<f32>, t: f32, at: f32, d: f32, rep: i32, yoyo: bool) -> Tween { Tween { p: p.into(), f, t, at, d, e: "none".into(), rep, yoyo } }
    #[test]
    fn fromto_aplica_el_inicio_antes_de_empezar() {
        let v = [tw("op", Some(0.0), 1.0, 1.0, 1.0, 0, false)];
        assert_eq!(eval(&v, 0.0).op, 0.0);
        assert!((eval(&v, 1.5).op - 0.5).abs() < 1e-5);
        assert_eq!(eval(&v, 3.0).op, 1.0);
    }
    #[test]
    fn to_sin_origen_parte_del_valor_actual_y_encadena() {
        let v = [tw("x", Some(0.0), 100.0, 0.0, 1.0, 0, false), tw("x", None, 0.0, 2.0, 1.0, 0, false)];
        assert_eq!(eval(&v, 1.5).x, 100.0);
        assert!((eval(&v, 2.5).x - 50.0).abs() < 1e-4);
    }
    #[test]
    fn yoyo_y_repeticion() {
        let v = [tw("y", None, -10.0, 0.0, 1.0, 3, true)];
        assert!((eval(&v, 0.5).y + 5.0).abs() < 1e-4);
        assert!((eval(&v, 1.5).y + 5.0).abs() < 1e-4); // vuelve
        assert_eq!(eval(&v, 10.0).y, 0.0); // 4 ciclos: acaba donde empezó
    }
}
