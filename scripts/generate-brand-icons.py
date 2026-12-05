"""Regenerate the Stan Connect icons with python3 scripts/generate-brand-icons.py.

Needs resvg and ImageMagick (brew install resvg imagemagick).

The link is drawn to the measurements of Stan's own app icon, so the two look like one family
on a home screen. On a 1024px canvas the white $ there is a 70px round-capped stroke, its curves
have a 120px centre-line radius, its diagonals run at 3:4, neighbouring strokes sit 41px apart,
and it floats over a violet-to-blue gradient on a soft shadow. This script reuses each of those.
"""

import math
import subprocess
import tempfile
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "assets"

STROKE = 70
RADIUS = 120
GAP = 41
# Each link reaches the middle of the other, where it sits furthest from the other's stroke.
OVERLAP = RADIUS / 2
LENGTH = 100
# The $ sign's 3:4 diagonal, standing up to rise to the right like a link.
DIRECTION = (3 / 5, -4 / 5)
CENTER = (512, 502)

# Fitted to Stan's 1024px App Store icon, which these reproduce to within 2 levels per channel.
GRADIENT = '<linearGradient id="bg" gradientUnits="userSpaceOnUse" x1="274" y1="-15" x2="739" y2="1015"{transform}><stop offset="0" stop-color="#6D55FF"/><stop offset="1" stop-color="#3E69FF"/></linearGradient>'
SHADOW = '<filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur in="SourceAlpha" stdDeviation="40"/><feOffset dy="100"/><feComponentTransfer><feFuncA type="linear" slope="0.14"/></feComponentTransfer></filter>'


def link_paths():
    ax, ay = DIRECTION
    px, py = -ay, ax

    def point(u, v):
        return f"{CENTER[0] + u * ax + v * px:.2f} {CENTER[1] + u * ay + v * py:.2f}"

    # The open end of each link stops one $-sized gap short of the other link's curve.
    stub = OVERLAP - math.sqrt((RADIUS + STROKE + GAP) ** 2 - RADIUS**2)
    far = OVERLAP + LENGTH
    paths = []
    for side in (1, -1):
        def p(u, v):
            return point(side * u, side * v)

        paths.append(
            f"M{p(stub, -RADIUS)} L{p(-far, -RADIUS)} A{RADIUS} {RADIUS} 0 0 0 {p(-far, RADIUS)} "
            f"L{p(-OVERLAP, RADIUS)} A{RADIUS} {RADIUS} 0 0 0 {p(RADIUS - OVERLAP, 0)}"
        )
    return paths


def svg(*, scale=1.0, background=None, shadow=True, color="#FFFFFF"):
    """Draw the design at scale about the centre. A color of None leaves out the link."""
    transform = f"translate(512 512) scale({scale:.6f}) translate(-512 -512)"
    defs = [GRADIENT.format(transform=f' gradientTransform="{transform}"'), SHADOW]
    body = []
    if background == "square":
        body.append('<rect width="1024" height="1024" fill="url(#bg)"/>')
    elif background == "circle":
        defs.append(f'<clipPath id="circle"><circle cx="512" cy="512" r="{512 * scale:.2f}"/></clipPath>')
        body.append(f'<circle cx="512" cy="512" r="{512 * scale:.2f}" fill="url(#bg)"/>')

    if color is None:
        return _document(defs, body)

    paths = "".join(f'<path d="{d}"/>' for d in link_paths())
    glyph = f'<g fill="none" stroke="{color}" stroke-width="{STROKE}" stroke-linecap="round" stroke-linejoin="round"{{filter}}>{paths}</g>'
    content = (glyph.format(filter=' filter="url(#shadow)"') if shadow else "") + glyph.format(filter="")
    content = f'<g transform="{transform}">{content}</g>'
    if background == "circle":
        content = f'<g clip-path="url(#circle)">{content}</g>'
    body.append(content)
    return _document(defs, body)


def _document(defs, body):
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">'
        f'<defs>{"".join(defs)}</defs>{"".join(body)}</svg>\n'
    )


def render(source, name, size=1024, opaque=False):
    out = ASSETS / name
    with tempfile.NamedTemporaryFile("w", suffix=".svg") as file:
        file.write(source)
        file.flush()
        subprocess.run(["resvg", "-w", str(size), "-h", str(size), file.name, str(out)], check=True)
    # The App Store rejects app icons with an alpha channel.
    alpha = ["-alpha", "off"] if opaque else []
    subprocess.run(["magick", str(out), *alpha, "-strip", str(out)], check=True)


# Android shows the middle 72dp of a 108dp adaptive icon, so its layers draw the design at 2/3.
ADAPTIVE = 72 / 108

icon = svg(background="square")
(ASSETS / "stan-connect-icon.svg").write_text(icon)
render(icon, "icon.png", opaque=True)
render(svg(background="circle"), "stan-connect-mark.png", size=256)
render(svg(background="circle", scale=616 / 1024), "splash-icon.png")
render(svg(scale=ADAPTIVE), "android-icon-foreground.png")
render(svg(background="square", scale=ADAPTIVE, color=None), "android-icon-background.png")
render(svg(scale=ADAPTIVE, shadow=False, color="#000000"), "android-icon-monochrome.png")
