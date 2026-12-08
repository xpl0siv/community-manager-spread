"""Genera packages/renderer/assets/grain.jpg: textura de grano fino (gris medio ± ruido) para superponer con modo «soft-light».
Determinista (semilla fija). Uso: python3 tools/make-grain.py   (necesita numpy y Pillow)"""
import numpy as np
from PIL import Image, ImageFilter

W, H = 1080, 1920
rng = np.random.default_rng(20261208)
# grano fino + un componente algo más grueso (aspecto de papel/película), centrado en 128 para que el modo soft-light no tiña ni aclare de media
fine = rng.normal(0, 1, (H, W))
coarse = np.array(Image.fromarray(((rng.normal(0, 1, (H // 2, W // 2)) * 40 + 128).clip(0, 255)).astype("uint8")).resize((W, H), Image.BILINEAR), dtype=float)
coarse = (coarse - 128) / 40
img = 128 + fine * 30 + coarse * 12
img = np.clip(img, 0, 255).astype("uint8")
im = Image.fromarray(img, "L").filter(ImageFilter.GaussianBlur(0.45))
im.save("packages/renderer/assets/grain.jpg", quality=80, subsampling=0, optimize=True)
print("ok", im.size)
