# 05 · Predict

Branch `spec/05-predict`, based on `spec/03-curated-data`. This is the core page. It owns `src/pages/Predict/**` (split into components as you see fit, each with its own CSS file), `src/lib/api.ts`, `src/lib/classmap.ts` and `src/lib/render.ts`.

Reference: the Predict view of `design/marinenet-design.html`. Its script contains a working version of every interaction below. Port the behaviour; do not copy its global-variable structure.

## Layout

- Page head: H1 "Predict", text "Detection and segmentation run together. Choose how you want to see them."
- From 1080px: a left **source panel** (312px, sticky under the header, scrolls on its own) and a right column. Below 1080px everything stacks.
- Right column: the **viewer panel** (toolbar, dark monitor, controls), then the **results** grid (Detections | Segmentation, two columns from 860px).

## API client (`src/lib/api.ts`)

- `API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'`.
- Types that mirror spec 02 exactly: `PredictResponse`, `Detection`, `PixelShare`.
- `predict(file: Blob, filename: string, signal: AbortSignal): Promise<PredictResponse>`. POST multipart to `/predict`. A 30 s timeout aborts the request (combined with the caller's signal). Map errors to a typed `PredictError` with `kind: 'network' | 'timeout' | 'too-large' | 'bad-type' | 'server'` and the server's `detail` when present.
- If `response.classes` differs from `CLASSES`, log one `console.warn` and use the server's names for labels.

## Class maps (`src/lib/classmap.ts`)

- `decodeClassMap(png: string | Blob | HTMLImageElement, w, h): Promise<Uint8Array>`. Draw the image to an offscreen canvas at `w×h` with smoothing off and read the red channel. Accepts base64 (`data:image/png;base64,...`) from the API and URLs for GT.
- `pixelShares(map): {label, percent}[]`, used for GT and as a fallback.
- `maskLayer(map, w, h, alpha, only?: number): HTMLCanvasElement`. Class colors from `CLASS_COLORS` at `alpha`, with edge pixels (a 4-neighbour that differs) at `alpha*0.5+0.5`. Background is transparent. Cache by (map identity, alpha, only), with a small LRU of about 40 entries.

## Renderer (`src/lib/render.ts`)

`drawScene(canvas, scene, opts)` draws at 2× the image size:

1. The photo.
2. If the pane shows segmentation: in **Segmentation** mode, a dim layer (`rgba(7,26,42,.35)`); then the mask layer with nearest-neighbour scaling. Opacity is the mask-opacity slider value (Segmentation mode: slider + 0.2, capped at 1).
3. If the pane shows detection: boxes with score ≥ threshold (GT boxes ignore the threshold). Stroke 3.5 px in the class color with a soft dark shadow. Label chip in the class color with dark `#071A2A` text, "class 0.91" (GT: class only), placed above the box or inside it if there is no room, and clamped to the canvas. A hovered detection draws at 6 px and dims every other box to 0.28.
4. `opts.only` (an isolated class) hides other classes in both layers.
5. **Loading phases**:
   - `loading`: the photo dimmed by `rgba(7,26,42,.42)`, plus a scan band. The band is a 22 %-height gradient tail into a 3 px bright cyan line with a cyan glow, at `y = easeOut(t) * H`. `t` loops every **1150 ms**.
   - `reveal` (`r` 0→1 over **850 ms**): edge `y = easeOut(r) * H`. Masks are clipped to above the edge, and the area below stays dimmed. Each box traces its perimeter clockwise from the top-left, with progress `clamp((edgeY − y0) / max(60, 0.9 × boxHeight))`. Its label fades in over the last 45 %. The scan line stays on the edge and fades to 40 %.
   - `done`: plain rendering.

   `easeOut = 1 − (1 − t)³`. Pure helpers (perimeter trace length, box progress) are exported for tests.

## Source panel

- `Segmented`: **Curated set** | **Upload**.
- **Curated**: a thumbnail grid (`auto-fill, minmax(86px, 1fr)`, 4:3, radius 8px). Thumbnails are photos only, with no badges or counts. `aria-label="Test photo N"`. The selected one has a 2px `--tide` outline. While its run is in flight, the outline is `--glow` and a cyan scan loops over the thumbnail.
- **Upload**: a drop zone (`label` for a hidden file input, `accept="image/jpeg,image/png"`, `capture="environment"`). Text: "Drop a photo here" / "or choose a file, or paste with Ctrl+V". Highlight on drag-over. Paste works anywhere on the Predict page. Validate before sending: wrong type → "`<name>` is not a JPG or PNG."; over 10 MB → "`<name>` is `<x.x>` MB. The limit is 10 MB." Note: "JPG or PNG, up to 10 MB. Your image is processed and discarded."

## Run lifecycle

- Clicking a curated thumbnail, accepting a file, or opening Predict for the first time (the first curated photo) only loads the photo into the viewer. A full-width **Predict** button at the bottom of the source panel starts the run; it reads "Predicting…" and is disabled while a run is in flight. Every press runs the model again. There is no result cache.
- Detection rows are clickable: a click shows only that class (boxes and mask), a second click shows all classes again. This shares the isolate state with the Segmentation rows.
- The image is clickable too, once a run is done: clicking a mask pixel or a visible box (the smallest one under the cursor) shows only that class, clicking the same class again or empty water shows all classes. The cursor becomes a pointer over anything clickable.
- Starting a run aborts the previous one (`AbortController`). Late responses are ignored (token check).
- For a curated photo, fetch the JPEG from `public/data/curated` as a Blob and send it as the file.
- Phases: `loading` (request in flight) → `reveal` → `done`, or `error`. When the response arrives, finish the current sweep before starting the reveal (start it when the sweep is within the last 10 %), so the line never jumps.
- During `loading` and `reveal`:
  - The HUD under the image shows a pulsing cyan dot, "Running MarineNet" and a seconds counter (`0.84 s`).
  - The results panels show shimmering skeleton rows (4 under Detections, 3 under Segmentation), and the detections count reads "Waiting for the model".
- On `done`, the result rows enter with a 6px rise and fade (420ms, `--ease-out`, 40ms stagger, capped at 8 steps). The HUD shows `<id or file name> · W×H` and `forward <ms> ms · <shown>/<total> boxes ≥ <thr>`.
- **Error state**: replaces the monitor content with a dark panel that has a coral warning icon, "Couldn't reach the model server" (network/timeout/server errors) and a message that says what happened. For a timeout: "The request for `<name>` got no answer within 30 seconds. Try again, or explore the curated set." Buttons: **Try again** (repeats the same run) and **Explore the curated set** (switches the source). Errors from the server's validation (`too-large`, `bad-type`) show the server's `detail` inline under the drop zone instead.
- For an upload, the photo shows in the monitor during `loading`, with the same scan.
- `prefers-reduced-motion`: no sweep, no reveal, no row stagger. Show the dimmed photo and a static "Running MarineNet" until the result, then cut to `done`.

## Viewer

- Toolbar: `Segmented` **Combined | Detection | Segmentation | Side by side**, and the `Switch` "Compare with ground truth" (disabled for uploads).
- Panes:
  - Combined, Detection or Segmentation: one pane.
  - Side by side: two panes, "Detection" and "Segmentation".
  - With compare on: "Prediction" and "Ground truth" in the current mode. Side by side with compare is a 2×2 grid ("Prediction · Detection", and so on).
  - Each pane carries a small mono tag at its top-left: cyan for prediction panes, `#F4F1E6` for GT panes.
  - The GT pane renders `done` immediately, even while the prediction pane is loading.
- Controls row: `RangeField` **Score threshold** (0.05–0.95, step 0.05, default 0.50, shown as `0.50`; disabled in Segmentation mode) and **Mask opacity** (0–100 %, step 5, default 45 %; disabled in Detection mode).
- Changing the mode, sliders, compare, hover or isolate redraws **instantly**: no animation and no new request.

## Results

- **Detections**: header with the count "`n` of `total` at score ≥ 0.50". One row per detection: swatch, class, score (mono), box `[x0, y0, x1, y1]` (mono, small). Rows below the threshold stay in the list at 55 % opacity. Hovering or focusing a row highlights its box on the canvas.
- **Segmentation**: one row per class from `pixel_share`: swatch, class, percent (1 decimal), and a thin bar scaled to the largest share. Clicking a row isolates that class (`aria-pressed`, `--tide-soft` fill), and clicking again or **Show all classes** clears it. Hovering previews the isolation. Empty: "No organism pixels in this image."
- **Downloads** under Segmentation:
  - **Overlay PNG**: composite of the current view at the original size via `canvas.toBlob`, named `<id>_marinenet.png`.
  - **Results JSON**: the raw API response minus `class_map_png`, plus `{source, threshold}`, named `<id>_marinenet.json`.

## Accessibility

- Canvases have `role="img"` and an `aria-label` that names the view and image.
- The HUD is an `aria-live="polite"` region that announces "Running MarineNet" and then "Done: n detections".
- All controls work by keyboard. Focus moves to **Try again** when the error state appears.

## Tests

- `api.test.ts`: success parse, timeout → `timeout`, 413 → `too-large`, network failure → `network`. Mock `fetch`.
- `render.test.ts`: perimeter trace math, box reveal progress, threshold filtering, `only` filtering.
- `classmap.test.ts`: decoding from a synthetic `ImageData`, shares, edge detection on a tiny map.
- `Predict.test.tsx`: clicking a thumbnail loads the photo without calling the model, Predict starts a run (mock `predict`), the skeleton shows, and then rows render. Starting a second run aborts the first. The error state shows Try again.

## Acceptance criteria

1. With the backend running (or a mocked `VITE_API_URL` server), picking any curated photo or uploading one shows scan → reveal → results, with no flicker and no jump of the scan line.
2. All four modes, compare, both sliders, hover, isolate and downloads behave as specified, and none of them triggers a request.
3. Errors: server down → error state with working Try again. A 12 MB file is rejected client-side. A `.gif` is rejected client-side.
4. Switching photos mid-run never shows the old result.
5. Reduced motion is respected.
6. At 400px wide: no horizontal scroll, the mode control wraps to 2×2, and the panes stack.
7. Typecheck, tests and build pass.
