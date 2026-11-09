import type { CSSProperties } from 'react'

interface Props {
  id: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}

/** Slider con relleno verde que sigue al pulgar y un pulgar que crece al arrastrar. */
export function Slider({ id, value, min, max, step, onChange }: Props) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <input
      id={id}
      type="range"
      className="slider"
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ '--p': `${pct}%` } as CSSProperties}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  )
}
