"""
Prepare a new fashion-design element for the website.

Every element PNG must be drawn on the same 1053 x 1536 transparent canvas as
assets/design/model.png, so it lines up with the model.

For one element this script writes:
  <name>-lines.png   the dark outline strokes (drawn on top of the colour)
  <name>-mask.png    the area inside the outline (filled with colour/material)
  <name>-shade.png   (only with --shaded) the grey shading, multiplied over the colour
  <name>-thumb.png   a small preview for the picker on the right side

Outline drawings are often open (a bodice is open at the waist, a sleeve at
the armhole). Close those openings with --close x1,y1,x2,y2 (canvas pixels).
Use --seed x,y if a closed area still is not filled (gives a point inside).

Examples
  python tools/make_element.py collar.png assets/design/collar/mandarin --close 283,502,452,498
  python tools/make_element.py sleeve.png assets/design/sleeve/long --close 265,241,276,366 --close 466,244,454,372
  python tools/make_element.py skirt.png  assets/design/skirt/ruffle --shaded

Requires: pip install pillow numpy opencv-python scipy
"""
import argparse
import os

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src", help="element PNG on the 1053x1536 transparent canvas")
    ap.add_argument("out", help="output path prefix, e.g. assets/design/collar/mandarin")
    ap.add_argument("--close", action="append", default=[], help="x1,y1,x2,y2 segment that closes an opening")
    ap.add_argument("--seed", action="append", default=[], help="x,y point inside an area that must be filled")
    ap.add_argument("--dilate", type=int, default=5, help="how much to thicken lines to close small gaps")
    ap.add_argument("--shaded", action="store_true", help="the drawing has grey shading (skirts)")
    a = ap.parse_args()

    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    img = np.array(Image.open(a.src).convert("RGBA"))
    alpha = img[..., 3]
    lum = img[..., :3].astype(np.float32).mean(-1)

    # Dark strokes only.
    stroke = (alpha > 60) & (lum < (110 if a.shaded else 200))
    lines = np.zeros_like(img)
    lines[..., :3] = img[..., :3]
    lines[..., 3] = np.where(stroke, alpha, 0) if a.shaded else alpha
    Image.fromarray(lines).save(a.out + "-lines.png")

    # Fill mask: thicken strokes, draw closing segments, fill enclosed holes.
    base = ((alpha > 20) if a.shaded else (alpha > 60)).astype(np.uint8) * 255
    k = max(1, a.dilate)
    base = cv2.dilate(base, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    for seg in a.close:
        x1, y1, x2, y2 = map(int, seg.split(","))
        cv2.line(base, (x1, y1), (x2, y2), 255, max(3, k))
    filled = binary_fill_holes(base > 0)
    for s in a.seed:
        x, y = map(int, s.split(","))
        ff = (base > 0).astype(np.uint8)
        cv2.floodFill(ff, None, (x, y), 1)
        filled |= ff > 0
    mask = cv2.GaussianBlur(filled.astype(np.uint8) * 255, (3, 3), 0)
    out = np.zeros_like(img)
    out[..., :3] = 255
    out[..., 3] = mask
    Image.fromarray(out).save(a.out + "-mask.png")

    if a.shaded:
        Image.fromarray(img).save(a.out + "-shade.png")

    # Thumbnail: crop to the drawing, white background, 160 px tall.
    ys, xs = np.where(alpha > 20)
    pad = 12
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0),
           min(xs.max() + pad, img.shape[1]), min(ys.max() + pad, img.shape[0]))
    t = Image.new("RGBA", (box[2] - box[0], box[3] - box[1]), (255, 255, 255, 255))
    t.alpha_composite(Image.fromarray(img).crop(box))
    t.thumbnail((160, 160))
    t.convert("RGB").save(a.out + "-thumb.png")
    print("wrote", a.out + "-{lines,mask,thumb}.png", "(+shade)" if a.shaded else "")


if __name__ == "__main__":
    main()
