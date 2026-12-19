"""Рисует иконку приложения «>_<» на тёмном фоне и раскладывает по проектам.

Запуск из корня репозитория: python3 tools/make-icons.py
Нужен Pillow (pip install pillow). Результат:
  build/icon-1024.png, build/icon.png, build/icon.ico  (Windows, скруглённые углы)
  src/icon.png                                          (иконка окна)
  ios/QuickTerm/Assets.xcassets/AppIcon.appiconset      (iOS: квадрат без прозрачности, углы скруглит система)
"""
import json
import os
from PIL import Image, ImageChops, ImageDraw, ImageFilter

S = 4096                      # рисуем крупно и уменьшаем: гладкие края
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ACCENT = (158, 190, 252)      # тот же голубой, что у логотипа в приложении
VIOLET = (138, 110, 224)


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
    # Три знака ">_<" со скруглёнными концами. Координаты заданы для холста 1024
    k = S / 1024
    w = 86 * k
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)

    def line(points):
        pts = [(x * k, y * k) for x, y in points]
        d.line(pts, fill=255, width=int(w), joint="curve")
        for x, y in pts:
            d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=255)

    line([(222, 372), (362, 512), (222, 652)])   # >
    line([(436, 664), (588, 664)])               # _
    line([(802, 372), (662, 512), (802, 652)])   # <
    return m


def compose():
    bg = background()
    mask = mark_mask()
    # мягкое свечение под знаками
    halo = Image.new("RGBA", (S, S), ACCENT + (0,))
    halo.putalpha(mask.filter(ImageFilter.GaussianBlur(S * 0.03)).point(lambda v: int(v * 0.55)))
    bg = Image.alpha_composite(bg, halo)
    # сами знаки: градиент от голубого к сиреневому
    grad = Image.new("RGB", (256, 256))
    gp = grad.load()
    for y in range(256):
        for x in range(256):
            gp[x, y] = lerp((190, 214, 255), (158, 170, 250), (x + y) / 510)
    grad = grad.resize((S, S), Image.BICUBIC).convert("RGBA")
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

# iOS: без прозрачности, систему скруглит сама
ios_dir = os.path.join(ROOT, "ios/QuickTerm/Assets.xcassets/AppIcon.appiconset")
os.makedirs(ios_dir, exist_ok=True)
full.convert("RGB").resize((1024, 1024), Image.LANCZOS).save(os.path.join(ios_dir, "AppIcon.png"))
with open(os.path.join(ios_dir, "Contents.json"), "w", encoding="utf-8") as f:
    json.dump({"images": [{"filename": "AppIcon.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}],
               "info": {"author": "xcode", "version": 1}}, f, indent=2)
with open(os.path.join(ROOT, "ios/QuickTerm/Assets.xcassets/Contents.json"), "w", encoding="utf-8") as f:
    json.dump({"info": {"author": "xcode", "version": 1}}, f, indent=2)
print("готово")
