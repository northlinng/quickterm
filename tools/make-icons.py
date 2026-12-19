"""Делает иконку приложения: знак «>_<» из логотипа на тёмном фоне и раскладывает по проектам.

Запуск из корня репозитория: python3 tools/make-icons.py
Нужен Pillow (pip install pillow). Результат:
  build/icon-1024.png, build/icon.png, build/icon.ico  (Windows, скруглённые углы)
  src/icon.png                                          (иконка окна)
"""
import os
from PIL import Image, ImageChops, ImageDraw, ImageFilter

S = 4096                      # рисуем крупно и уменьшаем: гладкие края
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ACCENT = (158, 190, 252)      # тот же голубой, что у логотипа в приложении
VIOLET = (138, 110, 224)
LOGO_BLUE = (151, 184, 250)   # цвет знака в src/logo-dark.png


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def background():
    # Диагональный градиент тёмно-синего и цветные пятна: как фон приложения
    small = Image.new("RGB", (256, 256))
    px = small.load()
    c1, c2 = (11, 16, 32), (27, 20, 66)
    for y in range(256):
        for x in range(256):
            px[x, y] = lerp(c1, c2, (x + y) / 510)
    img = small.resize((S, S), Image.BICUBIC).convert("RGBA")
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(glow)
    d.ellipse([-S * 0.15, -S * 0.2, S * 0.55, S * 0.5], fill=ACCENT + (70,))
    d.ellipse([S * 0.5, S * 0.55, S * 1.2, S * 1.25], fill=VIOLET + (80,))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.12))
    return Image.alpha_composite(img, glow)


def mark_mask():
    # Знак ">_<" берём прямо из логотипа (src/logo-dark.png), чтобы иконка совпадала с ним до пикселя.
    # Логотип маленький, поэтому альфу увеличиваем, размываем и снова режем по порогу: края получаются гладкими
    import numpy as np
    logo = Image.open(os.path.join(ROOT, "src/logo-dark.png")).convert("RGBA")
    mark = logo.crop((0, 0, 230, logo.height))
    box = mark.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
    mark = mark.crop(box)
    k = 8
    a = mark.getchannel("A").resize((mark.width * k, mark.height * k), Image.LANCZOS).filter(ImageFilter.GaussianBlur(k * 0.9))
    arr = np.asarray(a, dtype=np.float32) / 255
    arr = np.clip((arr - 0.5) * 6 + 0.5, 0, 1)            # резкий, но сглаженный край
    a = Image.fromarray((arr * 255).astype("uint8"))
    width = int(S * 0.62)
    a = a.resize((width, int(width * a.height / a.width)), Image.LANCZOS)
    m = Image.new("L", (S, S), 0)
    m.paste(a, ((S - a.width) // 2, (S - a.height) // 2))
    return m


def compose():
    bg = background()
    mask = mark_mask()
    # мягкое свечение под знаками
    halo = Image.new("RGBA", (S, S), ACCENT + (0,))
    halo.putalpha(mask.filter(ImageFilter.GaussianBlur(S * 0.03)).point(lambda v: int(v * 0.55)))
    bg = Image.alpha_composite(bg, halo)
    # цвет знака, как в логотипе
    grad = Image.new("RGBA", (S, S), LOGO_BLUE + (255,))
    grad.putalpha(mask)
    return Image.alpha_composite(bg, grad)


def rounded(img, radius_ratio=0.225):
    m = Image.new("L", img.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, img.size[0] - 1, img.size[1] - 1],
                                        radius=int(img.size[0] * radius_ratio), fill=255)
    out = img.copy()
    out.putalpha(ImageChops.multiply(out.getchannel("A"), m))
    return out


def save(img, rel, size):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.resize((size, size), Image.LANCZOS).save(path)


full = compose()
win = rounded(full)

save(win, "build/icon-1024.png", 1024)
save(win, "build/icon.png", 512)
save(win, "src/icon.png", 256)
win.resize((256, 256), Image.LANCZOS).save(
    os.path.join(ROOT, "build/icon.ico"),
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

print("готово")
