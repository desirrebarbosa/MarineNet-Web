import type { Route } from '../lib/router'
import { Brand } from './Brand'

const NAV: { route: Route; label: string }[] = [
  { route: 'home', label: 'Home' },
  { route: 'predict', label: 'Predict' },
  { route: 'performance', label: 'Performance' },
  { route: 'about', label: 'About' },
]

export function Header({ route }: { route: Route }) {
  return (
    <header className="top">
      <div className="wrap">
        <Brand />
        <nav className="nav" aria-label="Pages">
          {NAV.map((item) => (
            <a
              key={item.route}
              href={`#${item.route}`}
              aria-current={item.route === route ? 'page' : undefined}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  )
}
