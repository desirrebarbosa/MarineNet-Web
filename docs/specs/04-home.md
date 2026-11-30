# 04 · Home

Branch `spec/04-home`, based on `spec/03-curated-data`. Fills `src/pages/Home.tsx` (+ `Home.css`) and `src/lib/demo.ts`.

## Content (copy exactly)

- **Hero, left column**
  - H1: "Detect and segment life in the <span>deep sea</span>." The span is in `--tide`.
  - Lede: "MarineNet looks at a deep-sea photo once and returns two answers: a box around each organism, and the exact pixels it covers. Twenty classes, from squat lobsters to comb jellies."
  - Buttons: **Start** (primary, arrow icon, `#predict`) and **Read the abstract** (ghost, `#about`).
- **Hero, right column**: the demo figure (below).
- **Steps** (three columns from 820px, numbered 1–3 because they are a real sequence):
  1. "Pick or upload a photo" / "Start from a curated JODD-Seg test image, or drop in your own JPG or PNG."
  2. "One pass, two tasks" / "Done by MarineNet."
  3. "Results" / "Show boxes, masks, both, or side by side."
- No metric strip on Home.

Layout: two columns from 980px (`1fr 1.08fr`), stacked below. The hero is sized to its content, not to the viewport.

## Demo figure

A dark `--abyss` panel (radius 18px, soft drop shadow) with a canvas stage and a caption bar.

- Source: the **first image of the curated manifest** and its **ground truth** (GT class map and GT boxes). There is no stored prediction, so the caption reads `<image id> · annotations`.
- Three renderings: **Both** (masks at 42 % opacity + boxes with class labels), **Boxes**, and **Masks** (image dimmed by `rgba(7,26,42,.35)`, masks at 60 %). They cross-fade (opacity 600ms, `--ease-out`).
- **On first load**, play one scan-and-reveal on "Both", then start cycling Both → Boxes → Masks every 2.8 s. Use the same motion language as Predict (spec 05): a 1.15 s cyan scan sweep with the image dimmed, then an 850ms reveal where masks appear behind the line and each box traces its outline as the line reaches it.
- The caption bar has three small mono pill buttons (Both, Boxes, Masks, `aria-pressed`). Clicking one stops the cycle and shows that view.
- `prefers-reduced-motion`: no scan, no reveal, no auto-cycle. Show "Both" at rest, and the pills still switch.
- The canvas has `role="img"` and an `aria-label` naming the view.
- Pause the cycle while the tab is hidden (`visibilitychange`).

`src/lib/demo.ts` holds the small drawing code for this figure: image, mask layer from an indexed PNG, boxes with labels, scan band and reveal. It decodes the GT PNG by drawing it to an offscreen canvas and reading the red channel. Keep it self-contained. Spec 05 owns the full renderer, and after both merge a follow-up may unify them. Do not import from `pages/Predict`.

## Acceptance criteria

1. Copy matches this spec word for word.
2. The demo plays one scan-and-reveal, then cycles. The pills work, and reduced motion is respected.
3. If `manifest.json` fails to load, the figure shows a quiet dark panel with no error text, and the rest of the page still works.
4. At 400px wide everything stacks with no horizontal scroll, and the demo keeps the image's aspect ratio.
5. Unit test for the pure parts of `demo.ts` (for example class-map decoding from an `ImageData`, and the reveal progress → box trace fraction).
