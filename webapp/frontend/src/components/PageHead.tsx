import type { ReactNode } from 'react'

/** Page heading block shared by the placeholder pages. */
export function PageHead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  )
}
