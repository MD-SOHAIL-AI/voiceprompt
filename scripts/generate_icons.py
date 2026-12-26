"""Draw the VoicePrompt mark: two doors open and light falls out in five rays.

Development only (needs Pillow). The files it writes are committed, so neither
the build nor the installed app depends on it. The same rays are drawn by the
interface, in desktop/src/scenes/draw.ts.
"""

from __future__ import annotations

import argparse
import io
import struct
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
GROUND = ((0.0, "#1d2a58"), (1.0, "#10172e"))
LIGHT = ((0.0, "#ffffff"), (0.40, "#c6deff"), (0.78, "#5a8cff"), (1.0, "#2440ea"))
EDGE, SHADOW = "#1a36d8", "#0f1d7c"
SCALE = 8
# Where the rays meet the top edge, and how far each one stops above the point.
FIVE = ((9, 27, 43, 59, 74, 91), (0.34, 0.20, 0.42, 0.14, 0.36), 1.15)
THREE = ((6, 36, 64, 94), (0.36, 0.20, 0.42), 2.4)
TINY = ((4, 35, 65, 96), (0.40, 0.22, 0.46), 4.6)
POINT = (50.0, 87.0)


def rays(shape):
    """The rays as polygons in a square of 100 by 100."""
    edges, reach, gap = shape
    for index, share in enumerate(reach):
        left = edges[index] + (gap if index else 0)
        right = edges[index + 1] - (gap if index < len(reach) - 1 else 0)
        y = POINT[1] + (-2 - POINT[1]) * share
        a, b = (POINT[0] + (side - POINT[0]) * share for side in (left, right))
        yield [(left, -2), (a, y), ((a + b) / 2, y + (b - a) * 0.75), (b, y), (right, -2)]


def gradient(size: tuple[int, int], stops, top: float, bottom: float) -> Image.Image:
    """Colours from top to bottom, given in pixels of the finished picture."""
    column = Image.new("RGB", (1, size[1]))
    colours = [(at, ImageColor.getrgb(colour)) for at, colour in stops]
    for y in range(size[1]):
        at = min(1.0, max(0.0, (y - top) / (bottom - top)))
        low, high = next(((a, b) for a, b in zip(colours, colours[1:]) if at <= b[0]), (colours[-2], colours[-1]))
        mix = (at - low[0]) / (high[0] - low[0])
        column.putpixel((0, y), tuple(round(p + (q - p) * mix) for p, q in zip(low[1], high[1])))
    return column.resize(size)


def draw_mark(image: Image.Image, x: float, y: float, size: float, shape=FIVE) -> None:
    unit = size / 100

    def place(points):
        return [(x + px * unit, y + py * unit) for px, py in points]

    draw = ImageDraw.Draw(image)
    draw.polygon(place([(3, -2), (50, 93), (97, -2)]), fill=EDGE)
    draw.polygon(place([(7, -2), (50, 88), (93, -2)]), fill=SHADOW)
    mask = Image.new("L", image.size)
    painter = ImageDraw.Draw(mask)
    for ray in rays(shape):
        painter.polygon(place(ray), fill=255)
    image.paste(gradient(image.size, LIGHT, y, y + 84 * unit), (0, 0), mask)


def app_icon(size: int) -> Image.Image:
    """Small icons get three wide rays, so they stay apart in the tray."""
    canvas = size * SCALE
    picture = gradient((canvas, canvas), GROUND, 0, canvas)
    draw_mark(picture, 0, 0, canvas, TINY if size <= 20 else THREE if size < 40 else FIVE)
    corners = Image.new("L", (canvas, canvas))
    ImageDraw.Draw(corners).rounded_rectangle((0, 0, canvas - 1, canvas - 1), radius=canvas * 0.23, fill=255)
    picture.putalpha(corners)
    return picture.resize((size, size), Image.BOX)


def write_ico(path: Path, sizes: tuple[int, ...]) -> None:
    """PNG frames above 64 px, classic bitmaps below for old shell surfaces."""
    frames = []
    for size in sizes:
        icon = app_icon(size)
        if size > 64:
            stream = io.BytesIO()
            icon.save(stream, "PNG", optimize=True)
            data = stream.getvalue()
        else:
            pixels = icon.transpose(Image.FLIP_TOP_BOTTOM).tobytes("raw", "BGRA")
            mask = b"\0" * (((size + 31) // 32) * 4 * size)
            header = struct.pack("<IiiHHIIiiII", 40, size, size * 2, 1, 32, 0, len(pixels), 0, 0, 0, 0)
            data = header + pixels + mask
        frames.append((size, data))
    offset = 6 + 16 * len(frames)
    directory = struct.pack("<HHH", 0, 1, len(frames))
    for size, data in frames:
        directory += struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
    path.write_bytes(directory + b"".join(data for _, data in frames))


def wizard_panel(width: int, height: int) -> Image.Image:
    """The tall picture on the installer's first and last pages."""
    big = gradient((width * 4, height * 4), GROUND, 0, height * 4)
    w, h = big.size
    # The doors are wider than the panel, so the light runs off both sides.
    size = h * 0.98
    draw_mark(big, (w - size) / 2, 0, size)
    return big.resize((width, height), Image.LANCZOS)


def wizard_badge(size: int) -> Image.Image:
    badge = Image.new("RGB", (size, size), "#FFFFFF")
    icon = app_icon(round(size * 0.8))
    inset = (size - icon.width) // 2
    badge.paste(icon, (inset, inset), icon)
    return badge


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT)
    root = parser.parse_args().output
    icons = root / "desktop/src-tauri/icons"
    art = root / "packaging/art"
    for folder in (icons, art, root / "docs/images"):
        folder.mkdir(parents=True, exist_ok=True)
    # Tauri gives the first frame to the window, so the taskbar gets 32 px.
    write_ico(icons / "icon.ico", (32, 16, 20, 24, 40, 48, 64, 128, 256))
    for size in (16, 20, 24, 32):
        app_icon(size).save(icons / f"tray-{size}.png", optimize=True)
    app_icon(512).save(root / "docs/images/logo.png", optimize=True)
    # Inno Setup picks the closest match for the display scale.
    for percent in (100, 150, 200):
        wizard_panel(164 * percent // 100, 314 * percent // 100).save(art / f"wizard-{percent}.bmp")
        wizard_badge(55 * percent // 100).save(art / f"badge-{percent}.bmp")


if __name__ == "__main__":
    main()
