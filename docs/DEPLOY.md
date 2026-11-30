# Deploying MarineNet-Web

The site has two parts. The frontend is static and lives on GitHub Pages. The backend is the FastAPI app in `webapp/backend`, and it runs on your GPU server. Every prediction goes from the browser to that backend, so the backend must be reachable over HTTPS.

```
browser (GitHub Pages, HTTPS)  ->  https://api.example.org  ->  Caddy / cloudflared  ->  uvicorn 127.0.0.1:8000
```

Replace `api.example.org`, `<user>` and the paths below with your own.

## 1. Files on the server

Copy these to one folder on the server, called the project root below (`/srv/marinenet` in the examples):

| What | Path under the project root |
|---|---|
| This repo (for `webapp/backend`) | `webapp/` |
| MarineNet source, the version that trained the run | `src/` |
| Checkpoint | `outputs/cp_triple_rgb_grayworld_redcomp_vitrgb_thirdstart_w73_ep50_ann1102_seed0/checkpoints/best.pth` |
| Run config | `outputs/cp_triple_rgb_grayworld_redcomp_vitrgb_thirdstart_w73_ep50_ann1102_seed0/config_snapshot.json` |
| Val annotation JSON named in the snapshot (`data.files.val`), for class names | Optional. Without it the backend falls back to `src.config.JODD_CLASSES` and prints a warning. |

```bash
sudo mkdir -p /srv/marinenet && sudo chown "$USER" /srv/marinenet
cd /srv/marinenet
git clone https://github.com/desirrebarbosa/MarineNet-Web.git .
# Then copy src/ and outputs/ from your training machine, for example:
RUN=outputs/cp_triple_rgb_grayworld_redcomp_vitrgb_thirdstart_w73_ep50_ann1102_seed0
rsync -av src/ user@server:/srv/marinenet/src/                      # run on the training machine
rsync -av --relative "$RUN/checkpoints/best.pth" "$RUN/config_snapshot.json" \
      user@server:/srv/marinenet/                                   # run on the training machine
```

The backend reads these environment variables (`webapp/README.md` has the full list):

```
MARINENET_ROOT=/srv/marinenet
CHECKPOINT=outputs/<run>/checkpoints/best.pth
DEVICE=cuda
CORS_ORIGINS=https://<user>.github.io
```

Never commit the checkpoint or any `.env` file.

## 2. Python environment

```bash
cd /srv/marinenet
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip

# CUDA build of torch. cu121 is an example. Pick the one that matches your driver
# (check `nvidia-smi`, and the selector at https://pytorch.org/get-started/locally/).
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121

# The rest of the backend. torch is already installed, so pip leaves it alone.
pip install -r webapp/backend/requirements.txt
```

`build_model` calls `torch.hub.load("facebookresearch/dinov2", ...)` even with `pretrained=False`, so the DINOv2 hub code must be on the server. Fetch it once while the server has internet:

```bash
python - <<'PY'
import torch
torch.hub.load("facebookresearch/dinov2", "dinov2_vitb14", pretrained=False)
PY
```

Use the model name your config uses if it is not `dinov2_vitb14`. If the server is offline, copy `~/.cache/torch/hub/facebookresearch_dinov2_main` from a machine that has it into the same place on the server.

Quick test before setting up a service:

```bash
cd /srv/marinenet/webapp/backend
MARINENET_ROOT=/srv/marinenet DEVICE=cuda \
  ../../.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8000
# in another shell:
curl http://127.0.0.1:8000/health
```

## 3. Run as a service

Use one worker. The model is loaded once per process, so more workers multiply GPU memory use.

`/etc/systemd/system/marinenet.service`:

```ini
[Unit]
Description=MarineNet API
After=network-online.target
Wants=network-online.target

[Service]
User=marinenet
WorkingDirectory=/srv/marinenet/webapp/backend
Environment=MARINENET_ROOT=/srv/marinenet
Environment=CHECKPOINT=outputs/cp_triple_rgb_grayworld_redcomp_vitrgb_thirdstart_w73_ep50_ann1102_seed0/checkpoints/best.pth
Environment=DEVICE=cuda
Environment=CORS_ORIGINS=https://<user>.github.io
ExecStart=/srv/marinenet/.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8000 --workers 1
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Create the `marinenet` user (or change `User=` to your own), then start the service:

```bash
sudo useradd --system --home /srv/marinenet marinenet   # skip if using your own user
sudo systemctl daemon-reload
sudo systemctl enable --now marinenet
sudo systemctl status marinenet
journalctl -u marinenet -f        # shows the checkpoint, device and class-name source on start
```

The service listens on `127.0.0.1` only. Put the HTTPS proxy from the next step in front of it. Do not open port 8000 to the internet.

## 4. HTTPS (required)

GitHub Pages is served over HTTPS, and browsers block calls from it to a plain `http://` API (mixed content). The backend needs a real HTTPS URL.

### Option A: Caddy (server has a public IP and a domain)

Point a DNS A record for `api.example.org` at the server and open ports 80 and 443. Install Caddy (https://caddyserver.com/docs/install), then put this in `/etc/caddy/Caddyfile`:

```caddyfile
api.example.org {
    request_body {
        max_size 11MB
    }
    reverse_proxy 127.0.0.1:8000
}
```

`11MB` leaves room for multipart overhead on top of the 10 MB photo limit. Caddy gets and renews the certificate on its own.

```bash
sudo systemctl reload caddy
```

### Option B: Cloudflare Tunnel (no public IP)

Install `cloudflared` (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/), then run:

```bash
cloudflared tunnel --url http://127.0.0.1:8000
```

This prints a temporary `https://<random>.trycloudflare.com` URL. It changes every time the command restarts, so it suits testing. For a stable URL, create a named tunnel on your own domain (`cloudflared tunnel login`, `cloudflared tunnel create marinenet`, route a hostname to it, and run it as a service) and use that hostname instead.

## 5. Wire up the frontend

1. In the GitHub repo, open Settings, Pages, and set Source to **GitHub Actions** (one time).
2. Open Settings, Secrets and variables, Actions, Variables, and add the repository variable `MARINENET_API_URL` with the HTTPS URL, for example `https://api.example.org`. No trailing slash. It is a variable, not a secret, because the URL ends up in the public bundle anyway.
3. Re-run the Pages workflow: Actions, "Deploy to GitHub Pages", Run workflow. Or from a terminal:

```bash
gh workflow run pages.yml --repo desirrebarbosa/MarineNet-Web
```

The variable is baked in at build time, so changing it always needs a new run.

## 6. Check

```bash
curl https://api.example.org/health
```

Then open `https://<user>.github.io/MarineNet-Web/`, go to Predict, and pick a curated photo. Boxes and masks should appear. The first request after a restart is slower (see the troubleshooting table).

To test the CORS setting from the command line:

```bash
curl -i -X OPTIONS https://api.example.org/predict \
  -H "Origin: https://<user>.github.io" \
  -H "Access-Control-Request-Method: POST"
# look for: access-control-allow-origin: https://<user>.github.io
```

## 7. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Browser console shows a CORS error | `CORS_ORIGINS` must match the site origin exactly: scheme and host, no path, no trailing slash. It is `https://<user>.github.io`, not `https://<user>.github.io/MarineNet-Web/`. Comma-separate several origins. After editing the unit, run `sudo systemctl daemon-reload && sudo systemctl restart marinenet`. |
| Browser says "mixed content" or the request is blocked | `MARINENET_API_URL` is `http://`. Use the HTTPS URL from step 4 and re-run the Pages workflow. |
| Request fails with 413 | The proxy rejected the body. In Caddy, check `request_body max_size`. The app itself also refuses photos over 10 MB. |
| 502 from Caddy or the tunnel | The backend is down or still loading the model. Check `systemctl status marinenet` and `journalctl -u marinenet`. |
| Backend exits with a message about CUDA | `DEVICE=cuda` is set but CUDA is not available. Check `nvidia-smi` and that torch is a CUDA build (`python -c "import torch; print(torch.cuda.is_available())"`). |
| CUDA out of memory | Another job is using the GPU, or there is more than one worker. Keep `--workers 1`, free the GPU, or set `DEVICE=cpu` temporarily. |
| The first request takes much longer | Warm-up: the first forward pass initialises CUDA kernels. After each restart, send one request yourself, for example `curl -F "file=@some.jpg" http://127.0.0.1:8000/predict`. |
| Site loads but calls `localhost:8000` | `MARINENET_API_URL` was not set when the workflow ran. Set it and re-run the workflow. |
| Pages workflow fails at `configure-pages` | Settings, Pages, Source is not set to GitHub Actions yet. |
