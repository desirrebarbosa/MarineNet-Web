export type Metric = number | null // null renders as "—"

export type Column = 'map50' | 'map5095' | 'miou'

export interface DatasetRow {
  id: 'jodd-seg' | 'ruod' | 'suim'
  name: string
  note: string
  map50: Metric | 'n/a' // 'n/a' = the dataset has no such labels
  map5095: Metric | 'n/a'
  miou: Metric | 'n/a'
}

/** Values are fractions in 0-1. Fill in a number here to publish it. */
export const ROWS: DatasetRow[] = [
  { id: 'jodd-seg', name: 'JODD-Seg', note: 'Deep-sea, boxes and masks, 20 classes', map50: null, map5095: null, miou: null },
  { id: 'ruod', name: 'RUOD', note: 'Underwater detection, boxes only', map50: null, map5095: null, miou: 'n/a' },
  { id: 'suim', name: 'SUIM', note: 'Underwater segmentation, masks only', map50: 'n/a', map5095: 'n/a', miou: null },
]

export const DEFINITIONS: { term: string; text: string }[] = [
  {
    term: 'mAP@0.5',
    text: 'Mean average precision with a box counted as correct at IoU 0.5 or higher, averaged over classes.',
  },
  {
    term: 'mAP@0.5:0.95',
    text: 'The COCO metric: mAP averaged over IoU thresholds from 0.5 to 0.95 in steps of 0.05.',
  },
  {
    term: 'mIoU',
    text: 'Intersection over union between predicted and true pixels, per class, then averaged.',
  },
]

export interface Formatted {
  text: string
  /** true when the dataset has no such labels */
  na: boolean
}

/** Formats a cell: 0.6234 -> "62.3", null -> "—", 'n/a' -> "no boxes" / "no masks" by column. */
export function formatMetric(value: Metric | 'n/a', column: Column): Formatted {
  if (value === 'n/a') return { text: column === 'miou' ? 'no masks' : 'no boxes', na: true }
  if (value === null) return { text: '—', na: false }
  return { text: (value * 100).toFixed(1), na: false }
}

export function getRow(rows: DatasetRow[], id: DatasetRow['id']): DatasetRow {
  const row = rows.find((r) => r.id === id)
  if (!row) throw new Error(`Unknown dataset row: ${id}`)
  return row
}
