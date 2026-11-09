import type { MealCategory, MealEntry } from '../../data/types'
import { MEAL_LABELS, sumMacros } from '../../lib/meals'

interface Props {
  category: MealCategory
  entries: MealEntry[]
  onAdd: () => void
  onEdit: (entry: MealEntry) => void
}

export function MealSection({ category, entries, onAdd, onEdit }: Props) {
  const total = sumMacros(entries)
  const headingId = `meal-${category}`
  return (
    <section className="card" aria-labelledby={headingId}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id={headingId} className="font-semibold">
            {MEAL_LABELS[category]}
          </h2>
          <p className="text-xs tabular-nums text-zinc-400">{total.kcal} kcal</p>
        </div>
        <button type="button" className="btn" onClick={onAdd} aria-label={`Añadir a ${MEAL_LABELS[category]}`}>
          + Añadir
        </button>
      </div>
      {entries.length > 0 && (
        <ul className="mt-2 divide-y divide-zinc-800">
          {entries.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left transition-colors duration-150 hover:bg-zinc-800/50 active:bg-zinc-800"
                onClick={() => onEdit(e)}
                aria-label={`Editar ${e.name}`}
              >
                <span className="min-w-0">
                  <span className="block truncate">{e.name}</span>
                  <span className="block text-xs text-zinc-400">
                    {e.amount} {e.unit === 'g' ? 'g' : e.amount === 1 ? 'porción' : 'porciones'} · P {e.protein} · C{' '}
                    {e.carbs} · G {e.fat}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{e.kcal} kcal</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
