# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely==2.2.0"]
# ///
"""Regenerate the globe's bundled map with uv run scripts/generate-globe-geography.py."""

import json
from pathlib import Path
from urllib.request import urlopen

from shapely.geometry import shape

SOURCE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson"
OUT = Path(__file__).resolve().parents[1] / "src/globe/geography.json"


def geometries(layer):
    with urlopen(f"{SOURCE}/ne_50m_{layer}.geojson", timeout=40) as response:
        return [shape(feature["geometry"]) for feature in json.load(response)["features"]]


def outlines(geometries):
    paths = []
    for geometry in geometries:
        lines = [geometry] if geometry.geom_type in {"LineString", "LinearRing"} else geometry.geoms
        for line in lines:
            simplified = line.simplify(0.075)
            coordinates = [round(value * 100) for point in simplified.coords for value in point]
            if len(coordinates) >= 4:
                paths.append(coordinates)
    return paths


def main():
    lakes = [geometry for geometry in geometries("lakes") if geometry.area >= 0.20]
    lake_polygons = [polygon for geometry in lakes for polygon in (
        [geometry] if geometry.geom_type == "Polygon" else geometry.geoms
    )]
    layers = {
        "coastlines": outlines(geometries("coastline")),
        "borders": outlines(geometries("admin_0_boundary_lines_land")),
        "lakeShorelines": outlines(polygon.exterior for polygon in lake_polygons),
    }
    source = ("Natural Earth v5.1.2, 1:50m coastline, lakes and Admin 0 land borders "
              "(public domain, default de facto boundaries). Longitude and latitude in hundredths of a degree.")
    lines = ["{", f'  "source": {json.dumps(source)},']
    for index, (name, paths) in enumerate(layers.items()):
        lines.append(f'  "{name}": [')
        lines.append(",\n".join("    " + json.dumps(path, separators=(",", ":")) for path in paths))
        lines.append("  ]," if index + 1 < len(layers) else "  ]")
    OUT.write_text("\n".join([*lines, "}", ""]))


if __name__ == "__main__":
    main()
