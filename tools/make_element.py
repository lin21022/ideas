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

Not sure where the openings are? Add --preview first. It writes
<name>-preview.png with every open line end numbered in red (with its x,y),
the fill area tinted, and prints suggested --close values to copy.

Examples
  python tools/make_element.py collar.png assets/design/collar/test --preview
  python tools/make_element.py collar.png assets/design/collar/mandarin --close 283,502,452,498
  python tools/make_element.py sleeve.png assets/design/sleeve/long --close 265,241,276,366 --close 466,244,454,372
  python tools/make_element.py skirt.png  assets/design/skirt/ruffle --shaded

Requires: pip install pillow numpy opencv-python scipy scikit-image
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
    ap.add_argument("--preview", action="store_true", help="also write <out>-preview.png showing open ends and the fill")
    ap.add_argument("--max-gap", type=int, default=260, help="largest opening (px) --preview will suggest")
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

    if a.preview:
        make_preview(img, alpha, filled, a)


def find_open_ends(alpha, shaded):
    """Return the open line ends as (x, y), ignoring tiny specks."""
    from skimage.morphology import skeletonize
    strokes = (alpha > (20 if shaded else 60)).astype(np.uint8)
    strokes = cv2.dilate(strokes, np.ones((3, 3), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(strokes)
    keep = np.zeros_like(strokes, dtype=bool)
    for i in range(1, n):
        if stats[i][4] >= 60:                     # skip dust smaller than 60 px
            keep |= lab == i
    sk = skeletonize(keep)
    nb = cv2.filter2D(sk.astype(np.uint8), -1, np.ones((3, 3)), borderType=cv2.BORDER_CONSTANT)
    ys, xs = np.where(sk & (nb == 2))             # a skeleton pixel with one neighbour = line end
    pts = sorted(zip(xs.tolist(), ys.tolist()), key=lambda p: (p[1], p[0]))
    # merge ends closer than 6 px (they are the same end)
    out = []
    for p in pts:
        if all(abs(p[0] - q[0]) + abs(p[1] - q[1]) > 6 for q in out):
            out.append(p)
    return out


def crosses_strokes(strokes, p, q):
    """True if the straight line p→q runs over other lines for a noticeable part."""
    n = max(abs(q[0] - p[0]), abs(q[1] - p[1]), 1)
    hits = 0
    for t in np.linspace(0.12, 0.88, max(8, n)):          # skip both ends (they touch lines)
        x, y = int(round(p[0] + (q[0] - p[0]) * t)), int(round(p[1] + (q[1] - p[1]) * t))
        if strokes[y, x]:
            hits += 1
    return hits > max(2, 0.08 * max(8, n))


def suggest_closes(alpha, ends, a):
    f = 2
    small = cv2.resize(((alpha > (20 if a.shaded else 60)) * 255).astype(np.uint8),
                       (alpha.shape[1] // f, alpha.shape[0] // f), interpolation=cv2.INTER_AREA)
    k = max(1, a.dilate // f + 1)
    base = cv2.dilate((small > 40).astype(np.uint8) * 255, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    for seg in a.close:
        x1, y1, x2, y2 = (int(v) // f for v in seg.split(","))
        cv2.line(base, (x1, y1), (x2, y2), 255, k)
    area = lambda m: int(binary_fill_holes(m > 0).sum())
    strokes_small = small > 40
    max_gap = a.max_gap
    cur, used, picks = area(base), set(), []
    min_gain = 1500 // (f * f)            # ignore pairs that add almost nothing
    for _ in range(8):
        best = None
        for i in range(len(ends)):
            for j in range(i + 1, len(ends)):
                if i in used or j in used:
                    continue
                (x1, y1), (x2, y2) = ends[i], ends[j]
                if (x1 - x2) ** 2 + (y1 - y2) ** 2 > max_gap ** 2:
                    continue                  # too far apart to be one opening
                if crosses_strokes(strokes_small, (x1 // f, y1 // f), (x2 // f, y2 // f)):
                    continue                  # the line would cut through the drawing
                t = base.copy()
                cv2.line(t, (x1 // f, y1 // f), (x2 // f, y2 // f), 255, k)
                gain = area(t) - cur
                if gain > min_gain and (best is None or gain > best[0]):
                    best = (gain, i, j, t)
        if not best:
            break
        gain, i, j, base = best
        cur += gain
        used |= {i, j}
        picks.append((i, j))
    return picks


def make_preview(img, alpha, filled, a):
    from PIL import ImageDraw
    ends = find_open_ends(alpha, a.shaded)
    h, w = alpha.shape
    pv = Image.new("RGBA", (w, h), (255, 255, 255, 255))
    tint = np.zeros((h, w, 4), np.uint8)
    tint[..., 0], tint[..., 1], tint[..., 2] = 240, 120, 120
    tint[..., 3] = filled.astype(np.uint8) * 110
    pv.alpha_composite(Image.fromarray(tint))
    pv.alpha_composite(Image.fromarray(img))
    d = ImageDraw.Draw(pv)
    for seg in a.close:                            # closes you already gave, in blue
        x1, y1, x2, y2 = map(int, seg.split(","))
        d.line([(x1, y1), (x2, y2)], fill=(30, 110, 255, 255), width=3)
    for i, (x, y) in enumerate(ends, 1):
        d.ellipse([x - 9, y - 9, x + 9, y + 9], outline=(220, 0, 0, 255), width=3)
        d.text((x + 12, y - 8), f"#{i} ({x},{y})", fill=(200, 0, 0, 255))
    # crop to the drawing so it is easy to read
    ys, xs = np.where(alpha > 20)
    box = (max(xs.min() - 60, 0), max(ys.min() - 40, 0), min(xs.max() + 160, w), min(ys.max() + 40, h))
    pv.crop(box).convert("RGB").save(a.out + "-preview.png")

    print("\nOpen line ends (x,y):")
    for i, (x, y) in enumerate(ends, 1):
        print(f"  #{i}: {x},{y}")
    # Suggest gaps: try closing every pair of ends and keep the pairs that
    # fill a large new area (greedy, biggest gain first). Done at half size.
    sugg = suggest_closes(alpha, ends, a)
    if sugg:
        print("\nSuggested openings (closing these fills the most area). Check them on the preview:")
        for i, j in sugg:
            (x1, y1), (x2, y2) = ends[i], ends[j]
            print(f"  #{i+1} <-> #{j+1}   --close {x1},{y1},{x2},{y2}")
        print("\nAll together:\n  " + " ".join(
            f"--close {ends[i][0]},{ends[i][1]},{ends[j][0]},{ends[j][1]}" for i, j in sugg))
    print("\nPreview:", a.out + "-preview.png")
    print("Ends that sit inside the shape (fold or style lines) do not need closing.")


if __name__ == "__main__":
    main()
