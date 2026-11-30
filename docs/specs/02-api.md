# 02 · Backend API v2

Branch `spec/02-api`, based on `specs`. Changes `webapp/backend` so that `/predict` returns raw outputs the frontend can draw in layers, and makes the app testable without the model.

`runtime.py` already rebuilds the model the way the training code does. Do not change how it loads, preprocesses or decodes. `MarineNetRuntime.predict(data, suffix)` returns:

- `detections`: list of `{label: int, score: float, box: [x0, y0, x1, y1]}`, in original pixels, after NMS with the checkpoint's `score_thr`, `nms_iou` and `max_dets`.
- `sem_orig`: `uint8` array `(h0, w0)` or `None`. Values `0..19` are classes. `rt.background_index` (= `num_classes`) is background, and 255 is ignore.
- `sem_net`, `bgr`, `forward_ms`, `net_hw`, `orig_hw`.

## App factory

Split `app.py` so tests never import torch:

```python
def create_app(runtime) -> FastAPI: ...       # all routes, CORS, limits; runtime is duck-typed
app = None                                    # module attribute for uvicorn
def _build():                                 # lazy: imports runtime.MarineNetRuntime only here
    ...
```

`uvicorn app:app` must still work. Use a module-level `__getattr__` or a separate `main.py` that does `app = create_app(MarineNetRuntime())`, and update the README commands if the entry point changes. The runtime interface the app needs is `predict(bytes, suffix)`, `class_names`, `background_index`, `device` and `ckpt_path`.

## `POST /predict`

Multipart field `file`. Rules:

- Extension or content type must be JPG/JPEG/PNG, otherwise 415 with `{"detail": "Upload a JPG or PNG image."}`.
- Bodies over 10 MB → 413 `{"detail": "The image is larger than 10 MB."}`. Read at most 10 MB + 1 byte, so a huge body is never fully buffered.
- Undecodable image (`runtime` raises `ValueError`) → 400 with the message.
- Inference runs in a threadpool (`run_in_threadpool`), since the runtime holds a lock.
- Nothing is written to disk except the runtime's own temporary file, which must be deleted.

Response `200`:

```json
{
  "image": {"width": 480, "height": 360},
  "classes": ["machine", "shrimp", "..."],
  "detections": [
    {"label": 5, "class": "fish", "score": 0.912, "box": [12.3, 40.0, 210.7, 155.2]}
  ],
  "segmentation": {
    "class_map_png": "<base64 PNG>",
    "pixel_share": [{"label": 5, "class": "fish", "percent": 12.41}]
  },
  "timing_ms": {"forward": 41.2, "total": 63.8},
  "model": {"checkpoint": "best.pth", "device": "cuda"}
}
```

- `detections`: **all** decoded detections, sorted by score descending. Scores have 4 decimals and boxes 1 decimal. The frontend applies its own display threshold.
- `class_map_png`: 8-bit single-channel PNG at the **original** image size. Pixel = class index `0..19`, and every other value (background, ignore) is written as **255**. `null` when the seg head is off.
- `pixel_share`: classes with at least one pixel, percent of all pixels (2 decimals), sorted descending, background excluded.
- `model.checkpoint` is the file name only, never a full path.
- `?debug=true` adds the existing `debug` object unchanged (`detections` at full precision, `net_hw`, `class_map_net_png`). `check_consistency.py` must keep working without edits, or be updated in this PR.
- The overlay PNG, `top5_detections` and `top5_segmentation` are removed. The frontend draws overlays itself. Remove `PALETTE` and `_overlay`.

## `GET /health`

`{"ok": true, "device": "cuda", "checkpoint": "best.pth", "classes": [...20 names]}`. No full paths.

## CORS and limits

- `CORS_ORIGINS` env, comma-separated. Default `http://localhost:5173,http://127.0.0.1:5173`. Methods: GET, POST.
- Add `MAX_UPLOAD_MB` env (default 10) used by the 413 rule.

## Tests (`webapp/backend/tests/`)

`pytest` + `httpx` (FastAPI `TestClient`) with a `FakeRuntime` that returns fixed detections and a small `sem_orig` containing class pixels, background (`20`) and ignore (`255`). Add `requirements-dev.txt` (`pytest`, `httpx`). Cover:

1. Happy path: shape of the response, sorting, rounding, `class` names.
2. `class_map_png` decodes (use `cv2` or `PIL`) to the original size, values in `{0..19, 255}`, and background/ignore are both 255.
3. `pixel_share` sums to the non-background share and excludes background.
4. 415 for a `.gif`, 413 for an 11 MB body, 400 when the runtime raises `ValueError`.
5. `/health` has no absolute paths.
6. `debug=true` includes the `debug` keys.

The tests must pass with only `fastapi`, `uvicorn`, `python-multipart`, `numpy`, `opencv-python-headless` (or `pillow`), `pytest` and `httpx` installed. No torch.

## Docs

Update `webapp/README.md` for the new response and the `create_app` entry point. Keep the existing sections on files, DEVICE and the consistency check.

## Acceptance criteria

1. `pytest webapp/backend/tests` passes in a fresh venv without torch.
2. `uvicorn app:app` (or the documented entry point) still starts with the real runtime when the checkpoint exists (if no checkpoint is available locally, say so in the PR; do not fake it).
3. Response matches the schema above exactly, and TS types in spec 05 can be written from this document alone.
4. A 10 MB + 1 byte upload is rejected without reading the whole stream into memory.
5. No absolute paths appear in any response.
