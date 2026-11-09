import { useState } from 'react'

interface Props {
  value: number | null
  onChange: (value: number | null) => void
  label: string
  placeholder?: string
  className?: string
}

function parse(text: string): number | null {
  const n = Number.parseFloat(text.trim().replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/** Celda numérica compacta para tablas de series. Vacío = null. */
export function CellInput({ value, onChange, label, placeholder, className = '' }: Props) {
  const [text, setText] = useState(value === null ? '' : String(value))
  const [prev, setPrev] = useState(value)

  if (value !== prev) {
    setPrev(value)
    if (parse(text) !== value) setText(value === null ? '' : String(value))
  }

  return (
    <input
      className={`input px-1 text-center ${className}`}
      inputMode="decimal"
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        setText(e.target.value)
        onChange(parse(e.target.value))
      }}
    />
  )
}
