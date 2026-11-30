# MarineNet web demo

A FastAPI back end loads the final checkpoint once and runs detection and
segmentation in one forward pass. `/predict` returns every detection as JSON
and the class map as a PNG, and the front end draws the layers itself.

```
webapp/
  backend/
    runtime.py             model loading, preprocessing, decoding (all from src/)
    app.py                 FastAPI: create_app(runtime), POST /predict, GET /health
    check_consistency.py   /predict vs. src.engine.evaluate on the same images
    requirements.txt
    requirements-dev.txt   pytest, httpx (tests need no torch)
    tests/                 API tests with a fake runtime
  frontend/                Vite + React + TypeScript
```

## Files the back end needs

The paths below are relative to `MARINENET_ROOT`, the MarineNet project folder
set in `webapp/backend/.env`.

| Path | Why |
|---|---|
| `src/` | The model code. It must be the version that trained the run, because older copies don't know its config fields. |
| The checkpoint named by `CHECKPOINT` (for example `outputs/<run>/checkpoints/best.pth`) | The weights. They are loaded read-only. |
| `config_snapshot.json` in that run folder (or `RUN_CONFIG`) | Gives `stub_vit` and the annotation file paths. It is also the fallback config if the checkpoint has no `cfg`. |
| The val annotation JSON named in that snapshot (`data.files.val`) | Class names, in annotation-file order. If it is missing, the back end uses `src.config.JODD_CLASSES` and prints a warning. |
| DINOv2 hub code | `build_model` calls `torch.hub.load("facebookresearch/dinov2", ...)` even with `pretrained=False`. The first start therefore needs internet, or a copy of `~/.cache/torch/hub/facebookresearch_dinov2_main`. |

If the checkpoint is missing, the back end stops with a message that gives the
path it expected.

## Back end

All settings come from `webapp/backend/.env` (copy `.env.example`), or from
real environment variables, which take precedence. Set `MARINENET_ENV` to load
a different file. The file is git-ignored, so each machine keeps its own.

```bash
cd webapp/backend
cp .env.example .env           # then edit it
python serve.py                # uses HOST and PORT from .env
```

`python -m uvicorn app:app --host <host> --port <port>` also works; it reads the
same `.env`.

`app.py` exposes `create_app(runtime)`, which builds all routes, CORS and the
upload limits around any object with `predict(bytes, suffix)`, `class_names`,
`background_index`, `device` and `ckpt_path`. Importing `app.py` does not import
torch. The real `MarineNetRuntime` is created only when `app.app` is first read,
which is what `uvicorn app:app` and `serve.py` do.

On start-up the back end prints the checkpoint, the device, where the class
names came from, and anything it turned off (gradient checkpointing, stochastic
depth).

### Switching DEVICE

Inference runs on the CPU unless `DEVICE=cuda` is set in `.env`. Any other
value is rejected. With `DEVICE=cuda` it refuses to start if
CUDA isn't available. Leave it on `cpu` while training jobs are using the GPU.

### Settings (`webapp/backend/.env`)

| Variable | Required | Default |
|---|---|---|
| `MARINENET_ROOT` | yes | none: the MarineNet project folder that contains `src/` |
| `CHECKPOINT` | yes | none: relative to `MARINENET_ROOT` or absolute |
| `RUN_CONFIG` | no | `<run dir>/config_snapshot.json` |
| `ANN_FILE` | no | the snapshot's val annotation file (only used for class names) |
| `DEVICE` | no | `cpu` (`cuda` to use the GPU) |
| `HOST`, `PORT` | no | `127.0.0.1`, `8000` (used by `serve.py`) |
| `CORS_ORIGINS` | for browsers | none: comma-separated site origins allowed to call the API. Empty means no browser site can. |
| `MAX_UPLOAD_MB` | no | `10` (larger uploads get 413) |
| `API_URL` | no | `http://HOST:PORT` (used by `check_consistency.py`) |

### API

#### `POST /predict`

Multipart form with one field, `file`: a JPG or PNG up to `MAX_UPLOAD_MB`.

```bash
curl -F "file=@some_image.jpg" http://127.0.0.1:8000/predict
```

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

| Field | Meaning |
|---|---|
| `image` | Size of the uploaded image in pixels. |
| `classes` | The 20 class names. A class index is a position in this list. |
| `detections` | Every decoded detection (after NMS with the checkpoint's `score_thr`, `nms_iou`, `max_dets`), sorted by score, highest first. `box` is `[x0, y0, x1, y1]` in original pixels, 1 decimal. `score` has 4 decimals. The client applies its own display threshold. |
| `segmentation.class_map_png` | Base64 of an 8-bit single-channel PNG at the original image size. Each pixel is a class index `0..19`. Background and ignore pixels are both `255`. `null` when the segmentation head is off. |
| `segmentation.pixel_share` | Classes with at least one pixel, as a percent of all pixels (2 decimals), largest first. Background is left out. Empty when the segmentation head is off. |
| `timing_ms` | `forward` is the network only. `total` is the whole request. |
| `model` | Checkpoint file name (never a path) and device. |

Errors are `{"detail": "..."}`:

| Status | When | Detail |
|---|---|---|
| 400 | The image cannot be decoded. | The decoder's message. |
| 413 | The body is larger than `MAX_UPLOAD_MB`. | `The image is larger than 10 MB.` |
| 415 | Neither the extension nor the content type is JPG or PNG. | `Upload a JPG or PNG image.` |

At most `MAX_UPLOAD_MB` + 1 byte of the file is read. A request whose
`Content-Length` already exceeds the limit is refused before the body is parsed.

Adding `?debug=true` also returns a `debug` object: every decoded detection at
full precision (`detections`, with `label`, `score`, `box`), `net_hw`, and the
class map in the network frame (`class_map_net_png`). `check_consistency.py`
uses it.

#### `GET /health`

```json
{"ok": true, "device": "cuda", "checkpoint": "best.pth", "classes": ["...20 names"]}
```

### Tests

The tests use a fake runtime, so they need no torch and no checkpoint. From the
project root, in a fresh environment:

```bash
pip install fastapi uvicorn python-multipart numpy opencv-python-headless python-dotenv
pip install -r webapp/backend/requirements-dev.txt
pytest webapp/backend/tests
```

## Front end

```bash
cd webapp/frontend
cp .env.example .env
npm install
npm run dev
```

`webapp/frontend/.env` (git-ignored):

| Variable | Default |
|---|---|
| `VITE_API_URL` | none: the backend URL. Without it, Predict shows that no model server is configured. |
| `VITE_MAX_UPLOAD_MB` | `10`: keep it equal to the backend's `MAX_UPLOAD_MB` |
| `VITE_BASE` | `/` (only change it if the site is served from a sub-path) |
| `DEV_PORT` | `5173` |

`VITE_*` values are built into the public bundle, so never put secrets in them.

## Consistency check

This runs the project's own `src.engine.evaluate.evaluate`, unmodified, on the
given images (CPU, val loader, batch size 1). It compares the boxes, scores,
labels and class map with `/predict?debug=true`. The back end must be running.

```bash
cd webapp/backend
../../.venv/bin/python check_consistency.py \
  --ann  <root>/dataset/jodd/test/annotations/<test ann>.json \
  --img-dir <root>/dataset/jodd/test/images \
  --images <root>/dataset/jodd/test/images/A.jpg <root>/dataset/jodd/test/images/B.jpg
```

## How it maps to the project code

- **Model**: the checkpoint's `cfg` goes through `Config(**ck["cfg"])`, then
  `build_model(cfg, pretrained=False, stub_vit=...)`, then `load_state_dict`,
  then `.eval()`. These are the same steps as `src.main.cmd_evaluate`. Before
  the build, any config flag for gradient checkpointing or drop-path is forced
  off. Neither changes the weight layout.
- **Preprocessing**: the uploaded file goes through
  `src.data.coco_dataset.CocoDetSegDataset` with `train=False`, using a
  one-image temporary COCO file. Validation images take the same path:
  `cv2.imread`, BGR to RGB, resize to 640×480 with `INTER_LINEAR`, divide
  by 255.
- **Decoding**: `decode_detections` and `decode_semantic` from
  `src.models.decode` use the checkpoint's `score_thr`, `nms_iou` and
  `max_dets`. Boxes are scaled by `orig / 640` and `orig / 480`, as
  `evaluate()` does. The class map is resized to the original size with
  nearest-neighbour interpolation.
- **Overlay**: the back end draws nothing. The front end draws boxes and the
  class map from the raw outputs above.
