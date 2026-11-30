# MarineNet-Web

The public site for **MarineNet**, a single network that does object detection and semantic segmentation of deep-sea organisms in one forward pass. MarineNet is an undergraduate thesis (CMSC 199.2, University of the Philippines Tacloban).

The site has four pages: Home, Predict, Performance and About. On Predict you pick a curated JODD-Seg photo or upload your own, and the model runs live on a GPU server. The browser draws the boxes and masks, so changing views never calls the model again.

Live site: _link to be added after the first deploy_ (`https://<project>.vercel.app`)

## Local development

You need Python 3.12 or newer, Node 22, and the MarineNet `src/` and checkpoint (`webapp/README.md` lists the files the backend needs).

Nothing machine-specific is hard-coded. Each part reads its settings from a `.env` file that stays on that machine and is never committed. Copy the example file and fill it in:

| File | Copy from | Holds |
|---|---|---|
| `webapp/backend/.env` | `webapp/backend/.env.example` | model paths, device, host and port, allowed site origins, upload limit |
| `webapp/frontend/.env` | `webapp/frontend/.env.example` | the model server URL, upload limit, base path, dev port |

Backend, from the repo root:

```bash
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r webapp/backend/requirements.txt
cp webapp/backend/.env.example webapp/backend/.env     # then edit it
cd webapp/backend
python serve.py
```

Frontend, in a second terminal:

```bash
cd webapp/frontend
cp .env.example .env                 # set VITE_API_URL to the backend's URL
npm install
npm run dev
```

If the backend runs on another machine, set `VITE_API_URL` in `webapp/frontend/.env` to that machine's URL, and add the frontend's origin to `CORS_ORIGINS` in the backend's `.env`. Without `VITE_API_URL` the Predict page says no model server is configured. The checks that CI runs:

```bash
cd webapp/frontend && npm run typecheck && npm run test && npm run build
cd webapp/backend && pytest -q       # once backend tests exist
```

## Project layout

```
design/marinenet-design.html     approved design (reference only, not shipped)
docs/specs/                      build specs
docs/DEPLOY.md                   GPU server and Vercel deployment guide
webapp/backend/                  FastAPI: app.py, runtime.py, check_consistency.py, tests/
webapp/frontend/                 Vite + React + TypeScript site
  public/data/curated/           curated photos, ground-truth class maps, manifest.json
  src/                           main.tsx, App.tsx, styles/, components/, lib/, content/, pages/
scripts/export_curated.py        builds the curated data from the JODD-Seg test split
.github/workflows/               ci.yml (checks)
webapp/frontend/vercel.json      Vercel build settings and response headers
```

## Documentation

- [`docs/specs/`](docs/specs/): the build specs, starting with [`00-overview.md`](docs/specs/00-overview.md)
- [`docs/DEPLOY.md`](docs/DEPLOY.md): run the backend on a GPU server behind HTTPS and publish the frontend
- [`webapp/README.md`](webapp/README.md): backend files, environment variables, curl examples, consistency check
