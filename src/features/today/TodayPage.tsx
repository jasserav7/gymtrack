import { useState } from 'react'
import { CalorieRing, MacroBar } from '../../components/Progress'
import { SegmentedControl } from '../../components/SegmentedControl'
import type { MealCategory, MealEntry } from '../../data/types'
import { repos, useDayOverride, useMeals, useSettings } from '../../hooks/data'
import { formatInt } from '../../lib/format'
import { addDays, formatDateLong, parseDateKey, todayKey } from '../../lib/dates'
import { MEAL_CATEGORIES, sumMacros } from '../../lib/meals'
import { DEFAULT_STEPS_GOAL, DAY_TYPES, DAY_TYPE_LABELS, dayTypeForDate, macrosForDay, type DayType } from '../../lib/nutrition'
import { useUi } from '../../store/ui'
import { CopyMealsDialog } from './CopyMealsDialog'
import { EntryDialog } from './EntryDialog'
import { MealSection } from './MealSection'

type DialogState = { category: MealCategory; entry?: MealEntry } | null

/** Color de cada tipo de día: entreno terracota, descanso activo verde, descanso violeta. */
const DAY_TYPE_TONE: Record<DayType, string> = {
  entreno: '#d27f5f',
  entreno_cardio: '#dba062',
  descanso_activo: '#8fae7b',
  descanso: '#a99ee0',
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  )
}

const DAY_TYPE_SHORT: Record<DayType, string> = {
  entreno: 'Entreno',
  entreno_cardio: '+ Cardio',
  descanso_activo: 'Desc. act.',
  descanso: 'Descanso',
}

export function TodayPage() {
  const date = useUi((s) => s.selectedDate)
  const setDate = useUi((s) => s.setSelectedDate)
  const settings = useSettings()
  const meals = useMeals(date)
  const override = useDayOverride(date)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [copying, setCopying] = useState(false)

  if (!settings || meals === undefined || override === undefined) return null

  const autoType = dayTypeForDate(parseDateKey(date), settings.weekMap)
  const dayType = override?.dayType ?? autoType
  const target = macrosForDay(settings, dayType)
  const consumed = sumMacros(meals)
  const isToday = date === todayKey()

  const chooseDayType = async (t: DayType) => {
    if (t === autoType) await repos.dayOverrides.clear(date)
    else await repos.dayOverrides.set({ date, dayType: t })
  }

  const left = Math.round(target.kcal - consumed.kcal)
  const proteinLeft = Math.max(0, Math.round(target.proteinG - consumed.protein))

  return (
    <div className="space-y-4">
      <h1 className="screen-title pt-2">Alimentación</h1>

      <header className="flex items-center justify-between gap-2">
        <button type="button" className="btn btn-ghost rounded-full" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}>
          <Chevron dir="left" />
        </button>
        <div className="text-center">
          <p className="text-xl font-semibold">{isToday ? 'Hoy' : formatDateLong(date)}</p>
          {isToday && <p className="text-sm text-zinc-400">{formatDateLong(date)}</p>}
        </div>
        <button type="button" className="btn btn-ghost rounded-full" aria-label="Día siguiente" onClick={() => setDate(addDays(date, 1))}>
          <Chevron dir="right" />
        </button>
      </header>
      {!isToday && (
        <button type="button" className="btn w-full" onClick={() => setDate(todayKey())}>
          Ir a hoy
        </button>
      )}

      <section aria-label="Resumen del día" className="space-y-5 pt-2">
        <CalorieRing consumed={consumed.kcal} target={target.kcal} />
        <dl className="mx-auto flex max-w-sm items-stretch justify-center text-center">
          <div className="flex-1">
            <dt className="text-zinc-400">Comido</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {formatInt(consumed.kcal)} <span className="text-base font-normal text-zinc-400">kcal</span>
            </dd>
          </div>
          <div aria-hidden="true" className="mx-3 w-px self-stretch bg-zinc-700" />
          <div className="flex-1">
            <dt className="text-zinc-400">Objetivo</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {formatInt(target.kcal)} <span className="text-base font-normal text-zinc-400">kcal</span>
            </dd>
          </div>
        </dl>
      </section>

      <section aria-label="Macros" className="card space-y-4 p-5">
        <div className="grid grid-cols-3 gap-4">
          <MacroBar label="Proteína" consumed={consumed.protein} target={target.proteinG} color="#d0704f" />
          <MacroBar label="Carbos" consumed={consumed.carbs} target={target.carbsG} color="#e2c58f" />
          <MacroBar label="Grasas" consumed={consumed.fat} target={target.fatG} color="#6a9ab5" />
        </div>
        <p className="border-t border-zinc-800 pt-4 text-zinc-400">
          {left >= 0
            ? `Te quedan ${proteinLeft} g de proteína y ${formatInt(left)} kcal.`
            : `Te pasaste ${formatInt(Math.abs(left))} kcal de tu objetivo.`}
        </p>
      </section>

      <section aria-label="Tipo de día" className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-medium">Tipo de día</h2>
          <span className="text-xs text-zinc-400">{override ? 'Cambiado a mano' : 'Automático'}</span>
        </div>
        <SegmentedControl
          ariaLabel="Tipo de día"
          value={dayType}
          options={DAY_TYPES.map((t) => ({ value: t, label: DAY_TYPE_LABELS[t], short: DAY_TYPE_SHORT[t], tone: DAY_TYPE_TONE[t] }))}
          onChange={(t) => void chooseDayType(t)}
        />
        {(dayType === 'entreno_cardio' || dayType === 'descanso_activo') && (
          <p className="mt-3 text-sm text-zinc-300">
            Objetivo de pasos: <span className="font-semibold text-emerald-400">{(settings.stepsGoal ?? DEFAULT_STEPS_GOAL).toLocaleString('es')}</span>
          </p>
        )}
      </section>

      <button type="button" className="btn btn-soft w-full" onClick={() => setCopying(true)}>
        Copiar comidas de otro día
      </button>

      <h2 className="pt-2 text-2xl font-semibold">Comidas</h2>
      {MEAL_CATEGORIES.map((category) => (
        <MealSection
          key={category}
          category={category}
          entries={meals.filter((m) => m.category === category)}
          onAdd={() => setDialog({ category })}
          onEdit={(entry) => setDialog({ category, entry })}
        />
      ))}

      {copying && <CopyMealsDialog targetDate={date} onClose={() => setCopying(false)} />}

      {dialog && (
        <EntryDialog
          key={dialog.entry?.id ?? `new-${dialog.category}`}
          date={date}
          category={dialog.category}
          entry={dialog.entry}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
