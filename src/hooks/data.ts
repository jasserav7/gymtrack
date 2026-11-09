import { useLiveQuery } from 'dexie-react-hooks'
import { getRepositories } from '../data/repositories'
import type { DateKey, DayOverride, Food, MealEntry, Settings } from '../data/types'

const repos = getRepositories()

/** undefined = cargando; null = todavía no hay ajustes guardados. */
export function useSettings(): Settings | null | undefined {
  return useLiveQuery(async () => (await repos.settings.get()) ?? null, [])
}

export function useMeals(date: DateKey): MealEntry[] | undefined {
  return useLiveQuery(() => repos.meals.listByDate(date), [date])
}

export function useDayOverride(date: DateKey): DayOverride | null | undefined {
  return useLiveQuery(async () => (await repos.dayOverrides.get(date)) ?? null, [date])
}

export function useFoods(): Food[] | undefined {
  return useLiveQuery(() => repos.foods.list(), [])
}

export { repos }
