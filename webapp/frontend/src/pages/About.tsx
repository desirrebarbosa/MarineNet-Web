import { PageHead } from '../components/PageHead'
import { usePageTitle } from '../lib/usePageTitle'

export default function About() {
  usePageTitle('About')
  return (
    <div className="wrap">
      <PageHead title="About">
        <p>The About page is coming.</p>
      </PageHead>
    </div>
  )
}
