import { usePageTitle } from '../lib/usePageTitle'

export default function Home() {
  usePageTitle()
  return (
    <div className="wrap">
      <div className="page-head">
        <div>
          <h1 style={{ fontSize: 'clamp(2.3rem, 5.4vw, 3.9rem)' }}>
            Detect and segment life in the <span style={{ color: 'var(--tide)' }}>deep sea</span>.
          </h1>
          <p>The Home page is coming.</p>
        </div>
      </div>
    </div>
  )
}
