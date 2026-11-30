import { useId } from 'react'
import type { CSSProperties } from 'react'

interface RangeFieldProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  format?: (value: number) => string
  disabled?: boolean
}

export function RangeField({ label, value, min, max, step, onChange, format, disabled }: RangeFieldProps) {
  const id = useId()
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0
  return (
    <div className="range">
      <div className="row">
        <label className="lbl" htmlFor={id}>
          {label}
        </label>
        <output htmlFor={id}>{format ? format(value) : String(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--p': `${pct}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}
