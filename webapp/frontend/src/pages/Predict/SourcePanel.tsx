import { useId, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { Segmented } from '../../components/Segmented'
import { curatedUrl } from '../../lib/curated'
import type { CuratedImage } from '../../lib/curated'
import './source.css'

export type Source = 'curated' | 'upload'

interface SourcePanelProps {
  source: Source
  onSource: (source: Source) => void
  /** null until the manifest has loaded */
  images: CuratedImage[] | null
  imagesFailed: boolean
  selectedId: string | null
  /** the selected curated photo is being processed */
  running: boolean
  onPick: (image: CuratedImage) => void
  onFile: (file: File) => void
  /** message under the drop zone */
  uploadError: string | null
}

const InfoIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M8 7v4M8 4.6v.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
)

const LockIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="7" width="10" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
)

export function SourcePanel({
  source,
  onSource,
  images,
  imagesFailed,
  selectedId,
  running,
  onPick,
  onFile,
  uploadError,
}: SourcePanelProps) {
  const inputId = useId()
  const [over, setOver] = useState(false)

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // so the same file can be chosen again
    if (file) onFile(file)
  }
  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault()
    setOver(false)
    const file = e.dataTransfer.files[0]
    if (file) onFile(file)
  }
  const onDrag = (e: DragEvent<HTMLLabelElement>, on: boolean) => {
    e.preventDefault()
    setOver(on)
  }

  return (
    <aside className="panel side" aria-label="Image source">
      <Segmented
        ariaLabel="Source"
        value={source}
        onChange={onSource}
        options={[
          { value: 'curated', label: 'Curated set' },
          { value: 'upload', label: 'Upload' },
        ]}
      />

      {source === 'curated' ? (
        <div className="side-body">
          {images ? (
            <div className="thumbs">
              {images.map((img, i) => {
                const on = img.id === selectedId
                return (
                  <button
                    key={img.id}
                    type="button"
                    className={`thumb${on && running ? ' running' : ''}`}
                    aria-label={`Test photo ${i + 1}`}
                    aria-pressed={on}
                    onClick={() => onPick(img)}
                  >
                    <img src={curatedUrl(img.file)} alt="" loading="lazy" />
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="empty" role={imagesFailed ? 'alert' : undefined}>
              {imagesFailed ? 'The test photos could not be loaded. You can still upload your own.' : 'Loading test photos'}
            </p>
          )}
          <p className="note">
            <InfoIcon />
            <span>
              Test photos from JODD-Seg. Pick one and MarineNet detects and segments it live. Ground truth is there to
              compare.
            </span>
          </p>
        </div>
      ) : (
        <div className="side-body">
          <label
            className={`drop${over ? ' over' : ''}`}
            htmlFor={inputId}
            onDragEnter={(e) => onDrag(e, true)}
            onDragOver={(e) => onDrag(e, true)}
            onDragLeave={(e) => onDrag(e, false)}
            onDrop={onDrop}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <strong>Drop a photo here</strong>
            <span className="small muted">or choose a file, or paste with Ctrl+V</span>
          </label>
          <input
            id={inputId}
            className="vh"
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            onChange={onInput}
          />
          {uploadError ? (
            <p className="err-inline" role="alert">
              {uploadError}
            </p>
          ) : null}
          <p className="note">
            <LockIcon />
            <span>JPG or PNG, up to 10 MB. Your image is processed and discarded.</span>
          </p>
        </div>
      )}
    </aside>
  )
}
