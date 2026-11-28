import { useState } from 'react'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export default function App() {
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  async function predict() {
    if (!file) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const body = new FormData()
      body.append('file', file)
      const res = await fetch(`${API}/predict`, { method: 'POST', body })
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
      setResult(await res.json())
    } catch (e) {
      setError(String(e.message || e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h1>MarineNet demo</h1>
      <input type="file" accept="image/jpeg,image/png"
             onChange={(e) => setFile(e.target.files[0] || null)} />
      <button onClick={predict} disabled={!file || busy}>Predict</button>

      {busy && <p>Running…</p>}
      {error && <p>Error: {error}</p>}

      {result && (
        <div>
          <img src={`data:image/png;base64,${result.overlay}`} alt="overlay" />

          <h2>Top 5 detections</h2>
          <ol>
            {result.top5_detections.map((d, i) => (
              <li key={i}>{d.class}: {d.score.toFixed(3)} [{d.box.join(', ')}]</li>
            ))}
          </ol>

          <h2>Top 5 classes by area</h2>
          <ol>
            {result.top5_segmentation.map((s, i) => (
              <li key={i}>{s.class}: {s.pixel_share}%</li>
            ))}
          </ol>

          <p>Forward: {result.timing_ms.forward} ms, total: {result.timing_ms.total} ms</p>
        </div>
      )}
    </div>
  )
}
