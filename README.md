# MarineNet-Web

The public site for **MarineNet**, a single network that does object detection and semantic segmentation of deep-sea organisms in one forward pass. MarineNet is an undergraduate thesis (CMSC 199.2, University of the Philippines Tacloban).

The site has four pages: Home, Predict, Performance and About. On Predict you pick a curated JODD-Seg photo or upload your own, and the model runs live on a GPU server. The browser draws the boxes and masks, so changing views never calls the model again.

Live site: _link to be added after the first deploy_ (`https://<user>.github.io/MarineNet-Web/`)

## Local development

You need Python 3.12 or newer, Node 22, and the MarineNet `src/` and checkpoint (`webapp/README.md` lists the files the backend needs).

Backend, from the repo root:

```bash
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r webapp/backend/requirements.txt
cd webapp/backend
DEVICE=cpu python -m uvicorn app:app --host 127.0.0.1 --port 8000
```

Frontend, in a second terminal:

```bash
cd webapp/frontend
npm install
npm run dev                          # http://localhost:5173
```

The frontend calls `http://localhost:8000` unless `VITE_API_URL` is set. The checks that CI runs:

```bash
cd webapp/frontend && npm run typecheck && npm run test && npm run build
cd webapp/backend && pytest -q       # once backend tests exist
```

## Project layout

```
design/marinenet-design.html     approved design (reference only, not shipped)
docs/specs/                      build specs
docs/ORCHESTRATION.md            how the specs are built (agents, branches, PRs)
docs/DEPLOY.md                   GPU server and GitHub Pages deployment guide
webapp/backend/                  FastAPI: app.py, runtime.py, check_consistency.py, tests/
webapp/frontend/                 Vite + React + TypeScript site
  public/data/curated/           curated photos, ground-truth class maps, manifest.json
  src/                           main.tsx, App.tsx, styles/, components/, lib/, content/, pages/
scripts/export_curated.py        builds the curated data from the JODD-Seg test split
.github/workflows/               ci.yml (checks), pages.yml (deploy to GitHub Pages)
```

## Documentation

- [`docs/specs/`](docs/specs/): the build specs, starting with [`00-overview.md`](docs/specs/00-overview.md)
- [`docs/DEPLOY.md`](docs/DEPLOY.md): run the backend on a GPU server behind HTTPS and publish the frontend
- [`webapp/README.md`](webapp/README.md): backend files, environment variables, curl examples, consistency check
