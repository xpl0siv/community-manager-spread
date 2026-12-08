"""Genera packages/renderer/assets/grain.jpg: MOSAICO de grano fino 256×256 (gris medio ± ruido, sin costuras) que `cms-render` repite por todo el
lienzo con un paso aditivo. Determinista (semilla fija). Uso: python3 tools/make-grain.py   (necesita numpy y Pillow)"""
import numpy as np
from PIL import Image

N = 256
rng = np.random.default_rng(20261208)

def wrap_blur(a, k):
    # desenfoque circular (sin costuras al repetir el mosaico)
    out = np.zeros_like(a)
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            w = np.exp(-(dx * dx + dy * dy) / (2 * (0.55 ** 2)))
            out += w * np.roll(np.roll(a, dy, axis=0), dx, axis=1)
    return out / sum(np.exp(-(dx * dx + dy * dy) / (2 * (0.55 ** 2))) for dy in range(-k, k + 1) for dx in range(-k, k + 1))

fine = wrap_blur(rng.normal(0, 1, (N, N)), 1)
fine = (fine - fine.mean()) / fine.std()
img = np.clip(128 + fine * 30, 0, 255).astype("uint8")
Image.fromarray(img, "L").save("packages/renderer/assets/grain.jpg", quality=88, subsampling=0, optimize=True)
print("ok", img.shape, "media", img.mean().round(1), "desv", img.std().round(1))
