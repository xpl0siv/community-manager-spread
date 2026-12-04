//! Plan de render (IR): un árbol de nodos con propiedades de estilo y «tweens» (animaciones). No contiene diseño: el diseño lo decide el
//! emisor de TypeScript (packages/renderer/src/native.ts) y este programa solo lo reproduce.
use serde::Deserialize;
use serde_json::Value;

#[derive(Deserialize, Clone, Debug)]
pub struct Plan {
    pub version: u32,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub duration: f32,
    #[serde(default)]
    pub audio: Option<String>,
    /// efectos de sonido sintetizados (whoosh | pop | hit) en segundos: se mezclan bajo la locución
    #[serde(default)]
    pub sfx: Vec<Sfx>,
    pub root: Node,
}

#[derive(Deserialize, Clone, Debug)]
pub struct Sfx { pub t: f32, pub k: String }

#[derive(Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Node {
    pub id: String,
    /// rect | radial | text | words | svg | img | pattern | wedges | group | counter
    pub k: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    /// origen de la transformación (fracción de la caja); por defecto el centro
    pub ox: Option<f32>,
    pub oy: Option<f32>,
    pub st: Value,
    pub tw: Vec<Tween>,
    /// ventana de visibilidad [inicio, fin] en segundos
    pub vis: Option<[f32; 2]>,
    pub kids: Vec<Node>,
}

#[derive(Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Tween {
    /// propiedad: x y sx sy s rot op xp yp wp clipR scx scy val draw
    pub p: String,
    pub f: Option<f32>,
    pub t: f32,
    pub at: f32,
    pub d: f32,
    pub e: String,
    pub rep: i32,
    pub yoyo: bool,
}

impl Node {
    pub fn f(&self, k: &str, d: f32) -> f32 { self.st.get(k).and_then(|v| v.as_f64()).map(|v| v as f32).unwrap_or(d) }
    pub fn s(&self, k: &str) -> Option<&str> { self.st.get(k).and_then(|v| v.as_str()) }
    pub fn b(&self, k: &str) -> bool { self.st.get(k).and_then(|v| v.as_bool()).unwrap_or(false) }
    pub fn v(&self, k: &str) -> Option<&Value> { self.st.get(k).filter(|v| !v.is_null()) }
}
