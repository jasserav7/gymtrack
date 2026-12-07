import type { KeyboardEvent } from 'react'

interface Option<T extends string> {
  value: T
  label: string
  /** Etiqueta abreviada para contenedores muy estrechos (< 32 rem), para no partir el texto en dos líneas. */
  short?: string
  /** Color CSS de la pastilla cuando esta opción está elegida (por defecto, el acento de la sección). */
  tone?: string
}

interface Props<T extends string> {
  options: readonly Option<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
}

/** Selector segmentado: una pastilla verde se desliza hasta la opción elegida. */
export function SegmentedControl<T extends string>({ options, value, onChange, ariaLabel }: Props<T>) {
  const index = Math.max(0, options.findIndex((o) => o.value === value))
  const n = options.length

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    e.preventDefault()
    const next = options[(index + step + n) % n]
    if (next) {
      onChange(next.value)
      // El foco acompaña a la opción elegida.
      requestAnimationFrame(() => e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=radio]')[(index + step + n) % n]?.focus())
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="@container relative grid rounded-2xl bg-zinc-800 p-1"
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className="segment-thumb absolute inset-y-1 left-1 rounded-xl bg-emerald-500"
        style={{
          width: `calc((100% - 0.5rem) / ${n})`,
          transform: `translateX(${index * 100}%)`,
          backgroundColor: options[index]?.tone,
        }}
      />
      {options.map((o) => {
        const selected = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={onKeyDown}
            aria-label={o.short ? o.label : undefined}
            className={`relative z-10 min-h-11 cursor-pointer rounded-xl px-0.5 text-[12.5px] font-semibold leading-tight tracking-tight whitespace-nowrap transition-colors duration-200 ${
              selected ? 'text-zinc-950' : 'text-zinc-300 hover:text-zinc-100'
            }`}
          >
            {o.short ? (
              <>
                <span className="@max-[32rem]:hidden">{o.label}</span>
                <span aria-hidden="true" className="hidden @max-[32rem]:inline">
                  {o.short}
                </span>
              </>
            ) : (
              o.label
            )}
          </button>
        )
      })}
    </div>
  )
}
