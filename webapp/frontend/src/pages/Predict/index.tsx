import { useCallback, useEffect, useRef, useState } from 'react'
import { PageHead } from '../../components/PageHead'
import { loadManifest } from '../../lib/curated'
import type { CuratedImage } from '../../lib/curated'
import { usePageTitle } from '../../lib/usePageTitle'
import type { Mode } from './panes'
import { Results } from './Results'
import { SourcePanel } from './SourcePanel'
import type { Source } from './SourcePanel'
import { validateUpload } from './upload'
import { useRun } from './useRun'
import { Viewer } from './Viewer'
import './predict.css'

export default function Predict() {
  usePageTitle('Predict')
  const run = useRun()
  const { state } = run

  const [source, setSource] = useState<Source>('curated')
  const [images, setImages] = useState<CuratedImage[] | null>(null)
  const [manifestFailed, setManifestFailed] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const [mode, setMode] = useState<Mode>('combined')
  const [compare, setCompare] = useState(false)
  const [threshold, setThreshold] = useState(0.5)
  const [opacityPct, setOpacityPct] = useState(45)
  const [isolated, setIsolated] = useState<number | null>(null)
  const [hotClass, setHotClass] = useState<number | null>(null)
  const [hotDet, setHotDet] = useState<number | null>(null)

  const { load, start, cancel } = run
  const resetFocus = () => {
    setIsolated(null)
    setHotClass(null)
    setHotDet(null)
  }
  useEffect(() => {
    setIsolated(null)
    setHotClass(null)
    setHotDet(null)
  }, [state.result])

  const sourceRef = useRef<Source>('curated')
  useEffect(() => {
    sourceRef.current = source
  }, [source])
  useEffect(() => {
    let cancelled = false
    loadManifest().then(
      (m) => {
        if (cancelled) return
        setImages(m.images)
        if (m.images.length) {
          setSelectedId(m.images[0].id)
          if (sourceRef.current === 'curated') load({ kind: 'curated', image: m.images[0] })
        }
      },
      () => {
        if (!cancelled) setManifestFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [load])

  const pick = useCallback(
    (image: CuratedImage) => {
      setSelectedId(image.id)
      resetFocus()
      load({ kind: 'curated', image })
    },
    [load],
  )

  const changeSource = useCallback(
    (next: Source) => {
      setSource(next)
      setLocalError(null)
      resetFocus()
      if (next === 'curated') {
        const image = images?.find((i) => i.id === selectedId) ?? images?.[0]
        if (image) load({ kind: 'curated', image })
      } else {
        setCompare(false)
        cancel()
      }
    },
    [images, selectedId, load, cancel],
  )

  const takeFile = useCallback(
    (file: File) => {
      const problem = validateUpload(file)
      setSource('upload')
      setCompare(false)
      setLocalError(problem)
      resetFocus()
      if (problem) {
        cancel()
        return
      }
      load({ kind: 'upload', file })
    },
    [load, cancel],
  )

  const takeFileRef = useRef(takeFile)
  useEffect(() => {
    takeFileRef.current = takeFile
  }, [takeFile])
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = e.clipboardData?.files?.[0]
      if (file) {
        e.preventDefault()
        takeFileRef.current(file)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const running = state.phase === 'loading' || state.phase === 'reveal'
  const showResults = state.phase !== 'idle' && state.phase !== 'ready' && state.phase !== 'error'
  const runPredict = () => {
    if (state.request && !running) {
      resetFocus()
      start(state.request)
    }
  }
  const uploadError = localError ?? state.rejection

  return (
    <div className="wrap">
      <PageHead title="Predict">
        <p>Detection and segmentation run together. Choose how you want to see them.</p>
      </PageHead>

      <div className="predict">
        <SourcePanel
          source={source}
          onSource={changeSource}
          images={images}
          imagesFailed={manifestFailed}
          selectedId={selectedId}
          running={running && source === 'curated'}
          canPredict={state.request !== null && state.phase !== 'error'}
          predicting={running}
          onPredict={runPredict}
          onPick={pick}
          onFile={takeFile}
          uploadError={uploadError}
        />
        <div className="predict-main">
          <Viewer
            run={run}
            source={source}
            manifestFailed={manifestFailed}
            mode={mode}
            onMode={setMode}
            compare={compare}
            onCompare={setCompare}
            threshold={threshold}
            onThreshold={(v) => setThreshold(Math.round(v * 100) / 100)}
            opacityPct={opacityPct}
            onOpacity={setOpacityPct}
            only={isolated ?? hotClass}
            hot={hotDet}
            onPickClass={(label) => {
              setIsolated(label === null || label === isolated ? null : label)
              setHotClass(null)
            }}
            onExplore={() => changeSource('curated')}
          />
          {showResults ? (
            <Results
              phase={state.phase}
              photo={state.photo}
              result={state.result}
              source={source}
              mode={mode}
              threshold={threshold}
              opacityPct={opacityPct}
              isolated={isolated}
              onIsolate={(label) => {
                setIsolated(label)
                setHotClass(null)
              }}
              onHotDetection={setHotDet}
              onHotClass={setHotClass}
            />
          ) : null}
        </div>
      </div>
    </div>
  )
}
