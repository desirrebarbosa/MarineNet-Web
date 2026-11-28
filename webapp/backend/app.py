"""FastAPI app: POST /predict -> top-5 detections, top-5 classes by area, overlay.

    uvicorn app:app --port 8000        (from webapp/backend)
"""
import base64
import os
import time
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from runtime import MarineNetRuntime

BOX_MIN_SCORE = 0.5     # boxes drawn on the overlay
SEG_ALPHA = 0.4         # segmentation blend opacity

# one fixed BGR color per class index 0..19 (background is left unblended)
PALETTE = [
    (75, 25, 230), (75, 180, 60), (25, 225, 255), (200, 130, 0),
    (48, 130, 245), (180, 30, 145), (240, 240, 70), (230, 50, 240),
    (60, 245, 210), (212, 190, 250), (128, 128, 0), (255, 190, 220),
    (40, 110, 170), (200, 250, 255), (0, 0, 128), (195, 255, 170),
    (0, 128, 128), (180, 215, 255), (128, 0, 0), (128, 128, 128),
]

rt = MarineNetRuntime()          # loaded once, at start-up
print(rt.describe(), flush=True)

app = FastAPI(title="MarineNet demo")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_methods=["*"], allow_headers=["*"])


def _overlay(bgr, sem, dets, names):
    out = bgr.copy()
    if sem is not None:
        colors = np.array(PALETTE + [(0, 0, 0)] * 256, dtype=np.float32)
        mask = sem < len(PALETTE)
        blended = (1 - SEG_ALPHA) * bgr.astype(np.float32) \
            + SEG_ALPHA * colors[sem]
        out[mask] = blended[mask].clip(0, 255).astype(np.uint8)
    h, w = bgr.shape[:2]
    t = max(1, round(min(h, w) / 300))
    fs = max(0.4, min(h, w) / 900)
    for d in dets:
        if d["score"] < BOX_MIN_SCORE:
            continue
        x0, y0, x1, y1 = (int(round(v)) for v in d["box"])
        c = PALETTE[d["label"] % len(PALETTE)]
        cv2.rectangle(out, (x0, y0), (x1, y1), c, t)
        label = f"{names[d['label']]} {d['score']:.2f}"
        (tw, th), base = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, fs, t)
        ty = y0 if y0 - th - base >= 0 else y0 + th + base
        cv2.rectangle(out, (x0, ty - th - base), (x0 + tw, ty), c, -1)
        cv2.putText(out, label, (x0, ty - base), cv2.FONT_HERSHEY_SIMPLEX, fs,
                    (0, 0, 0), t, cv2.LINE_AA)
    ok, png = cv2.imencode(".png", out)
    return base64.b64encode(png.tobytes()).decode("ascii")


@app.get("/health")
def health():
    return {"ok": True, "device": str(rt.device),
            "checkpoint": str(rt.ckpt_path), "classes": rt.class_names}


@app.post("/predict")
def predict(file: UploadFile = File(...), debug: bool = False):
    t0 = time.perf_counter()
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in (".jpg", ".jpeg", ".png"):
        raise HTTPException(400, "upload a .jpg, .jpeg or .png file")
    data = file.file.read()
    try:
        r = rt.predict(data, suffix)
    except ValueError as e:
        raise HTTPException(400, str(e))

    names = rt.class_names
    dets = r["detections"]                      # already sorted by score (NMS)
    top5_det = [{"class": names[d["label"]], "score": round(d["score"], 3),
                 "box": [round(v, 1) for v in d["box"]]} for d in dets[:5]]

    top5_seg = []
    if r["sem_orig"] is not None:
        counts = np.bincount(r["sem_orig"].ravel(), minlength=256)
        counts[rt.background_index:] = 0       # drop background (and ignore)
        total = r["sem_orig"].size
        for i in np.argsort(-counts)[:5]:
            if counts[i] == 0:
                break
            top5_seg.append({"class": names[i],
                             "pixel_share": round(100.0 * counts[i] / total, 2)})

    resp = {
        "top5_detections": top5_det,
        "top5_segmentation": top5_seg,
        "overlay": _overlay(r["bgr"], r["sem_orig"], dets, names),
        "image_size": {"height": r["orig_hw"][0], "width": r["orig_hw"][1]},
        "timing_ms": {"forward": round(r["forward_ms"], 1),
                      "total": round((time.perf_counter() - t0) * 1000, 1)},
    }
    if debug:   # full-precision outputs, used by check_consistency.py
        ok, png = cv2.imencode(".png", r["sem_net"])
        resp["debug"] = {
            "detections": dets,
            "net_hw": list(r["net_hw"]),
            "class_map_net_png": base64.b64encode(png.tobytes()).decode("ascii"),
        }
    return resp
