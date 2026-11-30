import { PageHead } from '../components/PageHead'
import { ABSTRACT } from '../content/abstract'
import { usePageTitle } from '../lib/usePageTitle'
import './About.css'

type AbstractContent = { paragraphs: string[]; isPlaceholder: boolean }

export function AbstractSection({ abstract }: { abstract: AbstractContent }) {
  return (
    <>
      <h2>
        Abstract
        {abstract.isPlaceholder && (
          <>
            {' '}
            <span className="pending">replace with manuscript text</span>
          </>
        )}
      </h2>
      {abstract.paragraphs.map((text, i) => (
        <p className="abstract" key={i}>
          {text}
        </p>
      ))}
    </>
  )
}

export default function About() {
  usePageTitle('About')
  return (
    <div className="wrap">
      <div className="about-prose">
        <PageHead title="About" />
        <AbstractSection abstract={ABSTRACT} />
      </div>
    </div>
  )
}
