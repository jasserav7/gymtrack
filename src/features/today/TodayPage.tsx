import { useState } from 'react'
import { CalorieRing, MacroBar } from '../../components/Progress'
import { SegmentedControl } from '../../components/SegmentedControl'
import type { MealCategory, MealEntry } from '../../data/types'
import { repos, useDayOverride, useMeals, useSettings } from '../../hooks/data'
import { addDays, formatDateLong, parseDateKey, todayKey } from '../../lib/dates'
import { MEAL_CATEGORIES, sumMacros } from '../../lib/meals'
import { DEFAULT_STEPS_GOAL, DAY_TYPES, DAY_TYPE_LABELS, dayTypeForDate, macrosForDay, type DayType } from '../../lib/nutrition'
import { useUi } from '../../store/ui'
import { CopyMealsDialog } from './CopyMealsDialog'
import { EntryDialog } from './EntryDialog'
import { MealSection } from './MealSection'

type DialogState = { category: MealCategory; entry?: MealEntry } | null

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

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <button type="button" className="btn btn-ghost" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}>
          ←
        </button>
        <div className="text-center">
          <h1 className="text-xl font-bold">{isToday ? 'Hoy' : formatDateLong(date)}</h1>
          <p className="text-sm text-zinc-400">{isToday ? formatDateLong(date) : ''}</p>
        </div>
        <button type="button" className="btn btn-ghost" aria-label="Día siguiente" onClick={() => setDate(addDays(date, 1))}>
          →
        </button>
      </header>
      {!isToday && (
        <button type="button" className="btn w-full" onClick={() => setDate(todayKey())}>
          Ir a hoy
        </button>
      )}

      <section aria-label="Tipo de día" className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Tipo de día</h2>
          <span className="text-xs text-zinc-400">{override ? 'Cambiado a mano' : 'Automático'}</span>
        </div>
        <SegmentedControl
          ariaLabel="Tipo de día"
          value={dayType}
          options={DAY_TYPES.map((t) => ({ value: t, label: DAY_TYPE_LABELS[t], short: DAY_TYPE_SHORT[t] }))}
          onChange={(t) => void chooseDayType(t)}
        />
        {(dayType === 'entreno_cardio' || dayType === 'descanso_activo') && (
          <p className="mt-2 text-sm text-zinc-300">
            Objetivo de pasos: <span className="font-semibold text-emerald-400">{(settings.stepsGoal ?? DEFAULT_STEPS_GOAL).toLocaleString('es')}</span>
          </p>
        )}
      </section>

      <section aria-label="Resumen del día" className="card flex flex-col items-center gap-4 sm:flex-row">
        <CalorieRing consumed={consumed.kcal} target={target.kcal} />
        <div className="w-full space-y-3">
          <p className="text-sm text-zinc-400">
            Meta <span className="font-semibold text-zinc-100">{target.kcal} kcal</span> · Consumido{' '}
            <span className="font-semibold text-zinc-100">{consumed.kcal} kcal</span>
          </p>
          <MacroBar label="Proteína" consumed={consumed.protein} target={target.proteinG} color="#d0704f" />
          <MacroBar label="Carbohidratos" consumed={consumed.carbs} target={target.carbsG} color="#e2c58f" />
          <MacroBar label="Grasa" consumed={consumed.fat} target={target.fatG} color="#8d9a86" />
        </div>
      </section>

      <button type="button" className="btn w-full" onClick={() => setCopying(true)}>
        Copiar comidas de otro día
      </button>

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
