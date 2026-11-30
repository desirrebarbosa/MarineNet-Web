"""FastAPI app: POST /predict returns raw detections and the class map.

    uvicorn app:app --port 8000        (from webapp/backend)

`create_app(runtime)` builds the app around any object that offers
`predict(bytes, suffix)`, `class_names`, `background_index`, `device` and
`ckpt_path`. Importing this module does not import torch: the real
`MarineNetRuntime` is only built when `app.app` is first read (which is what
`uvicorn app:app` does).
"""
import base64
import os
import time
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

ALLOWED_SUFFIXES = (".jpg", ".jpeg", ".png")
ALLOWED_TYPES = {"image/jpeg": ".jpg", "image/jpg": ".jpg", "image/png": ".png"}
IGNORE_VALUE = 255          # written for background and ignore pixels
# multipart framing adds a little on top of the file itself
MULTIPART_SLACK = 64 * 1024
DEFAULT_CORS = "http://localhost:5173,http://127.0.0.1:5173"


def _b64_png(arr):
    ok, png = cv2.imencode(".png", arr)
    if not ok:                                      # pragma: no cover
        raise RuntimeError("PNG encoding failed")
    return base64.b64encode(png.tobytes()).decode("ascii")


def create_app(runtime) -> FastAPI:
    rt = runtime
    max_mb = float(os.environ.get("MAX_UPLOAD_MB", "10"))
    max_bytes = int(max_mb * 1024 * 1024)
    too_big = f"The image is larger than {max_mb:g} MB."

    app = FastAPI(title="MarineNet API")

    # Added before CORS so the CORS layer wraps it and 413s carry CORS headers.
    @app.middleware("http")
    async def reject_huge_bodies(request: Request, call_next):
        if request.method == "POST" and request.url.path == "/predict":
            try:
                declared = int(request.headers.get("content-length", ""))
            except ValueError:
                declared = None
            if declared is not None and declared > max_bytes + MULTIPART_SLACK:
                return JSONResponse({"detail": too_big}, status_code=413)
        return await call_next(request)

    origins = [o.strip() for o in
               os.environ.get("CORS_ORIGINS", DEFAULT_CORS).split(",") if o.strip()]
    app.add_middleware(CORSMiddleware, allow_origins=origins,
                       allow_methods=["GET", "POST"], allow_headers=["*"])

    @app.get("/health")
    def health():
        return {"ok": True, "device": str(rt.device),
                "checkpoint": Path(str(rt.ckpt_path)).name,
                "classes": list(rt.class_names)}

    @app.post("/predict")
    async def predict(file: UploadFile = File(...), debug: bool = False):
        t0 = time.perf_counter()
        suffix = Path(file.filename or "").suffix.lower()
        ctype = (file.content_type or "").split(";")[0].strip().lower()
        if suffix not in ALLOWED_SUFFIXES:
            if ctype not in ALLOWED_TYPES:
                raise HTTPException(415, "Upload a JPG or PNG image.")
            suffix = ALLOWED_TYPES[ctype]

        data = await file.read(max_bytes + 1)       # never more than limit + 1
        if len(data) > max_bytes:
            raise HTTPException(413, too_big)

        try:
            r = await run_in_threadpool(rt.predict, data, suffix)
        except ValueError as e:
            raise HTTPException(400, str(e))

        names = list(rt.class_names)
        dets = sorted(r["detections"], key=lambda d: -d["score"])
        h0, w0 = r["orig_hw"]

        segmentation = {"class_map_png": None, "pixel_share": []}
        if r["sem_orig"] is not None:
            sem = np.asarray(r["sem_orig"], dtype=np.uint8)
            bg = rt.background_index
            class_map = np.where(sem < bg, sem, IGNORE_VALUE).astype(np.uint8)
            counts = np.bincount(class_map.ravel(), minlength=256)[:bg]
            total = class_map.size
            order = sorted((int(i) for i in np.nonzero(counts)[0]),
                           key=lambda i: (-counts[i], i))
            segmentation = {
                "class_map_png": _b64_png(class_map),
                "pixel_share": [
                    {"label": i, "class": names[i],
                     "percent": round(100.0 * float(counts[i]) / total, 2)}
                    for i in order],
            }

        resp = {
            "image": {"width": int(w0), "height": int(h0)},
            "classes": names,
            "detections": [
                {"label": int(d["label"]), "class": names[d["label"]],
                 "score": round(float(d["score"]), 4),
                 "box": [round(float(v), 1) for v in d["box"]]}
                for d in dets],
            "segmentation": segmentation,
            "timing_ms": {
                "forward": round(float(r["forward_ms"]), 1),
                "total": round((time.perf_counter() - t0) * 1000, 1)},
            "model": {"checkpoint": Path(str(rt.ckpt_path)).name,
                      "device": str(rt.device)},
        }
        if debug:   # full-precision outputs, used by check_consistency.py
            resp["debug"] = {
                "detections": r["detections"],
                "net_hw": list(r["net_hw"]),
                "class_map_net_png": (_b64_png(r["sem_net"])
                                      if r["sem_net"] is not None else None),
            }
        return resp

    return app


_app = None


def _build() -> FastAPI:
    """Load the real model (imports torch) and wrap it in the app."""
    from runtime import MarineNetRuntime
    runtime = MarineNetRuntime()
    print(runtime.describe(), flush=True)
    return create_app(runtime)


def __getattr__(name):
    # `uvicorn app:app` reads `app.app`; build it on first access only.
    global _app
    if name == "app":
        if _app is None:
            _app = _build()
        return _app
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
