import type { Backup } from '../backup'
import type {
  BodyLog,
  BodyLogKind,
  DateKey,
  DayOverride,
  Exercise,
  Food,
  ID,
  MealEntry,
  RestTimerState,
  Session,
  Settings,
  Template,
} from '../types'

/**
 * Interfaces de repositorio. La UI solo depende de esto; la implementación
 * (Dexie hoy, API FastAPI + Postgres mañana) se intercambia en `getRepositories`.
 */

export interface SettingsRepository {
  get(): Promise<Settings | undefined>
  save(settings: Settings): Promise<void>
}

export interface FoodRepository {
  list(): Promise<Food[]>
  get(id: ID): Promise<Food | undefined>
  save(food: Food): Promise<void>
  remove(id: ID): Promise<void>
}

export interface MealRepository {
  listByDate(date: DateKey): Promise<MealEntry[]>
  save(entry: MealEntry): Promise<void>
  remove(id: ID): Promise<void>
}

export interface DayOverrideRepository {
  get(date: DateKey): Promise<DayOverride | undefined>
  set(override: DayOverride): Promise<void>
  clear(date: DateKey): Promise<void>
}

export interface ExerciseRepository {
  list(): Promise<Exercise[]>
  get(id: ID): Promise<Exercise | undefined>
  save(exercise: Exercise): Promise<void>
  saveMany(exercises: Exercise[]): Promise<void>
  /** Borra si no tiene historial; si lo tiene, lo archiva. Devuelve qué hizo. */
  removeOrArchive(id: ID): Promise<'removed' | 'archived'>
}

export interface TemplateRepository {
  list(): Promise<Template[]>
  get(id: ID): Promise<Template | undefined>
  save(template: Template): Promise<void>
  remove(id: ID): Promise<void>
}

export interface SessionRepository {
  list(): Promise<Session[]>
  get(id: ID): Promise<Session | undefined>
  /** Sesión sin terminar (si la hay), para retomarla tras recargar. */
  getActive(): Promise<Session | undefined>
  /** Sesiones terminadas que incluyen el ejercicio, de la más reciente a la más antigua. */
  listByExercise(exerciseId: ID): Promise<Session[]>
  save(session: Session): Promise<void>
  remove(id: ID): Promise<void>
}

export interface BodyLogRepository {
  list(kind?: BodyLogKind): Promise<BodyLog[]>
  save(log: BodyLog): Promise<void>
  remove(id: ID): Promise<void>
}

export interface RestTimerRepository {
  get(): Promise<RestTimerState | undefined>
  set(state: RestTimerState): Promise<void>
  clear(): Promise<void>
}

export interface DataRepository {
  /** Todos los datos del usuario (sin el temporizador de descanso, que es transitorio). */
  exportAll(): Promise<Backup>
  /** Reemplaza TODOS los datos actuales por los de la copia, de forma atómica. */
  importAll(backup: Backup): Promise<void>
  /** Borra todos los datos de este dispositivo (incluido el temporizador). */
  clearAll(): Promise<void>
}

export interface Repositories {
  settings: SettingsRepository
  foods: FoodRepository
  meals: MealRepository
  dayOverrides: DayOverrideRepository
  exercises: ExerciseRepository
  templates: TemplateRepository
  sessions: SessionRepository
  bodyLogs: BodyLogRepository
  restTimer: RestTimerRepository
  data: DataRepository
}

export { getRepositories } from './dexie'
