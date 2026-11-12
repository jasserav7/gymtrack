import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { newId } from '../../data/defaults'
import type { DateKey } from '../../data/types'
import { repos, useMeals } from '../../hooks/data'
import { addDays, formatDateLong, todayKey } from '../../lib/dates'
import { copyEntries, MEAL_CATEGORIES, MEAL_LABELS, sumMacros } from '../../lib/meals'

interface Props {
  /** Día al que se copian las comidas. */
  targetDate: DateKey
  onClose: () => void
}

function dayLabel(date: DateKey): string {
  const today = todayKey()
  if (date === today) return 'Hoy'
  if (date === addDays(today, -1)) return 'Ayer'
  return formatDateLong(date)
}

/** Copia comidas de otro día (por defecto el anterior) al día que se está viendo, eligiendo cuáles. */
export function CopyMealsDialog({ targetDate, onClose }: Props) {
  const [source, setSource] = useState<DateKey>(() => addDays(targetDate, -1))
  // Se guardan las desmarcadas: así, al cambiar de día todo vuelve a quedar marcado sin efectos.
  const [unchecked, setUnchecked] = useState<{ date: DateKey; ids: Set<string> }>({ date: source, ids: new Set() })
  const [busy, setBusy] = useState(false)
  const meals = useMeals(source)

  const off = unchecked.date === source ? unchecked.ids : new Set<string>()
  const toggle = (id: string) => {
    const ids = new Set(off)
    if (ids.has(id)) ids.delete(id)
    else ids.add(id)
    setUnchecked({ date: source, ids })
  }

  const selected = (meals ?? []).filter((m) => !off.has(m.id))
  const total = sumMacros(selected)
  const nextDay = addDays(source, 1)

  const copy = async () => {
    if (busy || selected.length === 0) return
    setBusy(true)
    await Promise.all(copyEntries(selected, targetDate, Date.now(), newId).map((e) => repos.meals.save(e)))
    onClose()
  }

  return (
    <Modal title="Copiar comidas de otro día" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2" role="group" aria-label="Día de origen">
          <button type="button" className="btn btn-ghost" aria-label="Día anterior" onClick={() => setSource(addDays(source, -1))}>
            ←
          </button>
          <span className="text-center font-semibold" aria-live="polite">
            {dayLabel(source)}
            {dayLabel(source) !== formatDateLong(source) && <span className="block text-xs font-normal text-zinc-400">{formatDateLong(source)}</span>}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            aria-label="Día siguiente"
            disabled={nextDay >= targetDate}
            onClick={() => setSource(nextDay)}
          >
            →
          </button>
        </div>

        {meals === undefined ? null : meals.length === 0 ? (
          <p className="rounded-lg bg-zinc-950 p-3 text-sm text-zinc-300">No registraste comidas ese día. Prueba con otra fecha con las flechas.</p>
        ) : (
          <div className="max-h-[50dvh] space-y-3 overflow-y-auto pr-1">
            {MEAL_CATEGORIES.map((category) => {
              const list = meals.filter((m) => m.category === category)
              if (list.length === 0) return null
              return (
                <fieldset key={category} className="space-y-1">
                  <legend className="mb-1 text-sm font-semibold text-zinc-200">{MEAL_LABELS[category]}</legend>
                  {list.map((m) => (
                    <label key={m.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg bg-zinc-950 px-3 py-2">
                      <input type="checkbox" className="size-5 shrink-0 accent-emerald-500" checked={!off.has(m.id)} onChange={() => toggle(m.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{m.name}</span>
                        <span className="block text-xs text-zinc-400">
                          {m.amount} {m.unit === 'g' ? 'g' : m.amount === 1 ? 'porción' : 'porciones'}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">{m.kcal} kcal</span>
                    </label>
                  ))}
                </fieldset>
              )
            })}
          </div>
        )}

        <p className="text-xs text-zinc-400">Se añaden a lo que ya tengas en {dayLabel(targetDate).toLowerCase()}; no se borra nada.</p>

        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || selected.length === 0} onClick={() => void copy()}>
            {selected.length === 0 ? 'Copiar' : `Copiar ${selected.length} (${total.kcal} kcal)`}
          </button>
        </div>
      </div>
    </Modal>
  )
}
