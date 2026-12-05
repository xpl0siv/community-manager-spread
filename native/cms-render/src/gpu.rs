//! Aceleración opcional en GPU (wgpu: Vulkan en Linux/Windows, DirectX 12 en Windows) del efecto «parallax», el paso más caro por fotograma.
//! Nunca es obligatoria: sin adaptador, sin soporte o si la comprobación inicial no coincide con la CPU, el render sigue en CPU y el resultado
//! es el mismo. La comprobación compara un fotograma pequeño (GPU frente a CPU) antes de usar la GPU de verdad.
use crate::parallax::{self, ParData, ParFrame};
use std::sync::{Arc, Mutex, OnceLock};
use wgpu::util::DeviceExt;

const SHADER: &str = r#"
struct P {
  w: u32, h: u32, steps: u32, pad0: u32,
  cx: f32, cy: f32, amp: f32, focus: f32,
  lx: f32, ly: f32, lz: f32, flat_: f32,
  lit: f32, fog: f32, pad1: f32, pad2: f32,
};
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read> rgb: array<u32>;
@group(0) @binding(2) var<storage, read> depth: array<f32>;
@group(0) @binding(3) var<storage, read> nrm: array<vec2<f32>>;
@group(0) @binding(4) var<storage, read_write> outp: array<u32>;

fn chan(x: u32, y: u32) -> vec3<f32> {
  let v = rgb[y * p.w + x];
  return vec3<f32>(f32(v & 255u), f32((v >> 8u) & 255u), f32((v >> 16u) & 255u));
}
fn dnear(tx: f32, ty: f32) -> f32 {
  return depth[u32(ty + 0.5) * p.w + u32(tx + 0.5)];
}
fn dlin(x: f32, y: f32) -> f32 {
  let x0 = u32(floor(x)); let y0 = u32(floor(y));
  let x1 = min(x0 + 1u, p.w - 1u); let y1 = min(y0 + 1u, p.h - 1u);
  let tx = x - f32(x0); let ty = y - f32(y0);
  let a = depth[y0 * p.w + x0] * (1.0 - tx) + depth[y0 * p.w + x1] * tx;
  let b = depth[y1 * p.w + x0] * (1.0 - tx) + depth[y1 * p.w + x1] * tx;
  return a * (1.0 - ty) + b * ty;
}
fn at(x: u32, y: u32, lvl: f32) -> vec2<f32> {
  let shift = (lvl - p.focus) * p.amp;
  return vec2<f32>(clamp(f32(x) - p.cx * shift, 0.0, f32(p.w - 1u)), clamp(f32(y) - p.cy * shift * 0.7, 0.0, f32(p.h - 1u)));
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  if (g.x >= p.w || g.y >= p.h) { return; }
  var sxy = vec2<f32>(f32(g.x), f32(g.y));
  var dp = 0.0;
  var has_prev = false;
  var pl = 0.0; var pd = 0.0;
  for (var k = 0u; k <= p.steps; k = k + 1u) {
    let lvl = 1.0 - f32(k) / f32(p.steps);
    let t = at(g.x, g.y, lvl);
    let diff = dnear(t.x, t.y) - lvl;
    if (k == p.steps || diff >= -0.001) {
      var l = lvl;
      if (has_prev && diff - pd > 0.000001) {
        l = pl + (lvl - pl) * clamp(-pd / (diff - pd), 0.0, 1.0);
      }
      sxy = at(g.x, g.y, l);
      dp = dlin(sxy.x, sxy.y);
      break;
    }
    has_prev = true; pl = lvl; pd = diff;
  }
  let x0 = u32(floor(sxy.x)); let y0 = u32(floor(sxy.y));
  let x1 = min(x0 + 1u, p.w - 1u); let y1 = min(y0 + 1u, p.h - 1u);
  let tx = sxy.x - f32(x0); let ty = sxy.y - f32(y0);
  let n = nrm[y0 * p.w + x0];
  let nz = 1.0 / sqrt(1.0 + n.x * n.x + n.y * n.y);
  let dif = max(n.x * nz * p.lx + n.y * nz * p.ly + nz * p.lz, 0.0);
  let shade = 1.0 + p.lit * (dif / p.flat_ - 1.0);
  let haze = 1.0 - p.fog * (1.0 - dp);
  let kk = clamp(shade * haze, 0.0, 1.6);
  let top = chan(x0, y0) * (1.0 - tx) + chan(x1, y0) * tx;
  let bot = chan(x0, y1) * (1.0 - tx) + chan(x1, y1) * tx;
  let c = clamp((top * (1.0 - ty) + bot * ty) * kk, vec3<f32>(0.0), vec3<f32>(255.0));
  outp[g.y * p.w + g.x] = u32(c.x) | (u32(c.y) << 8u) | (u32(c.z) << 16u) | (255u << 24u);
}
"#;

pub struct Gpu {
    device: wgpu::Device,
    queue: wgpu::Queue,
    pipeline: wgpu::ComputePipeline,
    layout: wgpu::BindGroupLayout,
    pub name: String,
}

/// Búferes de una foto con profundidad ya subidos a la GPU (se suben una vez, al preparar el plan).
pub struct GpuPar {
    gpu: Arc<Gpu>,
    w: usize,
    h: usize,
    params: wgpu::Buffer,
    out: wgpu::Buffer,
    staging: wgpu::Buffer,
    bind: wgpu::BindGroup,
    /// la GPU atiende de uno en uno; los demás hilos siguen dibujando en CPU mientras tanto
    lock: Mutex<()>,
}

static GPU: OnceLock<Option<Arc<Gpu>>> = OnceLock::new();

/// Inicializa la GPU (una vez). `None` = sin GPU utilizable o la comprobación contra la CPU no coincide.
pub fn init() -> Option<Arc<Gpu>> {
    GPU.get_or_init(|| match try_init() {
        Ok(g) => Some(Arc::new(g)),
        Err(e) => {
            eprintln!("cms-render: GPU no disponible ({e}); se dibuja en CPU");
            None
        }
    })
    .clone()
}
pub fn current() -> Option<Arc<Gpu>> { GPU.get().and_then(|g| g.clone()) }

fn try_init() -> Result<Gpu, String> {
    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
    let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
        power_preference: wgpu::PowerPreference::HighPerformance,
        compatible_surface: None,
        force_fallback_adapter: false,
        apply_limit_buckets: false,
    }))
    .map_err(|e| format!("sin adaptador: {e}"))?;
    let info = adapter.get_info();
    if info.device_type == wgpu::DeviceType::Cpu {
        return Err(format!("solo hay un adaptador por software ({})", info.name));
    }
    let limits = adapter.limits();
    let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
        label: Some("cms-render"),
        required_features: wgpu::Features::empty(),
        required_limits: wgpu::Limits {
            max_storage_buffer_binding_size: limits.max_storage_buffer_binding_size.min(512 << 20),
            max_buffer_size: limits.max_buffer_size.min(1 << 30),
            ..wgpu::Limits::downlevel_defaults()
        },
        ..Default::default()
    }))
    .map_err(|e| format!("no se pudo abrir el dispositivo: {e}"))?;
    let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("parallax"), source: wgpu::ShaderSource::Wgsl(SHADER.into()) });
    let entry = |binding: u32, ty: wgpu::BufferBindingType| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::COMPUTE,
        ty: wgpu::BindingType::Buffer { ty, has_dynamic_offset: false, min_binding_size: None },
        count: None,
    };
    let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: None,
        entries: &[
            entry(0, wgpu::BufferBindingType::Uniform),
            entry(1, wgpu::BufferBindingType::Storage { read_only: true }),
            entry(2, wgpu::BufferBindingType::Storage { read_only: true }),
            entry(3, wgpu::BufferBindingType::Storage { read_only: true }),
            entry(4, wgpu::BufferBindingType::Storage { read_only: false }),
        ],
    });
    let pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(&layout)], immediate_size: 0 });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("parallax"),
        layout: Some(&pl),
        module: &shader,
        entry_point: Some("main"),
        compilation_options: Default::default(),
        cache: None,
    });
    let gpu = Arc::new(Gpu { device, queue, pipeline, layout, name: format!("{} ({:?}, {:?})", info.name, info.device_type, info.backend) });
    selfcheck(&gpu)?;
    // `Arc` único aquí: se devuelve el valor
    Arc::try_unwrap(gpu).map_err(|_| "estado interno".to_string())
}

/// Fotograma pequeño con la CPU y con la GPU: deben coincidir (salvo redondeos y algún píxel de borde).
fn selfcheck(gpu: &Arc<Gpu>) -> Result<(), String> {
    let (w, h) = (96usize, 64usize);
    let mut rgb = vec![255u8; w * h * 4];
    let mut depth = vec![0f32; w * h];
    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            let near = (x as i32 - 48).pow(2) + (y as i32 - 32).pow(2) < 14 * 14;
            depth[i] = if near { 0.9 } else { 0.1 + 0.3 * (x as f32 / w as f32) };
            let v = ((x * 5 + y * 3) % 256) as u8;
            rgb[i * 4..i * 4 + 3].copy_from_slice(&[v, 255 - v, (x * 2 % 256) as u8]);
        }
    }
    let nrm = parallax::normals(&depth, w, h, 60.0);
    let pd = ParData { w, h, rgb, depth, nrm, gpu: None };
    let fr = ParFrame { cx: 0.7, cy: -0.3, amp: 6.0, focus: 0.45, lx: 0.4, ly: -0.5, lit: 0.5, fog: 0.25 };
    let cpu = parallax::render(&pd, &fr);
    let gp = GpuPar::new(gpu.clone(), &pd).ok_or("no se pudieron crear los búferes")?;
    let out = gp.render(&fr).ok_or("la GPU no devolvió el fotograma")?;
    let bad = cpu.chunks_exact(4).zip(out.chunks_exact(4)).filter(|(a, b)| (0..3).any(|c| (a[c] as i32 - b[c] as i32).abs() > 6)).count();
    let frac = bad as f32 / (w * h) as f32;
    if frac > 0.02 { return Err(format!("la GPU no coincide con la CPU ({:.1} % de píxeles distintos)", frac * 100.0)); }
    Ok(())
}

impl GpuPar {
    pub fn new(gpu: Arc<Gpu>, d: &ParData) -> Option<GpuPar> {
        let (w, h) = (d.w, d.h);
        let n = w * h;
        let packed: Vec<u32> = d.rgb.chunks_exact(4).map(|p| p[0] as u32 | (p[1] as u32) << 8 | (p[2] as u32) << 16 | 255 << 24).collect();
        let nflat: Vec<f32> = d.nrm.iter().flat_map(|(x, y)| [*x, *y]).collect();
        let dev = &gpu.device;
        let mk = |label: &str, bytes: &[u8]| dev.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: Some(label), contents: bytes, usage: wgpu::BufferUsages::STORAGE });
        let b_rgb = mk("rgb", bytemuck::cast_slice(&packed));
        let b_depth = mk("depth", bytemuck::cast_slice(&d.depth));
        let b_nrm = mk("nrm", bytemuck::cast_slice(&nflat));
        let params = dev.create_buffer(&wgpu::BufferDescriptor { label: Some("params"), size: 64, usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
        let size = (n * 4) as u64;
        let out = dev.create_buffer(&wgpu::BufferDescriptor { label: Some("out"), size, usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC, mapped_at_creation: false });
        let staging = dev.create_buffer(&wgpu::BufferDescriptor { label: Some("staging"), size, usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
        let bind = dev.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &gpu.layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: params.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: b_rgb.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 2, resource: b_depth.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 3, resource: b_nrm.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 4, resource: out.as_entire_binding() },
            ],
        });
        Some(GpuPar { gpu, w, h, params, out, staging, bind, lock: Mutex::new(()) })
    }

    /// Un fotograma en la GPU (RGBA opaco, w*h*4) o `None` si algo falla (el llamador usa la CPU).
    pub fn render(&self, f: &ParFrame) -> Option<Vec<u8>> {
        let _g = self.lock.lock().ok()?;
        let reach = f.cx.abs().max(f.cy.abs() * 0.7) * f.amp;
        let steps = ((reach * 0.8).ceil() as u32).clamp(4, 20);
        let (lx, ly, lz) = { let (x, y, z) = (f.lx, f.ly, 0.6f32); let n = (x * x + y * y + z * z).sqrt(); (x / n, y / n, z / n) };
        let u: [u32; 16] = [
            self.w as u32, self.h as u32, steps, 0,
            f.cx.to_bits(), f.cy.to_bits(), f.amp.to_bits(), f.focus.to_bits(),
            lx.to_bits(), ly.to_bits(), lz.to_bits(), lz.max(0.05).to_bits(),
            f.lit.to_bits(), f.fog.to_bits(), 0, 0,
        ];
        let g = &self.gpu;
        g.queue.write_buffer(&self.params, 0, bytemuck::cast_slice(&u));
        let mut enc = g.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: None });
        {
            let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor { label: None, timestamp_writes: None });
            pass.set_pipeline(&g.pipeline);
            pass.set_bind_group(0, &self.bind, &[]);
            pass.dispatch_workgroups((self.w as u32).div_ceil(8), (self.h as u32).div_ceil(8), 1);
        }
        let size = (self.w * self.h * 4) as u64;
        enc.copy_buffer_to_buffer(&self.out, 0, &self.staging, 0, size);
        g.queue.submit(Some(enc.finish()));
        let slice = self.staging.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |r| { let _ = tx.send(r); });
        g.device.poll(wgpu::PollType::wait_indefinitely()).ok()?;
        rx.recv().ok()?.ok()?;
        let data = slice.get_mapped_range().ok()?.to_vec();
        self.staging.unmap();
        Some(data)
    }
}

/// `cms-render --gpu-selftest`: informa del adaptador y mide la GPU frente a la CPU con un fotograma de 1080×1920.
pub fn selftest() -> i32 {
    let Some(g) = init() else { eprintln!("GPU: no disponible (ver el motivo arriba). El render usará la CPU."); return 1 };
    eprintln!("GPU: {}\ncomprobación inicial contra la CPU: correcta", g.name);
    let (w, h) = (1080usize, 1920usize);
    let mut rgb = vec![255u8; w * h * 4];
    let mut depth = vec![0f32; w * h];
    for y in 0..h { for x in 0..w { let i = y * w + x; depth[i] = ((x as f32 / w as f32) * 0.6 + (y as f32 / h as f32) * 0.3).min(1.0); let v = ((x / 4 + y / 4) % 256) as u8; rgb[i * 4..i * 4 + 3].copy_from_slice(&[v, 255 - v, 128]); } }
    let nrm = parallax::normals(&depth, w, h, 60.0);
    let mut pd = ParData { w, h, rgb, depth, nrm, gpu: None };
    let fr = ParFrame { cx: 0.8, cy: -0.3, amp: 28.0, focus: 0.45, lx: 0.5, ly: -0.5, lit: 0.5, fog: 0.25 };
    let t = std::time::Instant::now();
    for _ in 0..5 { let _ = parallax::render(&pd, &fr); }
    let cpu = t.elapsed().as_secs_f32() * 200.0;
    pd.gpu = GpuPar::new(g, &pd);
    let Some(gp) = pd.gpu.as_ref() else { eprintln!("no se pudieron crear los búferes"); return 1 };
    let _ = gp.render(&fr);
    let t = std::time::Instant::now();
    for _ in 0..20 { let _ = gp.render(&fr); }
    let gpu = t.elapsed().as_secs_f32() * 50.0;
    eprintln!("parallax 1080×1920: CPU {cpu:.1} ms/fotograma (todos los hilos de rayon) · GPU {gpu:.1} ms/fotograma (incluye la copia a la CPU)");
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Sin GPU en el equipo de pruebas no se puede ejecutar el shader, pero sí comprobar que es WGSL válido (naga: el mismo analizador que usa wgpu).
    #[test]
    fn el_shader_es_wgsl_valido() {
        let m = wgpu::naga::front::wgsl::parse_str(SHADER).expect("WGSL con errores de sintaxis");
        wgpu::naga::valid::Validator::new(wgpu::naga::valid::ValidationFlags::all(), wgpu::naga::valid::Capabilities::all())
            .validate(&m)
            .expect("WGSL no válido");
    }
}
