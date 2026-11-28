# MarineNet web demo

A rough demo with no styling. A FastAPI back end loads the final checkpoint once
and runs detection and segmentation in one forward pass. A Vite + React page
uploads a photo and shows the top-5 results.

```
webapp/
  backend/
    runtime.py             model loading, preprocessing, decoding (all from src/)
    app.py                 FastAPI: POST /predict, GET /health
    check_consistency.py   /predict vs. src.engine.evaluate on the same images
    requirements.txt
  frontend/                Vite + React, no CSS
```

## Files the back end needs

The paths below are relative to the project root. By default that is the
repo root, the folder that contains `webapp/`. Set `MARINENET_ROOT` to use
another folder.

| Path | Why |
|---|---|
| `src/` | The model code. It must be the version that trained the run, because older copies don't know its config fields. |
| `outputs/cp_triple_rgb_grayworld_redcomp_vitrgb_thirdstart_w73_ep50_ann1102_seed0/checkpoints/best.pth` | The weights. They are loaded read-only. |
| `outputs/cp_triple_rgb_grayworld_redcomp_vitrgb_thirdstart_w73_ep50_ann1102_seed0/config_snapshot.json` | Gives `stub_vit` and the annotation file paths. It is also the fallback config if the checkpoint has no `cfg`. |
| The val annotation JSON named in that snapshot (`data.files.val`) | Class names, in annotation-file order. If it is missing, the back end uses `src.config.JODD_CLASSES` and prints a warning. |
| DINOv2 hub code | `build_model` calls `torch.hub.load("facebookresearch/dinov2", ...)` even with `pretrained=False`. The first start therefore needs internet, or a copy of `~/.cache/torch/hub/facebookresearch_dinov2_main`. |

If the checkpoint is missing, the back end stops with a message that gives the
path it expected.

## Back end

The commands use the project's `.venv` at the project root. If that environment
is missing, create one first: `python -m venv .venv`, then
`.venv\Scripts\pip install -r webapp/backend/requirements.txt`.

Windows (PowerShell), from the project root:

```powershell
cd webapp\backend
$env:DEVICE = "cpu"            # default; "cuda" to use the GPU
..\..\.venv\Scripts\python -m uvicorn app:app --host 127.0.0.1 --port 8000
```

Linux / macOS:

```bash
cd webapp/backend
DEVICE=cpu ../../.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8000
```

On start-up the back end prints the checkpoint, the device, where the class
names came from, and anything it turned off (gradient checkpointing, stochastic
depth).

### Switching DEVICE

Inference runs on the CPU unless you set `DEVICE=cuda` before starting the back
end. Any other value is rejected. With `DEVICE=cuda` it refuses to start if
CUDA isn't available. Leave it on `cpu` while training jobs are using the GPU.

### Other environment variables

| Variable | Default |
|---|---|
| `MARINENET_ROOT` | repo root (the parent of `webapp/`) |
| `CHECKPOINT` | `outputs/cp_triple_..._seed0/checkpoints/best.pth`, relative to the root or absolute |
| `RUN_CONFIG` | `<run dir>/config_snapshot.json` |
| `ANN_FILE` | the snapshot's val annotation file (only used for class names) |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` |

### Try it with curl

```bash
curl -F "file=@some_image.jpg" http://127.0.0.1:8000/predict
```

Adding `?debug=true` also returns every decoded box at full precision and the
class map in the network frame. `check_consistency.py` uses these.

## Front end

```bash
cd webapp/frontend
npm install
npm run dev          # http://localhost:5173
```

The page calls `http://localhost:8000` by default. To change that, set
`VITE_API_URL` before `npm run dev`. For example, in PowerShell:
`$env:VITE_API_URL = "http://127.0.0.1:9000"`.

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
- **Overlay**: boxes with a score of at least 0.5 are drawn. Non-background
  pixels are blended at 40% opacity, with one fixed color per class.
