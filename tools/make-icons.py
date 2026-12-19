"""Делает иконки приложения из build/icon-source.png (квадратная картинка, рисунок автора) со скруглёнными углами.

Запуск из корня репозитория: python3 tools/make-icons.py
Нужен Pillow (pip install pillow). Результат:
  build/icon-1024.png, build/icon.png, build/icon.ico  (Windows)
  src/icon.png                                          (иконка окна)
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RADIUS = 0.225                # доля стороны, как у иконок Windows 11 и macOS


def rounded(src, size):
    img = src.convert("RGBA").resize((size, size), Image.LANCZOS)
    k = 4                     # маска в 4 раза крупнее и потом уменьшается: гладкий край
    m = Image.new("L", (size * k, size * k), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size * k - 1, size * k - 1), radius=int(size * k * RADIUS), fill=255)
    img.putalpha(m.resize((size, size), Image.LANCZOS))
    return img


src = Image.open(os.path.join(ROOT, "build/icon-source.png"))
w, h = src.size
side = min(w, h)
src = src.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2))

big = rounded(src, 1024)
big.save(os.path.join(ROOT, "build/icon-1024.png"))
rounded(src, 512).save(os.path.join(ROOT, "build/icon.png"))
rounded(src, 256).save(os.path.join(ROOT, "src/icon.png"))
big.save(os.path.join(ROOT, "build/icon.ico"), sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
print("готово")
