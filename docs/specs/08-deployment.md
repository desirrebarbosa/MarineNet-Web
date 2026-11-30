# 08 · Deployment and CI

Branch `spec/08-deployment`, based on `specs`. Adds CI and the GPU-server deployment guide. The frontend was later moved from GitHub Pages to Vercel: `pages.yml` was removed and `webapp/frontend/vercel.json` added; `docs/DEPLOY.md` is the current guide. Do not edit application code.

## CI (`.github/workflows/ci.yml`)

Runs on pull requests and on pushes to `main`. Two jobs:

- **frontend** (ubuntu, Node 22, npm cache on `webapp/frontend/package-lock.json`), in `webapp/frontend`: `npm ci --no-audit --no-fund`, `npm run typecheck`, `npm run test`, `npm run build`.
- **backend** (ubuntu, Python 3.12, pip cache), in `webapp/backend`: install `fastapi uvicorn python-multipart numpy opencv-python-headless` plus `requirements-dev.txt`, then run `pytest -q`. No torch (spec 02 makes the tests torch-free). If `tests/` does not exist yet, the job must skip cleanly instead of failing: guard it with `hashFiles('webapp/backend/tests/**')`.

## Pages (`.github/workflows/pages.yml`)

Modelled on MorphoNup-Web's workflow:

- Triggers: push to `main` and `workflow_dispatch`.
- Permissions: `contents: read`, `pages: write`, `id-token: write`. Concurrency group `pages`.
- Build job in `webapp/frontend`: `npm ci`, then `npm run build` with env `VITE_BASE=/${{ github.event.repository.name }}/` and `VITE_API_URL=${{ vars.MARINENET_API_URL }}` (a repository **variable**, not a secret, because the URL ships in the bundle anyway). Then `actions/configure-pages@v5` and `actions/upload-pages-artifact@v3` with `webapp/frontend/dist`.
- Deploy job: `actions/deploy-pages@v4`, environment `github-pages`.
- Hash routing means no 404 fallback page is needed.
- Header comment: one-time setup is Settings → Pages → Source: GitHub Actions, then Settings → Variables → `MARINENET_API_URL`.

## GPU server guide (`docs/DEPLOY.md`)

A practical guide for the author:

1. **Files**: the MarineNet `src/`, the checkpoint and the run's `config_snapshot.json` (paths as in `webapp/README.md`). Set `MARINENET_ROOT`, `CHECKPOINT`, `DEVICE=cuda`.
2. **Environment**: Python venv, CUDA build of torch (`pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121` or the version that matches the driver), then `pip install -r webapp/backend/requirements.txt`. Pre-fetch the DINOv2 hub code (`torch.hub.load('facebookresearch/dinov2', ...)` once, or copy `~/.cache/torch/hub/facebookresearch_dinov2_main`).
3. **Run**: `uvicorn` bound to `127.0.0.1:8000` with one worker (the model is loaded once per process). Example `systemd` unit with `Restart=on-failure`, and the environment variables including `CORS_ORIGINS=https://<user>.github.io`.
4. **HTTPS (required)**: GitHub Pages is HTTPS, and browsers block calls from it to plain `http://` APIs (mixed content). Option A is Caddy as a reverse proxy with automatic certificates (a full `Caddyfile` for `api.example.org { reverse_proxy 127.0.0.1:8000 }` plus `request_body max_size 11MB`). Option B is Cloudflare Tunnel (`cloudflared tunnel --url http://127.0.0.1:8000`) when the server has no public IP.
5. **Wire up**: set the repository variable `MARINENET_API_URL` to the HTTPS URL, and re-run the Pages workflow.
6. **Check**: `curl https://<api>/health`, then open the site and pick a curated photo.
7. **Troubleshooting**: CORS errors (origin must match exactly, no trailing slash), 413 from the proxy, CUDA out of memory, the first request being slow (warm-up).

## README

Rewrite the root `README.md`: what MarineNet-Web is, a live-site link placeholder, local development (backend + frontend commands), project layout (from spec 00), and links to `docs/specs/`, `docs/DEPLOY.md` and `webapp/README.md`.

## Acceptance criteria

1. `ci.yml` and `pages.yml` are valid. Check with `actionlint` if available, or with the YAML structure checked by hand. CI runs green on this PR's own branch (the frontend job builds the existing app at whatever state `specs` has; if the old JS app lacks the `typecheck`/`test` scripts, use `npm run --if-present`).
2. `docs/DEPLOY.md` covers every step above with copy-pasteable commands.
3. No secrets in any file.
