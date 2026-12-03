import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import './splash.css'

const SEEN_KEY = 'marinenet:splash-seen'
const PLAY_MS = 3400
const STILL_MS = 700
const FADE_MS = 450

function alreadySeen(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

function markSeen() {
  try {
    sessionStorage.setItem(SEEN_KEY, '1')
  } catch {
    // Storage can be unavailable; the splash then simply shows on every load.
  }
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const LETTERS = [...'Marine'].map((c) => ({ c, net: false })).concat([...'Net'].map((c) => ({ c, net: true })))

export function Splash() {
  const [stage, setStage] = useState<'on' | 'leaving' | 'gone'>(() => (alreadySeen() ? 'gone' : 'on'))

  useEffect(() => {
    if (stage !== 'on') return
    markSeen()
    const leave = () => setStage('leaving')
    const t = setTimeout(leave, reducedMotion() ? STILL_MS : PLAY_MS)
    window.addEventListener('keydown', leave)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', leave)
    }
  }, [stage])

  useEffect(() => {
    if (stage !== 'leaving') return
    const t = setTimeout(() => setStage('gone'), reducedMotion() ? 0 : FADE_MS)
    return () => clearTimeout(t)
  }, [stage])

  if (stage === 'gone') return null

  return (
    <div
      className={`splash${stage === 'leaving' ? ' leaving' : ''}`}
      data-testid="splash"
      aria-hidden="true"
      onClick={() => setStage('leaving')}
    >
      <div className="splash-lock">
        <svg className="splash-mark" viewBox="0 0 32 32">
          <defs>
            <linearGradient id="splash-scan" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#45D8E5" stopOpacity="0" />
              <stop offset="1" stopColor="#45D8E5" stopOpacity=".45" />
            </linearGradient>
            <clipPath id="splash-inside">
              <rect x="3" y="3" width="26" height="26" rx="1" />
            </clipPath>
          </defs>
          <g className="frame" fill="none" stroke="#0B6F80" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            {['M3 10V3h7', 'M22 3h7v7', 'M29 22v7h-7', 'M10 29H3v-7'].map((d, i) => (
              <path key={d} d={d} pathLength={1} style={{ '--i': i } as CSSProperties} />
            ))}
          </g>
          <g className="swim">
            <path
              className="fish"
              pathLength={1}
              d="M7.7 20.7C7.1 18.5 7 15.5 8.9 12.6c.8-1.2 1.8-1.5 2.8-1.4 2.8.4 4.1 3.3 5.3 5.3 1.8 3 3.6 5.2 5.1 5.2 2.1 0 2.9-7.2 2.9-11.5-5 3.3-12.5 7.3-17.3 10.5z"
              fill="#D8ECEF"
              stroke="#0C2233"
              strokeWidth="1.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <g transform="rotate(20 9.8 14.4)">
              <ellipse className="eye" cx="9.8" cy="14.4" rx=".5" ry=".85" fill="#0C2233" />
            </g>
            <path
              className="mouth"
              pathLength={1}
              d="M7.9 17.2l1.4-.1"
              fill="none"
              stroke="#0C2233"
              strokeWidth="1"
              strokeLinecap="round"
            />
          </g>
          <g clipPath="url(#splash-inside)">
            <g className="scan">
              <rect x="0" y="-6" width="32" height="6" fill="url(#splash-scan)" />
              <rect x="0" y="-.35" width="32" height=".7" fill="#A0F5FC" />
            </g>
          </g>
        </svg>
        <div className="splash-word">
          <span className="splash-inner">
            {LETTERS.map(({ c, net }, i) => (
              <span key={i} className={net ? 'net' : undefined} style={{ '--i': i } as CSSProperties}>
                {c}
              </span>
            ))}
          </span>
        </div>
      </div>
    </div>
  )
}
