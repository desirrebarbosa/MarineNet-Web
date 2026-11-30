import pytest

import settings


def test_required_values_fail_clearly(monkeypatch):
    monkeypatch.delenv("CHECKPOINT", raising=False)
    with pytest.raises(SystemExit, match="CHECKPOINT is not set"):
        settings.checkpoint()


def test_relative_checkpoint_resolves_under_root(monkeypatch, tmp_path):
    monkeypatch.setenv("MARINENET_ROOT", str(tmp_path))
    monkeypatch.setenv("CHECKPOINT", "outputs/run/best.pth")
    assert settings.checkpoint() == tmp_path.resolve() / "outputs" / "run" / "best.pth"


def test_cors_origins_are_trimmed(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", " https://a.example/ ,,https://b.example ")
    assert settings.cors_origins() == ["https://a.example", "https://b.example"]


def test_defaults(monkeypatch):
    for name in ("DEVICE", "HOST", "PORT", "MAX_UPLOAD_MB", "API_URL"):
        monkeypatch.delenv(name, raising=False)
    assert settings.device_name() == "cpu"
    assert settings.max_upload_mb() == 10
    assert settings.api_url() == "http://127.0.0.1:8000"


def test_upload_limit_must_be_positive(monkeypatch):
    monkeypatch.setenv("MAX_UPLOAD_MB", "0")
    with pytest.raises(SystemExit):
        settings.max_upload_mb()
