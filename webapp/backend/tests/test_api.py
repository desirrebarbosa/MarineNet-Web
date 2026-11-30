"""API tests with a FakeRuntime. No torch, no checkpoint."""
import base64
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import create_app

NAMES = [f"class{i}" for i in range(20)]
NAMES[5] = "fish"
H, W = 6, 8


def make_sem():
    sem = np.full((H, W), 20, np.uint8)       # background
    sem[0:2, 0:4] = 5                         # 8 px  fish
    sem[2, 0:2] = 3                           # 2 px
    sem[3, 0] = 19                            # 1 px
    sem[5, 6:8] = 255                         # 2 px ignore
    return sem


class FakeRuntime:
    background_index = 20
    class_names = NAMES
    device = "cpu"
    ckpt_path = Path("C:/secret/place/outputs/run/checkpoints/best.pth")

    def __init__(self):
        self.error = None
        self.sem_orig = make_sem()
        self.calls = []

    def predict(self, data, suffix):
        self.calls.append((len(data), suffix))
        if self.error:
            raise ValueError(self.error)
        return {
            "detections": [   # deliberately unsorted
                {"label": 3, "score": 0.5, "box": [1.04, 2.0, 3.0, 4.0]},
                {"label": 5, "score": 0.91234567, "box": [12.345, 40.0, 210.76, 155.2]},
            ],
            "sem_orig": self.sem_orig,
            "sem_net": np.zeros((3, 4), np.uint8),
            "bgr": np.zeros((H, W, 3), np.uint8),
            "forward_ms": 41.234,
            "net_hw": (3, 4),
            "orig_hw": (H, W),
        }


@pytest.fixture
def rt():
    return FakeRuntime()


@pytest.fixture
def client(rt):
    return TestClient(create_app(rt))


def upload(client, name="a.jpg", ctype="image/jpeg", body=b"x", **kw):
    return client.post("/predict", files={"file": (name, body, ctype)}, **kw)


def decode_png(b64):
    return cv2.imdecode(np.frombuffer(base64.b64decode(b64), np.uint8),
                        cv2.IMREAD_UNCHANGED)


def test_happy_path(client):
    r = upload(client)
    assert r.status_code == 200
    j = r.json()
    assert set(j) == {"image", "classes", "detections", "segmentation",
                      "timing_ms", "model"}
    assert j["image"] == {"width": W, "height": H}
    assert j["classes"] == NAMES
    assert [d["label"] for d in j["detections"]] == [5, 3]        # sorted desc
    d0, d1 = j["detections"]
    assert d0 == {"label": 5, "class": "fish", "score": 0.9123,
                  "box": [12.3, 40.0, 210.8, 155.2]}
    assert d1["class"] == "class3" and d1["box"][0] == 1.0
    assert set(j["timing_ms"]) == {"forward", "total"}
    assert j["timing_ms"]["forward"] == 41.2
    assert j["model"] == {"checkpoint": "best.pth", "device": "cpu"}
    assert set(j["segmentation"]) == {"class_map_png", "pixel_share"}
    assert "debug" not in j


def test_class_map_png(client):
    seg = upload(client).json()["segmentation"]
    cm = decode_png(seg["class_map_png"])
    assert cm.dtype == np.uint8 and cm.ndim == 2
    assert cm.shape == (H, W)
    assert set(np.unique(cm)) <= set(range(20)) | {255}
    sem = make_sem()
    assert np.all(cm[sem == 20] == 255)       # background
    assert np.all(cm[sem == 255] == 255)      # ignore
    assert np.all(cm[sem == 5] == 5)


def test_pixel_share(client):
    share = upload(client).json()["segmentation"]["pixel_share"]
    total = H * W
    assert [s["label"] for s in share] == [5, 3, 19]
    assert share[0] == {"label": 5, "class": "fish",
                        "percent": round(100 * 8 / total, 2)}
    assert all(s["label"] != 20 for s in share)
    non_bg = 8 + 2 + 1                         # ignore pixels are not counted
    assert sum(s["percent"] for s in share) == pytest.approx(
        100 * non_bg / total, abs=0.02)


def test_no_segmentation(client, rt):
    rt.sem_orig = None
    seg = upload(client).json()["segmentation"]
    assert seg == {"class_map_png": None, "pixel_share": []}


def test_415_gif(client, rt):
    r = upload(client, "a.gif", "image/gif")
    assert r.status_code == 415
    assert r.json() == {"detail": "Upload a JPG or PNG image."}
    assert rt.calls == []


def test_content_type_alone_is_enough(client, rt):
    assert upload(client, "blob", "image/png").status_code == 200
    assert rt.calls[-1][1] == ".png"


def test_413_big_body(client, rt):
    r = upload(client, body=b"0" * (11 * 1024 * 1024))
    assert r.status_code == 413
    assert r.json() == {"detail": "The image is larger than 10 MB."}
    assert rt.calls == []


def test_413_one_byte_over_limit(client, rt):
    limit = 10 * 1024 * 1024
    assert upload(client, body=b"0" * limit).status_code == 200
    r = upload(client, body=b"0" * (limit + 1))
    assert r.status_code == 413 and rt.calls[-1][0] == limit


def test_max_upload_env(monkeypatch, rt):
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    c = TestClient(create_app(rt))
    r = upload(c, body=b"0" * (1024 * 1024 + 1))
    assert r.status_code == 413
    assert r.json() == {"detail": "The image is larger than 1 MB."}


def test_400_value_error(client, rt):
    rt.error = "could not decode the image"
    r = upload(client)
    assert r.status_code == 400
    assert r.json() == {"detail": "could not decode the image"}


def test_health_has_no_paths(client):
    r = client.get("/health")
    j = r.json()
    assert j == {"ok": True, "device": "cpu", "checkpoint": "best.pth",
                 "classes": NAMES}
    assert len(j["classes"]) == 20
    for text in (r.text, upload(client).text):
        assert "secret" not in text and "C:" not in text and "\\\\" not in text


def test_debug_keys(client):
    j = upload(client, params={"debug": "true"}).json()
    dbg = j["debug"]
    assert set(dbg) == {"detections", "net_hw", "class_map_net_png"}
    assert dbg["net_hw"] == [3, 4]
    assert dbg["detections"][1]["score"] == 0.91234567     # full precision
    assert decode_png(dbg["class_map_net_png"]).shape == (3, 4)


def test_cors_default_and_methods(client):
    r = client.options("/predict", headers={
        "Origin": "http://localhost:5173",
        "Access-Control-Request-Method": "POST"})
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "POST" in r.headers["access-control-allow-methods"]
    assert "DELETE" not in r.headers["access-control-allow-methods"]


def test_cors_env(monkeypatch, rt):
    monkeypatch.setenv("CORS_ORIGINS", "https://a.example, https://b.example")
    c = TestClient(create_app(rt))
    r = c.get("/health", headers={"Origin": "https://b.example"})
    assert r.headers["access-control-allow-origin"] == "https://b.example"
    r = c.get("/health", headers={"Origin": "http://localhost:5173"})
    assert "access-control-allow-origin" not in r.headers


def test_importing_app_does_not_import_torch():
    import sys
    import app  # noqa: F401
    assert "torch" not in sys.modules
