# 03 · Curated data export

Branch `spec/03-curated-data`, based on `spec/01-foundation`. Adds a script that picks about 20 JODD-Seg **test** photos and writes them, with their ground truth, as static files for the frontend. Predictions are **not** exported: the site always runs the model live.

## Source data

The MarineNet project sits next to this repo: `../MarineNet/MarineNet/dataset/jodd/test/` with `images/` and `annotations/seg_coco.json` (2440 images, 4543 annotations, 20 categories with ids 1..20 in `JODD_CLASSES` order). In this file the numeric fields are **strings**: `bbox` is `"[x, y, w, h]"`, `area` is `"16589"`, `segmentation` is a stringified RLE dict (`"{'size': [h, w], 'counts': '...'}"`) or a polygon list. Parse them with `ast.literal_eval` and decode masks with `pycocotools.mask`. RLE `counts` may be a compressed string or an uncompressed list. Some masks are smaller than the image; resize them with nearest-neighbour.

## `scripts/export_curated.py`

```
python scripts/export_curated.py --root ../MarineNet/MarineNet [--count 20] [--seed 7] [--ids ID ...] [--out webapp/frontend/public/data/curated]
```

- `--ann` defaults to `<root>/dataset/jodd/test/annotations/seg_coco.json`, `--images` to `<root>/dataset/jodd/test/images`.
- **Selection** (when `--ids` is not given), deterministic for a seed:
  1. Greedy cover: repeatedly take the image that adds the most uncovered classes (ignore `machine` when counting), preferring 2–6 annotations per image, until every class that exists in the test split is covered or no image adds a class.
  2. Fill up to `--count` with **hard cases**: at least 3 images that have ≥ 6 annotations, or an annotation under 0.5 % of the image area. Then add any images with ≥ 2 classes.
  3. Print a coverage table (class → number of chosen images) and the chosen ids, so the author can approve or pass `--ids`.
- Per image, write:
  - `<id>.jpg`: the original photo, re-encoded only if it is not already a JPEG (keep quality ≥ 90). Keep the original size.
  - `<id>_gt.png`: 8-bit single-channel class map at the original size. Value = class index `0..19`, background = 255. Paint larger annotations first so small ones stay on top.
- `manifest.json`:

```json
{
  "version": 1,
  "source": "JODD-Seg test split",
  "classes": ["machine", "..."],
  "images": [
    {"id": "2K0263OUTUM1016_240", "file": "2K0263OUTUM1016_240.jpg", "gt_map": "2K0263OUTUM1016_240_gt.png",
     "width": 480, "height": 360,
     "gt_boxes": [{"label": 1, "box": [x0, y0, x1, y1]}]}
  ]
}
```

`label` is 0-based (category id − 1). Boxes are `[x0, y0, x1, y1]` in original pixels, rounded to 1 decimal. Order the images by the selection order.

- Script dependencies: `numpy`, `opencv-python` (or `pillow`), `pycocotools`. Put them in `scripts/requirements.txt`. The script must not import anything from the MarineNet `src/` package.

## Run it

Run the script once and commit the output (`webapp/frontend/public/data/curated/`). Keep the total under 8 MB. If it is over, lower `--count` and say so in the PR. Put the coverage table in the PR description.

## Frontend helper (`webapp/frontend/src/lib/curated.ts`)

- Types `CuratedManifest`, `CuratedImage`, `GtBox`.
- `loadManifest(): Promise<CuratedManifest>` fetches `${import.meta.env.BASE_URL}data/curated/manifest.json` once (memoized).
- `curatedUrl(file: string): string` resolves a file under the base URL.
- A unit test that validates the committed `manifest.json`: version 1, 20 classes that equal `CLASSES` from `lib/classes.ts`, every file referenced exists in `public/data/curated`, boxes inside the image.

## Acceptance criteria

1. The script runs end to end on the real test split and is deterministic: two runs with the same seed give identical files.
2. Every class present in the test split appears in at least one chosen image, or the PR explains why not.
3. GT PNGs decode to the image size with values only in `{0..19, 255}`.
4. `npm run test` includes and passes the manifest test.
5. Output is under 8 MB.
