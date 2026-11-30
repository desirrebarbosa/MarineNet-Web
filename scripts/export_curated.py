#!/usr/bin/env python
"""Export a small curated set of JODD-Seg test photos with ground truth for the site.

Usage:
    python scripts/export_curated.py --root ../MarineNet/MarineNet [--count 20] [--seed 7]
        [--ids ID ...] [--out webapp/frontend/public/data/curated]

Writes <id>.jpg, <id>_gt.png (class index 0..19, background 255) and manifest.json.
Predictions are not exported: the site always runs the model live.
Depends only on numpy, opencv-python and pycocotools.
"""
from __future__ import annotations

import argparse
import ast
import json
import random
import shutil
import sys
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import numpy as np
from pycocotools import mask as mask_utils

BACKGROUND = 255
MACHINE_ID = 1  # category id of "machine"
SMALL_FRAC = 0.005  # an annotation under 0.5 % of the image area counts as hard
MANY_ANNS = 6  # an image with at least this many annotations counts as hard
MIN_HARD = 3
JPEG_QUALITY = 92


def lit(value):
    """Numeric/segmentation fields may be strings holding Python literals."""
    if isinstance(value, str):
        return ast.literal_eval(value)
    return value


def decode_mask(seg, height: int, width: int) -> np.ndarray | None:
    """Return a uint8 {0,1} mask of shape (height, width), or None if empty/unusable."""
    seg = lit(seg)
    if not seg:
        return None
    if isinstance(seg, dict):
        size = seg.get("size")
        counts = seg["counts"]
        mh, mw = int(size[0]), int(size[1])
        if isinstance(counts, str):
            rle = {"size": [mh, mw], "counts": counts.encode("ascii")}
        elif isinstance(counts, (bytes, bytearray)):
            rle = {"size": [mh, mw], "counts": bytes(counts)}
        else:  # uncompressed list of run lengths
            rle = mask_utils.frPyObjects({"size": [mh, mw], "counts": list(counts)}, mh, mw)
        m = mask_utils.decode(rle)
        if m.ndim == 3:
            m = m.max(axis=2)
    else:  # polygon list(s) in image coordinates
        polys = [p for p in seg if len(p) >= 6]
        if not polys:
            return None
        rles = mask_utils.frPyObjects(polys, height, width)
        m = mask_utils.decode(mask_utils.merge(rles))
    m = np.ascontiguousarray(m, dtype=np.uint8)
    if m.shape != (height, width):
        m = cv2.resize(m, (width, height), interpolation=cv2.INTER_NEAREST)
    return m


def load_annotations(ann_path: Path):
    data = json.loads(ann_path.read_text(encoding="utf-8"))
    cats = sorted(data["categories"], key=lambda c: int(c["id"]))
    classes = [c["name"] for c in cats]
    images = {int(i["id"]): i for i in data["images"]}
    per_image: dict[int, list[dict]] = defaultdict(list)
    for a in data["annotations"]:
        bbox = [float(v) for v in lit(a["bbox"])]
        # some source rows are degenerate (empty segmentation, area 0, whole-image box); skip them
        if not lit(a["segmentation"]) and float(lit(a["area"] or 0)) <= 0:
            continue
        per_image[int(a["image_id"])].append(
            {
                "cat": int(lit(a["category_id"])),
                "bbox": bbox,
                "area": float(lit(a["area"])) if a.get("area") is not None else bbox[2] * bbox[3],
                "seg": a.get("segmentation"),
            }
        )
    return classes, images, per_image


def stem(info: dict) -> str:
    return Path(info["file_name"]).stem


def is_hard(info: dict, anns: list[dict]) -> bool:
    if len(anns) >= MANY_ANNS:
        return True
    img_area = float(info["width"]) * float(info["height"])
    return any(0 < a["area"] < SMALL_FRAC * img_area for a in anns)


def select(images, per_image, count: int, seed: int) -> list[int]:
    rng = random.Random(seed)
    ids = sorted(i for i in per_image if i in images)
    rng.shuffle(ids)  # seeded tie-break; the sorts below are stable
    present = {a["cat"] for i in ids for a in per_image[i]} - {MACHINE_ID}

    def classes_of(i: int) -> set[int]:
        return {a["cat"] for a in per_image[i]} - {MACHINE_ID}

    chosen: list[int] = []
    covered: set[int] = set()

    # 1. greedy class cover, preferring 2-6 annotations
    while covered != present:
        best, best_key = None, None
        for i in ids:
            if i in chosen:
                continue
            gain = len(classes_of(i) - covered)
            if gain == 0:
                continue
            n = len(per_image[i])
            key = (gain, 2 <= n <= 6, -abs(n - 4))
            if best_key is None or key > best_key:
                best, best_key = i, key
        if best is None:
            break
        chosen.append(best)
        covered |= classes_of(best)

    # 2. fill with hard cases (at least MIN_HARD), then multi-class images
    def hard_count() -> int:
        return sum(is_hard(images[i], per_image[i]) for i in chosen)

    hard = [i for i in ids if i not in chosen and is_hard(images[i], per_image[i])]
    hard.sort(key=lambda i: len(per_image[i]) > 14)  # prefer moderately busy over extreme clutter
    for i in hard:
        if len(chosen) >= count or hard_count() >= MIN_HARD:
            break
        chosen.append(i)
    multi = [i for i in ids if i not in chosen and len({a["cat"] for a in per_image[i]}) >= 2]
    multi.sort(key=lambda i: not (2 <= len(per_image[i]) <= 6))
    for i in multi:
        if len(chosen) >= count:
            break
        chosen.append(i)
    # the greedy step ignores machine; make sure it appears if it exists in the split
    has_machine = any(a["cat"] == MACHINE_ID for i in ids for a in per_image[i])
    if has_machine and not any(a["cat"] == MACHINE_ID for i in chosen for a in per_image[i]):
        cand = [i for i in ids if i not in chosen and any(a["cat"] == MACHINE_ID for a in per_image[i])]
        cand.sort(key=lambda i: not (2 <= len(per_image[i]) <= 6))
        if cand:
            if len(chosen) >= count:
                chosen.pop()
            chosen.append(cand[0])
    if len(chosen) > count:
        print(f"warning: class cover needs {len(chosen)} images, more than --count {count}; truncating", file=sys.stderr)
        chosen = chosen[:count]
    return chosen


def build_gt(info: dict, anns: list[dict]) -> np.ndarray:
    h, w = int(info["height"]), int(info["width"])
    out = np.full((h, w), BACKGROUND, dtype=np.uint8)
    # larger first so small annotations stay on top (stable on ties)
    for a in sorted(anns, key=lambda a: -a["area"]):
        m = decode_mask(a["seg"], h, w)
        if m is None:
            continue
        out[m > 0] = a["cat"] - 1
    return out


def write_photo(src: Path, dst: Path) -> tuple[int, int]:
    img = cv2.imread(str(src), cv2.IMREAD_COLOR)
    if img is None:
        raise SystemExit(f"cannot read {src}")
    h, w = img.shape[:2]
    if src.suffix.lower() in (".jpg", ".jpeg"):
        shutil.copyfile(src, dst)  # keep the original bytes
    else:
        cv2.imwrite(str(dst), img, [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
    return w, h


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--root", required=True, help="MarineNet project root (contains dataset/)")
    p.add_argument("--ann", help="seg_coco.json (default: <root>/dataset/jodd/test/annotations/seg_coco.json)")
    p.add_argument("--images", help="images folder (default: <root>/dataset/jodd/test/images)")
    p.add_argument("--count", type=int, default=20)
    p.add_argument("--seed", type=int, default=7)
    p.add_argument("--ids", nargs="+", help="use exactly these image ids (file stem or COCO id)")
    p.add_argument("--out", default="webapp/frontend/public/data/curated")
    args = p.parse_args()

    root = Path(args.root)
    ann_path = Path(args.ann) if args.ann else root / "dataset/jodd/test/annotations/seg_coco.json"
    img_dir = Path(args.images) if args.images else root / "dataset/jodd/test/images"
    out = Path(args.out)

    classes, images, per_image = load_annotations(ann_path)
    by_stem = {stem(info): i for i, info in images.items()}

    if args.ids:
        chosen = []
        for token in args.ids:
            if token in by_stem:
                chosen.append(by_stem[token])
            elif token.isdigit() and int(token) in images:
                chosen.append(int(token))
            else:
                raise SystemExit(f"unknown image id: {token}")
    else:
        chosen = select(images, per_image, args.count, args.seed)

    # coverage table
    present: Counter = Counter()
    for i in per_image:
        for c in {a["cat"] for a in per_image[i]}:
            present[c] += 1
    cover: Counter = Counter()
    for i in chosen:
        for c in {a["cat"] for a in per_image.get(i, [])}:
            cover[c] += 1
    print(f"{'class':<20}{'chosen':>7}{'in test':>9}")
    for idx, name in enumerate(classes, start=1):
        print(f"{name:<20}{cover[idx]:>7}{present[idx]:>9}")
    missing = [classes[c - 1] for c in present if cover[c] == 0]
    if missing:
        print("not covered:", ", ".join(missing))
    ids_out = [stem(images[i]) for i in chosen]
    print(f"\nchosen {len(ids_out)} ids:")
    print(" ".join(ids_out))

    # write files
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*"):
        if old.is_file() and (old.suffix in (".jpg", ".png") or old.name == "manifest.json"):
            old.unlink()
    entries = []
    for i in chosen:
        info = images[i]
        anns = per_image.get(i, [])
        name = stem(info)
        w, h = write_photo(img_dir / info["file_name"], out / f"{name}.jpg")
        info = {**info, "width": w, "height": h}
        gt = build_gt(info, anns)
        if not cv2.imwrite(str(out / f"{name}_gt.png"), gt):
            raise SystemExit(f"cannot write GT for {name}")
        boxes = []
        for a in anns:
            x, y, bw, bh = a["bbox"]
            x0, y0 = max(0.0, x), max(0.0, y)
            x1, y1 = min(float(w), x + bw), min(float(h), y + bh)
            boxes.append({"label": a["cat"] - 1, "box": [round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)]})
        entries.append(
            {
                "id": name,
                "file": f"{name}.jpg",
                "gt_map": f"{name}_gt.png",
                "width": w,
                "height": h,
                "gt_boxes": boxes,
            }
        )
    manifest = {"version": 1, "source": "JODD-Seg test split", "classes": classes, "images": entries}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    total = sum(f.stat().st_size for f in out.iterdir() if f.is_file())
    print(f"\nwrote {len(entries)} images to {out} ({total / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
