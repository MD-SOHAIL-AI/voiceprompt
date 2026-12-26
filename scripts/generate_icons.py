"""Draw the VoicePrompt mark: a V sliced into blades, loudest at its point.

Development only (needs Pillow). The files it writes are committed, so neither
the build nor the installed app depends on it.
"""

from __future__ import annotations

import argparse
import io
import struct
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
INK = "#140F2E"
OUTER, INNER, CENTRE = "#6B55E6", "#A99BFF", "#EEF2FF"
SCALE = 8


def blades(left: float, right: float, top: float, slope: float, thick: float, gap: float, lift: float):
    """The five polygons of the mark in the unit square, outermost first."""
    count = 5
    pitch = (right - left) / (count - gap)
    width = pitch * (1 - gap)
    middle = (left + right) / 2
    half = (right - left) / 2

    def edge(x: float) -> float:
        return top + slope * (half - abs(x - middle))

    for index in range(count):
        a = left + index * pitch
        b = a + width
        if index == count // 2:
            points = [
                (a, edge(a) - lift), (middle, edge(middle) - lift), (b, edge(b) - lift),
                (b, edge(b) + thick), (middle, edge(middle) + thick), (a, edge(a) + thick),
            ]
        else:
            points = [(a, edge(a)), (b, edge(b)), (b, edge(b) + thick), (a, edge(a) + thick)]
        yield abs(index - count // 2), points


def draw_mark(draw: ImageDraw.ImageDraw, x: float, y: float, size: float, **shape: float) -> None:
    colours = {2: OUTER, 1: INNER, 0: CENTRE}
    for distance, points in blades(**shape):
        draw.polygon([(x + px * size, y + py * size) for px, py in points], fill=colours[distance])


LARGE = dict(left=0.17, right=0.83, top=0.245, slope=0.85, thick=0.33, gap=0.26, lift=0.09)


def app_icon(size: int, *, tile: bool = True) -> Image.Image:
    """A small icon gets a larger V on whole pixels, so the slats stay crisp."""
    canvas = size * SCALE
    image = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if tile:
        draw.rounded_rectangle((0, 0, canvas - 1, canvas - 1), radius=canvas * 0.225, fill=INK)
    if size <= 24:
        slat = 2 if size < 24 else 3
        width = slat * 5 + 4
        left = (size - width) // 2
        # Pitch and gap in whole pixels: slat, one pixel of ink, slat.
        draw_mark(
            draw, 0, 0, canvas,
            left=left / size, right=(left + width) / size, top=0.17, slope=0.74, thick=0.41,
            gap=1 / (slat + 1), lift=0.07,
        )
    else:
        draw_mark(draw, 0, 0, canvas, **LARGE)
    return image.resize((size, size), Image.BOX)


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
    big = Image.new("RGB", (width * 4, height * 4), INK)
    draw = ImageDraw.Draw(big)
    w, h = big.size
    # The mark, larger than the panel, so its blades run off both sides.
    size = w * 1.36
    draw_mark(draw, (w - size) / 2, h * 0.5 - size * 0.56, size, **{**LARGE, "left": 0.09, "right": 0.91})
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
