import type { ReactNode } from 'react'

interface ButtonProps {
  variant?: 'primary' | 'ghost'
  size?: 'm' | 's'
  href?: string
  onClick?: () => void
  disabled?: boolean
  children: ReactNode
}

export function Button({ variant = 'primary', size = 'm', href, onClick, disabled, children }: ButtonProps) {
  const className = `btn btn-${variant}${size === 's' ? ' btn-s' : ''}`
  if (href !== undefined) {
    return (
      <a className={className} href={href}>
        {children}
      </a>
    )
  }
  return (
    <button type="button" className={className} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}
