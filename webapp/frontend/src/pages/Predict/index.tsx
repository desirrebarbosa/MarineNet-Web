import { PageHead } from '../../components/PageHead'
import { usePageTitle } from '../../lib/usePageTitle'

export default function Predict() {
  usePageTitle('Predict')
  return (
    <div className="wrap">
      <PageHead title="Predict">
        <p>Detection and segmentation run together. This page is coming.</p>
      </PageHead>
    </div>
  )
}
