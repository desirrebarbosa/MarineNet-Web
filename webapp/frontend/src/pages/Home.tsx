import { Button } from '../components/Button'
import { usePageTitle } from '../lib/usePageTitle'
import { HomeDemo } from './HomeDemo'
import './Home.css'

const STEPS = [
  { title: 'Pick or upload a photo', text: 'Start from a curated JODD-Seg test image, or drop in your own JPG or PNG.' },
  { title: 'One pass, two tasks', text: 'Done by MarineNet.' },
  { title: 'Results', text: 'Show boxes, masks, both, or side by side.' },
]

export default function Home() {
  usePageTitle()
  return (
    <div className="wrap">
      <div className="hero">
        <div>
          <h1>
            Detect and segment life in the <span>deep sea</span>.
          </h1>
          <p className="lede">
            MarineNet looks at a deep-sea photo once and returns two answers: a box around each organism, and the exact
            pixels it covers. Twenty classes, from squat lobsters to comb jellies.
          </p>
          <div className="cta">
            <Button href="#predict">
              Start
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M4 10h12m-5-5 5 5-5 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Button>
            <Button variant="ghost" href="#about">
              Read the abstract
            </Button>
          </div>
        </div>
        <HomeDemo />
      </div>

      <ol className="steps">
        {STEPS.map((s, i) => (
          <li className="step" key={s.title}>
            <span className="n" aria-hidden="true">
              {i + 1}
            </span>
            <h2>{s.title}</h2>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}
