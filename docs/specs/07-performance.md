# 07 · Performance

Branch `spec/07-performance`, based on `spec/01-foundation`. Fills `src/pages/Performance.tsx` (+ `Performance.css`) and `src/content/metrics.ts`.

## Data (`src/content/metrics.ts`)

```ts
export type Metric = number | null;           // null renders as "—"
export interface DatasetRow {
  id: 'jodd-seg' | 'ruod' | 'suim';
  name: string;
  note: string;
  map50: Metric | 'n/a';                       // 'n/a' = the dataset has no such labels
  map5095: Metric | 'n/a';
  miou: Metric | 'n/a';
}
export const ROWS: DatasetRow[] = [
  { id: 'jodd-seg', name: 'JODD-Seg', note: 'Deep-sea, boxes and masks, 20 classes', map50: null, map5095: null, miou: null },
  { id: 'ruod', name: 'RUOD', note: 'Underwater detection, boxes only', map50: null, map5095: null, miou: 'n/a' },
  { id: 'suim', name: 'SUIM', note: 'Underwater segmentation, masks only', map50: 'n/a', map5095: 'n/a', miou: null },
];
```

Values are fractions in 0–1 and display as percentages with 1 decimal (`0.6234` → `62.3`). The column headers say the unit.

## Content

- H1 "Performance". No subtitle.
- Two metric cards (white panels): "Detection · JODD-Seg" (mAP@0.5, described as "mAP@0.5 over 20 classes") and "Segmentation · JODD-Seg" (mIoU, "mIoU over 20 classes, background excluded"). The value is large mono. `null` → "—".
- Table in a white panel, with horizontal scroll inside the panel on narrow screens:
  - Columns: Dataset | mAP@0.5 (%) | mAP@0.5:0.95 (%) | mIoU (%). Numbers right-aligned in mono.
  - The dataset cell has the name in bold and the note below it.
  - `'n/a'` cells show "no boxes" (detection columns) or "no masks" (mIoU column) in `--ink-2`.
  - Even rows have a `--page` fill. No borders.
- Definitions list below the table:
  - mAP@0.5: "Mean average precision with a box counted as correct at IoU 0.5 or higher, averaged over classes."
  - mAP@0.5:0.95: "The COCO metric: mAP averaged over IoU thresholds from 0.5 to 0.95 in steps of 0.05."
  - mIoU: "Intersection over union between predicted and true pixels, per class, then averaged."

## Acceptance criteria

1. Matches the Performance view of the design.
2. Unit tests: formatting (`null` → "—", `0.6234` → "62.3", `'n/a'` → "no boxes"/"no masks" by column), and the cards read from the JODD-Seg row.
3. Filling in a number in `metrics.ts` is the only change needed to publish results.
4. Typecheck, tests and build pass.
