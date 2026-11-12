import type { DateKey, MealCategory, MealEntry } from '../data/types'

export interface MacroValues {
  kcal: number
  protein: number
  carbs: number
  fat: number
}

export const MEAL_CATEGORIES: readonly MealCategory[] = ['desayuno', 'almuerzo', 'cena', 'snacks']

export const MEAL_LABELS: Record<MealCategory, string> = {
  desayuno: 'Desayuno',
  almuerzo: 'Almuerzo',
  cena: 'Cena',
  snacks: 'Snacks',
}

export const ZERO_MACROS: MacroValues = { kcal: 0, protein: 0, carbs: 0, fat: 0 }

const round1 = (n: number) => Math.round(n * 10) / 10

export function sumMacros(items: readonly MacroValues[]): MacroValues {
  const t = items.reduce(
    (acc, i) => ({
      kcal: acc.kcal + i.kcal,
      protein: acc.protein + i.protein,
      carbs: acc.carbs + i.carbs,
      fat: acc.fat + i.fat,
    }),
    ZERO_MACROS,
  )
  return { kcal: Math.round(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat) }
}

/** Reescala los valores de `base` (definidos para `baseAmount`) a `amount`. */
export function scaleMacros(base: MacroValues, baseAmount: number, amount: number): MacroValues {
  if (baseAmount <= 0 || amount < 0) return { ...ZERO_MACROS }
  const k = amount / baseAmount
  return {
    kcal: Math.round(base.kcal * k),
    protein: round1(base.protein * k),
    carbs: round1(base.carbs * k),
    fat: round1(base.fat * k),
  }
}

/** Meta − consumido (negativo si te pasaste). */
export function remaining(target: MacroValues, consumed: MacroValues): MacroValues {
  return {
    kcal: Math.round(target.kcal - consumed.kcal),
    protein: round1(target.protein - consumed.protein),
    carbs: round1(target.carbs - consumed.carbs),
    fat: round1(target.fat - consumed.fat),
  }
}

/** Fracción 0..1 (con tope) para anillos y barras. */
export function progressRatio(consumed: number, target: number): number {
  if (target <= 0) return 0
  return Math.min(1, Math.max(0, consumed / target))
}

/**
 * Copia entradas de comida a otro día (misma categoría y mismos valores; ids nuevos).
 * `createdAt` crece con el orden original para que dentro de cada comida se vean igual que en el día de origen.
 */
export function copyEntries(entries: readonly MealEntry[], targetDate: DateKey, now: number, makeId: () => string): MealEntry[] {
  return [...entries]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((e, i) => ({
      id: makeId(),
      date: targetDate,
      category: e.category,
      foodId: e.foodId,
      name: e.name,
      amount: e.amount,
      unit: e.unit,
      kcal: e.kcal,
      protein: e.protein,
      carbs: e.carbs,
      fat: e.fat,
      createdAt: now + i,
    }))
}
