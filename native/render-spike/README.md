# render-spike (experimento, NO forma parte del pipeline)

Prueba de viabilidad de un renderizador nativo en Rust (tiny-skia + resvg + rayon → ffmpeg por tubería) frente a HyperFrames (Chrome).
Dibuja una escena representativa (fondo animado, tarjeta de cristal, icono SVG de Phosphor, 3 textos con entrada escalonada) a 1080x1920, 24 fps, 9 s.

```bash
cd native/render-spike
cargo build --release
./target/release/cms-render-spike ../../packages/icons/assets/pro/bicycle.svg   # escribe out.mp4 (PRESET=ultrafast para x264 más rápido)
```

Resultados y conclusiones: `docs/VERIFIED.md` (V-069). Es un spike: bordes sin redondear, una sola escena, sin transiciones ni subtítulos por palabra.
