import { PageHead } from '../components/PageHead'
import { usePageTitle } from '../lib/usePageTitle'

export default function Performance() {
  usePageTitle('Performance')
  return (
    <div className="wrap">
      <PageHead title="Performance">
        <p>The Performance page is coming.</p>
      </PageHead>
    </div>
  )
}
