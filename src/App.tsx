import { DEFAULT_SETTINGS } from './data/defaults'
import { macrosForAllDays, DAY_TYPES, DAY_TYPE_LABELS } from './lib/nutrition'

/** Placeholder de la Fase 1: muestra las metas con los valores por defecto. La UI real llega en la Fase 2. */
export default function App() {
  const targets = macrosForAllDays(DEFAULT_SETTINGS)
  return (
    <main className="mx-auto max-w-md p-4">
      <h1 className="text-2xl font-bold text-emerald-400">Recomp</h1>
      <p className="mt-1 text-sm text-zinc-400">Metas con los valores por defecto</p>
      <ul className="mt-4 space-y-2">
        {DAY_TYPES.map((d) => (
          <li key={d} className="rounded-lg bg-zinc-900 p-3">
            <div className="font-medium">{DAY_TYPE_LABELS[d]}</div>
            <div className="text-sm text-zinc-400">
              {targets[d].kcal} kcal · P {targets[d].proteinG} g · C {targets[d].carbsG} g · G{' '}
              {targets[d].fatG} g
            </div>
          </li>
        ))}
      </ul>
    </main>
  )
}
