import { NumberField } from '../../components/NumberField'
import type { Settings } from '../../data/types'
import {
  DEFAULT_WARMUP,
  MAX_WARMUP_STEPS,
  WARMUP_PCT_RANGE,
  WARMUP_REPS_RANGE,
  formatWarmupStep,
  warmupPlan,
  warmupSteps,
  type WarmupStep,
} from '../../lib/warmup'

interface Props {
  draft: Settings
  update: (patch: Partial<Settings>) => void
}

const EXAMPLE_KG = 60

/** Series de calentamiento: cada paso es un % del peso de trabajo y unas repeticiones. Cada quien define las suyas. */
export function WarmupControls({ draft, update }: Props) {
  const steps = warmupSteps(draft)
  const set = (next: WarmupStep[]) => update({ warmup: next })
  const patch = (i: number, change: Partial<WarmupStep>) => set(steps.map((s, j) => (j === i ? { ...s, ...change } : s)))
  const example = warmupPlan(EXAMPLE_KG, steps)

  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-300">
        En el entrenamiento, el botón «Calentamiento» de cada ejercicio añade estas series antes de las de trabajo, calculadas con el peso de la primera serie.
      </p>

      {steps.length === 0 ? (
        <p className="rounded-lg bg-zinc-950 p-3 text-sm text-zinc-400">Sin calentamiento: el botón no aparecerá en los ejercicios.</p>
      ) : (
        <ul className="space-y-2">
          {steps.map((s, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
              <NumberField
                id={`warmup-pct-${i}`}
                label={`Serie ${i + 1}: % del peso`}
                suffix="%"
                value={s.pct}
                min={WARMUP_PCT_RANGE.min}
                max={WARMUP_PCT_RANGE.max}
                onChange={(pct) => patch(i, { pct })}
              />
              <NumberField
                id={`warmup-reps-${i}`}
                label="Reps"
                value={s.reps}
                min={WARMUP_REPS_RANGE.min}
                max={WARMUP_REPS_RANGE.max}
                onChange={(reps) => patch(i, { reps })}
              />
              <button type="button" className="btn btn-ghost h-11" aria-label={`Quitar la serie ${i + 1} del calentamiento`} onClick={() => set(steps.filter((_, j) => j !== i))}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn"
          disabled={steps.length >= MAX_WARMUP_STEPS}
          onClick={() => set([...steps, { pct: steps.length === 0 ? 60 : Math.min(WARMUP_PCT_RANGE.max, (steps.at(-1)?.pct ?? 60) + 10), reps: 5 }])}
        >
          + Añadir serie
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => set(DEFAULT_WARMUP.map((s) => ({ ...s })))}>
          Restablecer ({DEFAULT_WARMUP.map(formatWarmupStep).join(', ')})
        </button>
      </div>

      {steps.length > 0 && (
        <p className="rounded-lg bg-zinc-950 p-3 text-sm text-zinc-300" aria-live="polite">
          Con {EXAMPLE_KG} kg de trabajo:{' '}
          {example.length === 0 ? 'ninguna serie (los pesos quedan iguales al de trabajo).' : example.map((w) => `${w.kg} kg × ${w.reps}`).join(' · ')}
        </p>
      )}
    </div>
  )
}
