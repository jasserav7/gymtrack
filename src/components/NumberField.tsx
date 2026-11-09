import { useState } from 'react'

interface Props {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  suffix?: string
  hint?: string
}

/** Campo numérico que acepta coma o punto decimal y no pelea con el usuario mientras escribe. */
export function NumberField({ id, label, value, onChange, min, max, suffix, hint }: Props) {
  const [text, setText] = useState(String(value))
  const [prevValue, setPrevValue] = useState(value)

  // Si el valor cambia desde fuera (ej. otro control), se refleja en el texto sin usar un efecto.
  if (value !== prevValue) {
    setPrevValue(value)
    if (parse(text) !== value) setText(String(value))
  }

  const parsed = parse(text)
  const invalid =
    parsed === null || (min !== undefined && parsed < min) || (max !== undefined && parsed > max)

  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          className="input pr-12"
          inputMode="decimal"
          value={text}
          aria-invalid={invalid}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => {
            setText(e.target.value)
            const n = parse(e.target.value)
            if (n !== null) onChange(n)
          }}
          onBlur={() => {
            if (parse(text) === null) setText(String(value))
          }}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">
            {suffix}
          </span>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-zinc-400">
          {hint}
        </p>
      )}
    </div>
  )
}

function parse(text: string): number | null {
  const n = Number.parseFloat(text.trim().replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
