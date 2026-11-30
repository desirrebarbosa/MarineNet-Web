# 00 · Overview

MarineNet-Web is the public site for **MarineNet**, a single network that does object detection and semantic segmentation of deep-sea organisms in one forward pass (CMSC 199.2 thesis, University of the Philippines Tacloban). It has four pages: **Home**, **Predict**, **Performance** and **About**. Predict is the core of the site.

The approved visual design is `design/marinenet-design.html`. Open it in a browser. It is the reference for layout, copy, colors, motion and states. Where a spec and the design disagree, the spec wins; flag the difference in your PR.

## Decisions (settled, do not reopen)

| Topic | Decision |
|---|---|
| Inference | Every prediction is live: the browser sends the photo to the FastAPI backend on a GPU server. Nothing is precomputed, including for the curated photos. |
| Curated set | About 20 JODD-Seg **test** photos are shipped as static files with their ground truth (GT). Picking one sends it to the model. GT exists only to compare. |
| Upload | JPG or PNG, up to 10 MB. Drag-and-drop, paste, file picker (with camera on phones). Not stored. |
| Overlays | The backend returns raw outputs: every detection as JSON, and the class map as an indexed PNG. The frontend draws all layers on canvas, so toggles never call the model again. |
| Views | Combined / Detection / Segmentation / Side by side, plus "Compare with ground truth" (curated only), score threshold slider, mask opacity slider. |
| Theme | Light only. Deep-sea palette (tokens in spec 01). Fonts: Atkinson Hyperlegible Next and Mono. |
| Performance | JODD-Seg mAP and mIoU cards, plus one table: JODD-Seg, RUOD (boxes only), SUIM (masks only). Numbers are placeholders (`null` → "—") until the author supplies them. |
| About | Abstract only (placeholder text until supplied). No references. |
| Frontend | Vite + React 19 + TypeScript, hash routing, plain CSS with tokens. No UI library, no router library, no CSS framework. |
| Hosting | Frontend on GitHub Pages (Actions). Backend on the author's GPU server behind HTTPS. No status pill for the backend. |

## Repository layout after all specs

```
design/marinenet-design.html     approved design (reference only, not shipped)
docs/specs/                      these specs
docs/ORCHESTRATION.md            how the specs are built (agents, branches, PRs)
webapp/backend/                  FastAPI: app.py, runtime.py, check_consistency.py, tests/
webapp/frontend/                 Vite + React + TS site
  public/data/curated/           curated photos, GT class maps, manifest.json (spec 03)
  src/
    main.tsx, App.tsx            shell + router (spec 01)
    styles/                      tokens.css, base.css, components.css (spec 01)
    components/                  shared UI: Header, Footer, Brand, Segmented, Switch, RangeField (spec 01)
    lib/                         classes.ts, router.ts (01); api.ts, classmap.ts, render.ts (05)
    content/                     abstract.ts (06), metrics.ts (07)
    pages/                       Home (04), Predict (05), About (06), Performance (07)
scripts/export_curated.py        builds public/data/curated from the JODD-Seg test split (spec 03)
.github/workflows/               ci.yml, pages.yml (spec 08)
```

## Specs and dependencies

| # | Spec | Branch | Based on | Touches |
|---|---|---|---|---|
| 01 | Design system and app shell | `spec/01-foundation` | `specs` | `webapp/frontend/**` (new TS app) |
| 02 | Backend API v2 | `spec/02-api` | `specs` | `webapp/backend/**` |
| 03 | Curated data export | `spec/03-curated-data` | `spec/01-foundation` | `scripts/`, `webapp/frontend/public/data/curated/` |
| 04 | Home | `spec/04-home` | `spec/03-curated-data` | `src/pages/Home*`, `src/lib/demo*` |
| 05 | Predict | `spec/05-predict` | `spec/03-curated-data` | `src/pages/Predict/**`, `src/lib/{api,classmap,render}.ts` |
| 06 | About | `spec/06-about` | `spec/01-foundation` | `src/pages/About*`, `src/content/abstract.ts` |
| 07 | Performance | `spec/07-performance` | `spec/01-foundation` | `src/pages/Performance*`, `src/content/metrics.ts` |
| 08 | Deployment and CI | `spec/08-deployment` | `specs` | `.github/workflows/`, `webapp/README.md`, `docs/DEPLOY.md` |

Spec 04 must not edit files owned by spec 05, and the other way round. Spec 04 reuses `render.ts` from 05 only after both are merged. Until then Home has its own small drawing code (see spec 04).

## Rules for every spec

- Work only in the files the spec lists. If a shared file must change (for example `package.json`), say why in the PR.
- No new runtime dependencies unless the spec allows them. Dev dependencies for tests are fine if listed in the PR.
- `npm run typecheck`, `npm run test` and `npm run build` pass in `webapp/frontend`. `pytest` passes in `webapp/backend`.
- Each spec ends with **Acceptance criteria**. The PR description lists each one with how it was checked.
- Copy is plain and direct, in the product's own words. No emoji, no eyebrow labels above headings, no gradient text.
- Respect `prefers-reduced-motion` everywhere.
- Never commit secrets, checkpoints (`*.pth`) or `node_modules`.
