import os
from pathlib import Path

from dotenv import load_dotenv

HERE = Path(__file__).resolve().parent

load_dotenv(os.environ.get("MARINENET_ENV") or HERE / ".env", override=False)


def _get(name, default=None):
    value = os.environ.get(name, "").strip()
    return value if value else default


def required(name):
    value = _get(name)
    if value is None:
        raise SystemExit(
            f"{name} is not set. Add it to webapp/backend/.env "
            f"(copy .env.example) or to the environment.")
    return value


def root() -> Path:
    return Path(required("MARINENET_ROOT")).expanduser().resolve()


def resolve(path) -> Path:
    p = Path(str(path).replace("\\", "/")).expanduser()
    return p if p.is_absolute() else root() / p


def checkpoint() -> Path:
    return resolve(required("CHECKPOINT"))


def run_config(default: Path) -> Path:
    value = _get("RUN_CONFIG")
    return resolve(value) if value else default


def ann_file():
    return _get("ANN_FILE")


def device_name() -> str:
    return _get("DEVICE", "cpu").lower()


def cors_origins() -> list:
    return [o.strip().rstrip("/") for o in (_get("CORS_ORIGINS", "")).split(",") if o.strip()]


def max_upload_mb() -> float:
    value = float(_get("MAX_UPLOAD_MB", "10"))
    if value <= 0:
        raise SystemExit("MAX_UPLOAD_MB must be greater than 0")
    return value


def host() -> str:
    return _get("HOST", "127.0.0.1")


def port() -> int:
    return int(_get("PORT", "8000"))


def api_url() -> str:
    return _get("API_URL", f"http://{host()}:{port()}")
