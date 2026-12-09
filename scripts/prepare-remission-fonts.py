"""Mechanical conversion of the existing licensed local webfonts for PDF embedding."""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parents[1] / "assets" / "fonts"
output = root / "admin"
output.mkdir(exist_ok=True)
for source, target, weight in [
    ("plus-jakarta-sans-latin.woff2", "plus-jakarta-400.ttf", 400),
    ("plus-jakarta-sans-latin.woff2", "plus-jakarta-700.ttf", 700),
    ("lora-600-latin.woff2", "lora-600.ttf", 600),
]:
    font = TTFont(root / source)
    if "fvar" in font:
        axes = {axis.axisTag: weight if axis.axisTag == "wght" else axis.defaultValue for axis in font["fvar"].axes}
        font = instantiateVariableFont(font, axes, inplace=True)
    font.flavor = None
    font.save(output / target)
