"""MarineNet inference runtime for the web demo.

Everything model-related is imported from the project's own `src/` package:
the network is rebuilt the way `src.main.cmd_evaluate` rebuilds it, images go
through `src.data.coco_dataset.CocoDetSegDataset` in validation mode, and the
outputs are decoded with `src.models.decode` -- the same functions
`src.engine.evaluate.evaluate` calls. Nothing here re-implements them.

Environment variables (all optional):
    MARINENET_ROOT  project root that contains src/ (default: repo root)
    CHECKPOINT      path to best.pth, relative to MARINENET_ROOT or absolute
    RUN_CONFIG      the run's config_snapshot.json (default: next to the
                    checkpoint's run dir)
    ANN_FILE        a COCO annotation file to take class names from (default:
                    the run's val annotation file from the snapshot)
    DEVICE          cpu (default) or cuda
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import threading
import time
from pathlib import Path

import cv2
import numpy as np
import torch

HERE = Path(__file__).resolve().parent
ROOT = Path(os.environ.get("MARINENET_ROOT", HERE.parents[1])).resolve()
DEFAULT_CKPT = ("outputs/cp_triple_rgb_grayworld_redcomp_vitrgb_thirdstart_"
                "w73_ep50_ann1102_seed0/checkpoints/best.pth")

sys.path.insert(0, str(ROOT))
try:
    from src.config import JODD_CLASSES, Config                     # noqa: E402
    from src.data.coco_dataset import CocoDetSegDataset             # noqa: E402
    from src.models import build_model                              # noqa: E402
    from src.models.decode import decode_detections, decode_semantic  # noqa: E402
except ImportError as e:
    raise SystemExit(
        f"Could not import the MarineNet code from {ROOT / 'src'} ({e}).\n"
        f"Copy the project's src/ folder into {ROOT} or set MARINENET_ROOT.")


def _resolve(p) -> Path:
    p = Path(str(p).replace("\\", "/"))
    return p if p.is_absolute() else ROOT / p


def _device() -> torch.device:
    name = os.environ.get("DEVICE", "cpu").strip().lower()
    if name not in ("cpu", "cuda"):
        raise SystemExit(f"DEVICE must be 'cpu' or 'cuda', got {name!r}")
    if name == "cuda" and not torch.cuda.is_available():
        raise SystemExit("DEVICE=cuda but torch.cuda.is_available() is False")
    return torch.device(name)


def _no_train_only_features(cfg_dict: dict) -> list:
    """Turn off gradient checkpointing and stochastic depth in the config.

    Neither changes the parameter layout, so loading weights is unaffected.
    Field names are matched loosely because newer versions of the code may
    name them differently. Returns what was changed, for the start-up log.
    """
    changed = []
    for k, v in list(cfg_dict.items()):
        kl = k.lower()
        if isinstance(v, bool) and v and ("checkpoint" in kl or "ckpt" in kl):
            cfg_dict[k] = False
            changed.append(f"{k}: True -> False")
        elif (isinstance(v, (int, float)) and not isinstance(v, bool) and v
              and ("drop_path" in kl or "stochastic_depth" in kl)):
            cfg_dict[k] = 0.0
            changed.append(f"{k}: {v} -> 0.0")
    return changed


def _disable_module_flags(model: torch.nn.Module) -> list:
    """Same as above, for flags that live on modules (e.g. timm/DINOv2)."""
    changed = []
    for name, m in model.named_modules():
        for attr in ("grad_checkpointing", "use_checkpoint",
                     "gradient_checkpointing"):
            if getattr(m, attr, False) is True:
                setattr(m, attr, False)
                changed.append(f"{name or '<model>'}.{attr} -> False")
        if hasattr(m, "drop_prob") and isinstance(m.drop_prob, float) \
                and m.drop_prob > 0 and "droppath" in type(m).__name__.lower():
            m.drop_prob = 0.0
            changed.append(f"{name}.drop_prob -> 0.0")
    return changed


class MarineNetRuntime:
    """Loads the model once; `predict(bytes)` runs one forward pass."""

    def __init__(self):
        self.device = _device()
        self.ckpt_path = _resolve(os.environ.get("CHECKPOINT", DEFAULT_CKPT))
        if not self.ckpt_path.is_file():
            raise SystemExit(
                f"Checkpoint not found: {self.ckpt_path}\n"
                f"Place best.pth there or set CHECKPOINT (see webapp/README.md).")
        run_dir = self.ckpt_path.parent.parent
        snap_path = _resolve(os.environ.get(
            "RUN_CONFIG", run_dir / "config_snapshot.json"))
        self.snapshot = (json.loads(snap_path.read_text(encoding="utf-8"))
                         if snap_path.is_file() else {})

        # -- rebuild the network the way src.main.cmd_evaluate does --------
        # torch.load only opens the file for reading; best.pth is not touched.
        ck = torch.load(str(self.ckpt_path), map_location="cpu",
                        weights_only=False)
        if isinstance(ck.get("cfg"), dict):
            cfg_dict = dict(ck["cfg"])
            cfg_src = "checkpoint['cfg']"
        elif "model" in self.snapshot:
            cfg_dict = dict(self.snapshot["model"])
            cfg_src = str(snap_path)
        else:
            raise SystemExit("checkpoint has no 'cfg' and no config_snapshot.json "
                             "was found; cannot rebuild the network")
        cfg_dict = {k: (tuple(v) if isinstance(v, list) else v)
                    for k, v in cfg_dict.items()}
        self.overrides = _no_train_only_features(cfg_dict)
        self.cfg = Config(**cfg_dict)
        stub_vit = bool(self.snapshot.get("stub_vit", False))
        model = build_model(self.cfg, pretrained=False, stub_vit=stub_vit)
        model.load_state_dict(ck["model"])
        self.overrides += _disable_module_flags(model)
        self.model = model.to(self.device).eval()
        self.epoch = ck.get("epoch", -1) + 1
        self.stub_vit = stub_vit
        self.cfg_src = cfg_src
        del ck

        # -- class names, in annotation-file order (sorted category id) -----
        self.categories, self.names_src = self._load_categories()
        self.class_names = [c["name"] for c in self.categories]
        assert len(self.class_names) == self.cfg.num_classes, \
            (len(self.class_names), self.cfg.num_classes)
        self.background_index = self.cfg.background_index
        self._lock = threading.Lock()

    def _load_categories(self):
        cands = []
        if os.environ.get("ANN_FILE"):
            cands.append(os.environ["ANN_FILE"])
        files = self.snapshot.get("data", {}).get("files", {})
        cands += [files[s] for s in ("val", "test", "train") if s in files]
        for c in cands:
            p = _resolve(c)
            if p.is_file():
                with open(p, encoding="utf-8") as f:
                    cats = json.load(f)["categories"]
                return sorted(cats, key=lambda c: c["id"]), str(p)
        print("WARNING: no annotation file found; falling back to "
              "src.config.JODD_CLASSES for class names")
        return ([{"id": i + 1, "name": n} for i, n in enumerate(JODD_CLASSES)],
                "src.config.JODD_CLASSES")

    def describe(self) -> str:
        return "\n".join([
            f"project root : {ROOT}",
            f"checkpoint   : {self.ckpt_path} (epoch {self.epoch})",
            f"config from  : {self.cfg_src}"
            + ("  [stub_vit=True: smoke checkpoint]" if self.stub_vit else ""),
            f"device       : {self.device}",
            f"class names  : {self.names_src}",
            f"turned off   : {', '.join(self.overrides) or 'nothing to turn off'}",
            f"decode       : score>{self.cfg.score_thr} nms_iou={self.cfg.nms_iou} "
            f"max_dets={self.cfg.max_dets}",
        ])

    # ------------------------------------------------------------------
    def preprocess(self, image_bytes: bytes, suffix: str):
        """Run the upload through the validation dataset pipeline.

        The resize/normalise steps live inside `CocoDetSegDataset.__getitem__`,
        so the image is written to a temp folder with a one-image COCO file and
        read back through the dataset with train=False. That is the exact code
        a validation image goes through (cv2.imread, BGR->RGB, resize to
        640x480, /255), including any change made to it later.
        """
        arr = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
        if arr is None:
            raise ValueError("could not decode the image (JPG or PNG expected)")
        h0, w0 = arr.shape[:2]
        with tempfile.TemporaryDirectory() as td:
            fname = "upload" + suffix
            (Path(td) / fname).write_bytes(image_bytes)
            coco = {
                "images": [{"id": 1, "file_name": fname,
                            "width": w0, "height": h0}],
                # the dataset skips images without annotations; this dummy box
                # is never used for inference
                "annotations": [{"id": 1, "image_id": 1,
                                 "category_id": self.categories[0]["id"],
                                 "bbox": [0, 0, 2, 2], "area": 4,
                                 "iscrowd": 0, "segmentation": []}],
                "categories": self.categories,
            }
            ann = Path(td) / "ann.json"
            ann.write_text(json.dumps(coco), encoding="utf-8")
            with contextlib.redirect_stdout(io.StringIO()):
                ds = CocoDetSegDataset(td, ann, train=False, require_masks=False,
                                       num_classes=self.cfg.num_classes,
                                       ignore_index=self.cfg.seg_ignore_index)
            img_t, target = ds[0]
        return img_t, tuple(target["orig_size"]), arr

    @torch.no_grad()
    def predict(self, image_bytes: bytes, suffix: str = ".jpg") -> dict:
        img_t, (h0, w0), bgr = self.preprocess(image_bytes, suffix)
        imgs = img_t.unsqueeze(0).to(self.device)
        H, W = imgs.shape[-2:]
        with self._lock:
            if self.device.type == "cuda":
                torch.cuda.synchronize()
            t0 = time.perf_counter()
            out = self.model(imgs)
            if self.device.type == "cuda":
                torch.cuda.synchronize()
            forward_ms = (time.perf_counter() - t0) * 1000
            dets = decode_detections(self.model, out, (H, W), self.cfg)[0] \
                if self.cfg.det_enabled else None
            sem = decode_semantic(out, (H, W), self.cfg)[0] \
                if self.cfg.seg_head_active else None

        # back to original pixels, scaled exactly like evaluate() does
        sx, sy = w0 / W, h0 / H
        detections = []
        if dets is not None:
            for box, s, l in zip(dets["boxes"].cpu().numpy(),
                                 dets["scores"].cpu().numpy(),
                                 dets["labels"].cpu().numpy()):
                x0, y0, x1, y1 = box.tolist()
                detections.append({"label": int(l), "score": float(s),
                                   "box": [x0 * sx, y0 * sy, x1 * sx, y1 * sy]})
        sem_net = sem.cpu().numpy().astype(np.uint8) if sem is not None else None
        sem_orig = (cv2.resize(sem_net, (w0, h0), interpolation=cv2.INTER_NEAREST)
                    if sem_net is not None else None)
        return {"detections": detections, "sem_net": sem_net,
                "sem_orig": sem_orig, "bgr": bgr, "forward_ms": forward_ms,
                "net_hw": (H, W), "orig_hw": (h0, w0)}
