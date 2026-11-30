import type { View } from '../../lib/render'

export type Mode = 'combined' | 'det' | 'seg' | 'split'

export interface PaneSpec {
  key: string
  gt: boolean
  view: View
  label: string | null
}

const VIEW_NAME: Record<View, string> = {
  combined: 'Detection and segmentation',
  det: 'Detection',
  seg: 'Segmentation',
}

export function panesFor(mode: Mode, compare: boolean): PaneSpec[] {
  const views: { view: View; name: string | null }[] =
    mode === 'split'
      ? [
          { view: 'det', name: 'Detection' },
          { view: 'seg', name: 'Segmentation' },
        ]
      : [{ view: mode, name: null }]
  const sources = compare
    ? [
        { gt: false, name: 'Prediction' },
        { gt: true, name: 'Ground truth' },
      ]
    : [{ gt: false, name: null }]
  const out: PaneSpec[] = []
  for (const s of sources) {
    for (const v of views) {
      const label = [s.name, v.name].filter(Boolean).join(' · ') || null
      out.push({ key: `${s.gt ? 'gt' : 'pr'}-${v.view}`, gt: s.gt, view: v.view, label })
    }
  }
  return out
}

export function paneAriaLabel(pane: PaneSpec, imageName: string): string {
  return `${pane.label ?? VIEW_NAME[pane.view]} for ${imageName}`
}
