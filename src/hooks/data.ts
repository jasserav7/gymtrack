import { useLiveQuery } from 'dexie-react-hooks'
import { getRepositories } from '../data/repositories'
import type {
  BodyLog,
  BodyLogKind,
  DateKey,
  DayOverride,
  Exercise,
  Food,
  MealEntry,
  RestTimerState,
  Session,
  Settings,
  Template,
} from '../data/types'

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

export function useExercises(): Exercise[] | undefined {
  return useLiveQuery(() => repos.exercises.list(), [])
}

export function useTemplates(): Template[] | undefined {
  return useLiveQuery(() => repos.templates.list(), [])
}

/** undefined = cargando; null = no existe. */
export function useTemplate(id: string | undefined): Template | null | undefined {
  return useLiveQuery(async () => (id ? ((await repos.templates.get(id)) ?? null) : null), [id])
}

/** Sesión sin terminar. undefined = cargando; null = no hay. */
export function useActiveSession(): Session | null | undefined {
  return useLiveQuery(async () => (await repos.sessions.getActive()) ?? null, [])
}

export function useSessions(): Session[] | undefined {
  return useLiveQuery(() => repos.sessions.list(), [])
}

export function useRestTimer(): RestTimerState | null | undefined {
  return useLiveQuery(async () => (await repos.restTimer.get()) ?? null, [])
}

export function useBodyLogs(kind?: BodyLogKind): BodyLog[] | undefined {
  return useLiveQuery(() => repos.bodyLogs.list(kind), [kind])
}

export { repos }
