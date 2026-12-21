"""Genera iconos PNG y SVG anti-aliased para la PWA MesaViva (Android e iOS)."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "icons"
ICONS_DIR.mkdir(parents=True, exist_ok=True)


def draw_icon(size: int, maskable: bool = False) -> Image.Image:
    # Supersampling 4x para bordes ultra nítidos
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Fondo degradado terracota cálido
    grad = Image.new("RGBA", (s, s))
    gdraw = ImageDraw.Draw(grad)
    top_rgb = (229, 107, 68)    # #E56B44
    bot_rgb = (184, 67, 35)     # #B84323
    for y in range(s):
        t = y / max(1, s - 1)
        r = int(top_rgb[0] + (bot_rgb[0] - top_rgb[0]) * t)
        g = int(top_rgb[1] + (bot_rgb[1] - top_rgb[1]) * t)
        b = int(top_rgb[2] + (bot_rgb[2] - top_rgb[2]) * t)
        gdraw.line([(0, y), (s, y)], fill=(r, g, b, 255))

    if maskable:
        img.paste(grad, (0, 0))
    else:
        mask = Image.new("L", (s, s), 0)
        mdraw = ImageDraw.Draw(mask)
        radius = int(s * 0.22)
        mdraw.rounded_rectangle([0, 0, s - 1, s - 1], radius=radius, fill=255)
        img.paste(grad, (0, 0), mask)

    draw = ImageDraw.Draw(img)

    # Zona segura para iconos maskable (padding mayor)
    pad_factor = 0.22 if maskable else 0.14
    cx = s / 2
    cy = s / 2 + s * 0.04
    span = s * (1 - 2 * pad_factor)

    # Halo suave crema detrás del plato/cloche
    halo_r = span * 0.48
    draw.ellipse(
        [cx - halo_r, cy - halo_r - s * 0.03, cx + halo_r, cy + halo_r - s * 0.03],
        fill=(255, 248, 242, 34),
    )

    # Cúpula / cloche de cocina (semicírculo crema cálido)
    dome_r = span * 0.36
    dome_cy = cy + span * 0.08
    draw.pieslice(
        [cx - dome_r, dome_cy - dome_r, cx + dome_r, dome_cy + dome_r],
        start=180,
        end=360,
        fill=(255, 251, 246, 255),
    )

    # Reflejo sutil en la cúpula
    inner_r = dome_r * 0.80
    draw.arc(
        [cx - inner_r, dome_cy - inner_r, cx + inner_r, dome_cy + inner_r],
        start=205,
        end=255,
        fill=(235, 130, 95, 110),
        width=max(2, int(s * 0.022)),
    )

    # Pomo superior de la tapa
    knob_r = span * 0.055
    knob_cy = dome_cy - dome_r - knob_r * 0.65
    draw.ellipse(
        [cx - knob_r, knob_cy - knob_r, cx + knob_r, knob_cy + knob_r],
        fill=(255, 251, 246, 255),
    )

    # Hoja fresca verde salvia brotando junto al pomo (frescura / alimentación saludable)
    leaf_w = span * 0.19
    leaf_h = span * 0.11
    leaf_x = cx + knob_r * 0.6
    leaf_y = knob_cy - leaf_h * 0.65
    draw.polygon(
        [
            (leaf_x, leaf_y + leaf_h * 0.8),
            (leaf_x + leaf_w * 0.45, leaf_y - leaf_h * 0.25),
            (leaf_x + leaf_w * 1.15, leaf_y - leaf_h * 0.35),
            (leaf_x + leaf_w * 0.72, leaf_y + leaf_h * 0.65),
        ],
        fill=(110, 214, 158, 255),
    )
    draw.line(
        [(leaf_x + leaf_w * 0.1, leaf_y + leaf_h * 0.68), (leaf_x + leaf_w * 0.9, leaf_y - leaf_h * 0.15)],
        fill=(46, 125, 91, 220),
        width=max(2, int(s * 0.012)),
    )

    # Bandeja base redondeada
    tray_w = span * 0.88
    tray_h = span * 0.095
    tray_y = dome_cy + span * 0.025
    draw.rounded_rectangle(
        [cx - tray_w / 2, tray_y, cx + tray_w / 2, tray_y + tray_h],
        radius=int(tray_h / 2),
        fill=(255, 251, 246, 255),
    )

    # Tres pequeños puntos de calendario semanal bajo la bandeja
    dot_y = tray_y + tray_h + span * 0.085
    dot_r = span * 0.032
    dot_colors = [(255, 241, 236, 215), (145, 232, 185, 245), (186, 230, 253, 245)]
    for i, col in enumerate(dot_colors):
        dx = cx + (i - 1) * span * 0.14
        draw.ellipse([dx - dot_r, dot_y - dot_r, dx + dot_r, dot_y + dot_r], fill=col)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def write_svg():
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#E56B44"/>
      <stop offset="100%" stop-color="#B84323"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <circle cx="256" cy="260" r="176" fill="#FFF8F2" fill-opacity="0.14"/>
  <path d="M124 306 A132 132 0 0 1 388 306 Z" fill="#FFFBF6"/>
  <path d="M158 278 A106 106 0 0 1 215 206" fill="none" stroke="#EB825F" stroke-opacity="0.45" stroke-width="11" stroke-linecap="round"/>
  <circle cx="256" cy="160" r="20" fill="#FFFBF6"/>
  <path d="M268 164 C284 128 318 122 342 124 C330 154 304 170 268 164 Z" fill="#6ED69E"/>
  <path d="M274 160 L324 134" stroke="#2E7D5B" stroke-width="6" stroke-linecap="round"/>
  <rect x="94" y="316" width="324" height="34" rx="17" fill="#FFFBF6"/>
  <circle cx="204" cy="382" r="12" fill="#FFF1EC" fill-opacity="0.85"/>
  <circle cx="256" cy="382" r="12" fill="#91E8B9"/>
  <circle cx="308" cy="382" r="12" fill="#BAE6FD"/>
</svg>
"""
    (ICONS_DIR / "icon.svg").write_text(svg, encoding="utf-8")


def main():
    draw_icon(192, maskable=False).save(ICONS_DIR / "icon-192.png", "PNG")
    draw_icon(512, maskable=False).save(ICONS_DIR / "icon-512.png", "PNG")
    draw_icon(512, maskable=True).save(ICONS_DIR / "icon-maskable-512.png", "PNG")
    draw_icon(180, maskable=True).save(ICONS_DIR / "apple-touch-icon.png", "PNG")
    write_svg()
    print("Iconos generados correctamente en:", ICONS_DIR)


if __name__ == "__main__":
    main()
