# Voxodon Web. Copyright (c) 2026 William D'angelo (Furball).
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0. See LICENSE.md and NOTICE.
#
# Draws the web icons from the same shapes as the iPhone app's icon. Needs Pillow.
#   python3 tools/make-icons.py
from pathlib import Path
from PIL import Image, ImageDraw

SITE = Path(__file__).resolve().parent.parent / "site"
INK, YELLOW = "#111111", "#ffd60a"
BIG = 4096  # drawn large, then shrunk, for smooth edges


def full(scale=1.0):
    """The app icon on a 1024 grid. A smaller scale leaves room for rounded or circular masks."""
    img = Image.new("RGB", (BIG, BIG), INK)
    d = ImageDraw.Draw(img)

    def at(x, y):  # scaled about the middle of the bubble and its tail
        return ((512 + (x - 512) * scale) * 4, (512 + (y - 535) * scale) * 4)

    d.rounded_rectangle([at(168, 224), at(856, 724)], radius=170 * scale * 4, fill=YELLOW)
    (ax, ay), (cx, cy), (bx, by) = (238, 846), (330, 794), (470, 712)
    curve = [((1 - t) ** 2 * ax + 2 * (1 - t) * t * cx + t * t * bx,
              (1 - t) ** 2 * ay + 2 * (1 - t) * t * cy + t * t * by) for t in (i / 32 for i in range(33))]
    d.polygon([at(*p) for p in [(300, 684), *curve]], fill=YELLOW)
    x = 512 - (7 * 52 + 6 * 30) / 2
    for h in (120, 230, 330, 230, 300, 170, 100):
        d.rounded_rectangle([at(x, 474 - h / 2), at(x + 52, 474 + h / 2)], radius=26 * scale * 4, fill=INK)
        x += 82
    return img


# The favicon, on a 32 grid: three thick bars, because seven blur together at tab size.
BUBBLE = (3, 4, 29, 24, 7)
TAIL = [(8, 22), (6, 30), (17, 23)]
BARS = [(8, 11, 12, 17), (14, 8, 18, 20), (20, 10, 24, 18)]


def small():
    img = Image.new("RGBA", (BIG, BIG), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    k = BIG / 32
    d.rounded_rectangle([0, 0, BIG - 1, BIG - 1], radius=6 * k, fill=INK)
    x0, y0, x1, y1, r = BUBBLE
    d.rounded_rectangle([x0 * k, y0 * k, x1 * k, y1 * k], radius=r * k, fill=YELLOW)
    d.polygon([(x * k, y * k) for x, y in TAIL], fill=YELLOW)
    for a, b, c, e in BARS:
        d.rounded_rectangle([a * k, b * k, c * k, e * k], radius=2 * k, fill=INK)
    return img


def svg():
    x0, y0, x1, y1, r = BUBBLE
    bars = "".join(f'<rect x="{a}" y="{b}" width="{c - a}" height="{e - b}" rx="2"/>' for a, b, c, e in BARS)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
            f'<rect width="32" height="32" rx="6" fill="{INK}"/>'
            f'<g fill="{YELLOW}"><rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" rx="{r}"/>'
            f'<path d="M{" L".join(f"{x} {y}" for x, y in TAIL)}Z"/></g>'
            f'<g fill="{INK}">{bars}</g></svg>\n')


def save(img, name, size):
    img.resize((size, size), Image.LANCZOS).save(SITE / "icons" / name, optimize=True)


(SITE / "icons").mkdir(exist_ok=True)
(SITE / "icons" / "favicon.svg").write_text(svg())
tab = small()
# At the site's root, where browsers look for it unasked.
tab.resize((256, 256), Image.LANCZOS).save(SITE / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
normal = full()
save(normal, "apple-touch-icon.png", 180)
save(normal, "icon-192.png", 192)
save(normal, "icon-512.png", 512)
save(full(0.92), "icon-maskable-512.png", 512)
print("icons written")
