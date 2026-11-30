import { PageHead } from '../components/PageHead'
import { usePageTitle } from '../lib/usePageTitle'
import { DEFINITIONS, ROWS, formatMetric, getRow, type Column, type DatasetRow } from '../content/metrics'
import './Performance.css'

const COLUMNS: { key: Column; label: string }[] = [
  { key: 'map50', label: 'mAP@0.5 (%)' },
  { key: 'map5095', label: 'mAP@0.5:0.95 (%)' },
  { key: 'miou', label: 'mIoU (%)' },
]

export function MetricCards({ rows = ROWS }: { rows?: DatasetRow[] }) {
  const jodd = getRow(rows, 'jodd-seg')
  return (
    <div className="perf-cards">
      <div className="perf-panel metric">
        <span className="k">Detection · JODD-Seg</span>
        <span className="v">{formatMetric(jodd.map50, 'map50').text}</span>
        <span className="d">mAP@0.5 over 20 classes</span>
      </div>
      <div className="perf-panel metric">
        <span className="k">Segmentation · JODD-Seg</span>
        <span className="v">{formatMetric(jodd.miou, 'miou').text}</span>
        <span className="d">mIoU over 20 classes, background excluded</span>
      </div>
    </div>
  )
}

export function ResultsTable({ rows = ROWS }: { rows?: DatasetRow[] }) {
  return (
    <div className="perf-panel tbl-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Dataset</th>
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" className="num">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row" className="ds">
                {row.name}
                <small>{row.note}</small>
              </th>
              {COLUMNS.map((c) => {
                const f = formatMetric(row[c.key], c.key)
                return (
                  <td key={c.key} className={f.na ? 'na' : 'num'}>
                    {f.text}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Performance() {
  usePageTitle('Performance')
  return (
    <div className="wrap perf">
      <PageHead title="Performance" />
      <MetricCards />
      <ResultsTable />
      <dl className="defs">
        {DEFINITIONS.map((d) => (
          <div key={d.term}>
            <dt>{d.term}</dt>
            <dd>{d.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
