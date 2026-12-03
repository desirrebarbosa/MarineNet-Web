import { useState } from 'react'
import type { CSSProperties } from 'react'
import { CLASS_COLORS } from '../../lib/classes'
import { downloadJson, downloadOverlay } from './exports'
import type { ResultsSource } from './exports'
import type { Mode } from './panes'
import type { Photo, Phase, RunResult } from './useRun'
import './results.css'

interface ResultsProps {
  phase: Phase
  photo: Photo | null
  result: RunResult | null
  source: ResultsSource
  mode: Mode
  threshold: number
  opacityPct: number
  isolated: number | null
  onIsolate: (label: number | null) => void
  onHotDetection: (index: number | null) => void
  onHotClass: (label: number | null) => void
}

const rowDelay = (i: number) => ({ '--i': Math.min(i, 8) }) as CSSProperties

function Skeleton({ rows }: { rows: number }) {
  return (
    <ul className="rows" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i}>
          <div className="sk" style={{ '--i': i } as CSSProperties} />
        </li>
      ))}
    </ul>
  )
}

const DownloadIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path
      d="M10 3v10m0 0-4-4m4 4 4-4M4 16h12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

export function Results(props: ResultsProps) {
  const { phase, photo, result, threshold, isolated } = props
  const [savedNote, setSavedNote] = useState<{ result: RunResult | null; text: string }>({ result: null, text: '' })
  const saved = savedNote.result === result ? savedNote.text : ''
  const setSaved = (text: string) => setSavedNote({ result, text })
  const waiting = phase === 'loading' || phase === 'reveal'
  const done = phase === 'done' && result !== null && photo !== null

  const shares = result?.response.segmentation?.pixel_share ?? []
  const maxShare = shares[0]?.percent ?? 1
  const names = result?.names

  const savePng = () => {
    if (!photo || !result) return
    downloadOverlay(photo, result, {
      mode: props.mode,
      threshold,
      opacity: props.opacityPct / 100,
      only: isolated,
    }).then(
      (name) => setSaved(`Saved ${name}`),
      () => setSaved('Could not save the PNG.'),
    )
  }
  const saveJson = () => {
    if (!photo || !result) return
    setSaved(`Saved ${downloadJson(photo, result, props.source, threshold)}`)
  }

  let detCount = ''
  if (waiting) detCount = 'Waiting for the model'
  else if (done) {
    const shown = result.boxes.filter((b) => (b.score ?? 0) >= threshold).length
    detCount = `${shown} of ${result.boxes.length} at score ≥ ${threshold.toFixed(2)}`
  }

  return (
    <div className="results">
      <section className="panel res" aria-label="Detections">
        <div className="res-h">
          <h2>Detections</h2>
          <span className="small">{detCount}</span>
        </div>
        {done && result.boxes.length ? <p className="small hint">Click a row, a box or a mask on the image to show only that class. Click it again to show all.</p> : null}
        {waiting ? <Skeleton rows={4} /> : null}
        {done ? (
          result.boxes.length ? (
            <ul className="rows">
              {result.boxes.map((b, i) => (
                <li key={i} className="in" style={rowDelay(i)}>
                  <button
                    type="button"
                    className={`rowbtn${(b.score ?? 0) < threshold ? ' below' : ''}`}
                    aria-pressed={isolated === b.label}
                    onClick={() => props.onIsolate(isolated === b.label ? null : b.label)}
                    onMouseEnter={() => props.onHotDetection(i)}
                    onMouseLeave={() => props.onHotDetection(null)}
                    onFocus={() => props.onHotDetection(i)}
                    onBlur={() => props.onHotDetection(null)}
                  >
                    <span className="sw" style={{ background: CLASS_COLORS[b.label] }} />
                    <span className="cls">{names?.[b.label] ?? b.label}</span>
                    <span className="val">{(b.score ?? 0).toFixed(2)}</span>
                    <span className="sub">[{b.box.map((v) => Math.round(v)).join(', ')}]</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">The model found no organisms in this image.</p>
          )
        ) : null}
      </section>

      <section className="panel res" aria-label="Segmentation">
        <div className="res-h">
          <h2>Segmentation</h2>
          {isolated !== null ? (
            <button type="button" className="btn btn-ghost btn-s" onClick={() => props.onIsolate(null)}>
              Show all classes
            </button>
          ) : null}
        </div>
        {waiting ? <Skeleton rows={3} /> : null}
        {done ? (
          shares.length ? (
            <ul className="rows">
              {shares.map((s, i) => (
                <li key={s.label} className="in" style={rowDelay(i)}>
                  <button
                    type="button"
                    className={`rowbtn${isolated === s.label ? ' on' : ''}`}
                    aria-pressed={isolated === s.label}
                    onClick={() => props.onIsolate(isolated === s.label ? null : s.label)}
                    onMouseEnter={() => props.onHotClass(s.label)}
                    onMouseLeave={() => props.onHotClass(null)}
                  >
                    <span className="sw" style={{ background: CLASS_COLORS[s.label] }} />
                    <span className="cls">{names?.[s.label] ?? s.class}</span>
                    <span className="val">{s.percent.toFixed(1)}%</span>
                    <span className="bar">
                      <i
                        style={{
                          width: `${((s.percent / maxShare) * 100).toFixed(1)}%`,
                          background: CLASS_COLORS[s.label],
                        }}
                      />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">No organism pixels in this image.</p>
          )
        ) : null}
        <div className="dl">
          <button type="button" className="btn btn-ghost btn-s" disabled={!done} onClick={savePng}>
            <DownloadIcon />
            Overlay PNG
          </button>
          <button type="button" className="btn btn-ghost btn-s" disabled={!done} onClick={saveJson}>
            <DownloadIcon />
            Results JSON
          </button>
          <span className="small" aria-live="polite">
            {saved}
          </span>
        </div>
      </section>
    </div>
  )
}
