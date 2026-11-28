"""Compare /predict against the project's own evaluation path on a few images.

The reference side runs `src.engine.evaluate.evaluate` UNCHANGED on the same
images (CPU, batch size 1, validation loader). Two read-only hooks record what
it produces: the detection list it hands to COCOeval (already scaled to
original pixels) and the class map it hands to the confusion matrix. The
model is rebuilt with the same lines as `src.main.cmd_evaluate`, in this
process, independently of the web app.

    python check_consistency.py --ann <split ann.json> --img-dir <split images> \
        --images a.jpg b.jpg [--url http://127.0.0.1:8000]
"""
import argparse
import base64
import json
import os
import sys
import uuid
import urllib.request
from pathlib import Path

import cv2
import numpy as np
import torch

HERE = Path(__file__).resolve().parent
ROOT = Path(os.environ.get("MARINENET_ROOT", HERE.parents[1])).resolve()
sys.path.insert(0, str(ROOT))
import src.engine.evaluate as ev_mod                   # noqa: E402
from src.config import Config                          # noqa: E402
from src.data.coco_dataset import build_loader         # noqa: E402
from src.models import build_model                     # noqa: E402
from runtime import DEFAULT_CKPT, _resolve             # noqa: E402


def post(url, path):
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"file\"; "
            f"filename=\"{path.name}\"\r\nContent-Type: application/octet-stream"
            f"\r\n\r\n").encode() + path.read_bytes() + f"\r\n--{b}--\r\n".encode()
    req = urllib.request.Request(
        url + "/predict?debug=true", data=body, method="POST",
        headers={"Content-Type": f"multipart/form-data; boundary={b}"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.loads(r.read())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ann", required=True)
    ap.add_argument("--img-dir", required=True)
    ap.add_argument("--images", nargs="+", required=True)
    ap.add_argument("--url", default="http://127.0.0.1:8000")
    a = ap.parse_args()

    # --- reference: the project's evaluation path -------------------------
    ckpt = _resolve(os.environ.get("CHECKPOINT", DEFAULT_CKPT))
    snap_p = ckpt.parent.parent / "config_snapshot.json"
    snap = json.loads(snap_p.read_text()) if snap_p.is_file() else {}
    ck = torch.load(str(ckpt), map_location="cpu", weights_only=False)
    cfg = Config(**ck["cfg"])                           # as cmd_evaluate
    model = build_model(cfg, pretrained=False,
                        stub_vit=snap.get("stub_vit", False))
    model.load_state_dict(ck["model"])
    model.eval()

    loader = build_loader(a.img_dir, a.ann, batch_size=1, train=False,
                          require_masks=True, workers=0,
                          num_classes=cfg.num_classes,
                          ignore_index=cfg.seg_ignore_index)
    ds = loader.dataset
    by_name = {ds.coco.imgs[i]["file_name"]: i for i in ds.ids}
    ds.ids = [by_name[Path(p).name] for p in a.images]

    captured_dets, captured_maps = [], []
    real_loadRes = ds.coco.loadRes
    ds.coco.loadRes = lambda res: (captured_dets.extend(res),
                                   real_loadRes(res))[1]

    class SpyCM(ev_mod.ConfusionMatrix):
        def update(self, pred, target):
            captured_maps.append(np.asarray(pred).astype(np.int64))
            return super().update(pred, target)
    ev_mod.ConfusionMatrix = SpyCM
    ev_mod.evaluate(model, loader, cfg, device=torch.device("cpu"),
                    verbose=False)

    cat2label = ds.cat2label
    worst_score = worst_box = 0.0
    all_ok = True
    for k, (p, img_id) in enumerate(zip(a.images, ds.ids)):
        ref = [d for d in captured_dets if d["image_id"] == img_id]
        ref_map = captured_maps[k]
        resp = post(a.url, Path(p))
        got = resp["debug"]["detections"]
        got_map = cv2.imdecode(np.frombuffer(base64.b64decode(
            resp["debug"]["class_map_net_png"]), np.uint8), cv2.IMREAD_UNCHANGED)

        n_ok = len(ref) == len(got)
        lab_ok = n_ok and all(cat2label[r["category_id"]] == g["label"]
                              for r, g in zip(ref, got))
        ds_ = [abs(r["score"] - g["score"]) for r, g in zip(ref, got)]
        db = [max(abs(r["bbox"][0] - g["box"][0]), abs(r["bbox"][1] - g["box"][1]),
                  abs(r["bbox"][0] + r["bbox"][2] - g["box"][2]),
                  abs(r["bbox"][1] + r["bbox"][3] - g["box"][3]))
              for r, g in zip(ref, got)]
        agree = float((ref_map == got_map).mean())
        ms, mb = max(ds_, default=0.0), max(db, default=0.0)
        worst_score, worst_box = max(worst_score, ms), max(worst_box, mb)
        ok = n_ok and lab_ok and ms < 1e-4 and mb < 1e-2 and agree == 1.0
        all_ok &= ok
        print(f"{Path(p).name}: boxes eval={len(ref)} api={len(got)} | labels "
              f"{'same' if lab_ok else 'DIFFER'} | max |d score|={ms:.2e} | "
              f"max |d box|={mb:.2e}px | class map agreement={agree*100:.4f}% "
              f"-> {'MATCH' if ok else 'MISMATCH'}")
    print(f"\noverall: {'MATCH' if all_ok else 'MISMATCH'}; largest score "
          f"difference {worst_score:.2e}, largest box difference "
          f"{worst_box:.2e}px")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
