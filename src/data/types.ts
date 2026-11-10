import type { BmrFormula, DayType, GoalMode, Sex, WeekMap } from '../lib/nutrition'
import type { SoundStyle } from '../lib/sounds'
import type { WarmupStep } from '../lib/warmup'

export type ID = string
/** Día local en formato "YYYY-MM-DD". */
export type DateKey = string

export interface Settings {
  /** Última modificación (ms). La pone el seguimiento de cambios (`src/sync/track.ts`); sirve para sincronizar. */
  updatedAt?: number
  id: 'main'
  onboarded: boolean
  weightKg: number
  heightCm: number
  age: number
  sex: Sex
  formulaForOther?: BmrFormula
  proteinPerKg: number
  fatPerKg: number
  /** Déficit heredado: se mantiene sincronizado con `goal`/`goalKcal` (ver `goalPatch`). */
  deficit: number
  /** Objetivo (déficit, recomposición, mantenimiento o superávit). Ausente = se deduce de `deficit`. */
  goal?: GoalMode
  /** kcal/día del objetivo (≥ 0). */
  goalKcal?: number
  factors: Record<DayType, number>
  weekMap: WeekMap
  /** Objetivo de pasos diarios (meta «Entreno + cardio»). Ausente = 10 000. */
  stepsGoal?: number
  /** Pasos del calentamiento (% del peso de trabajo × reps). Ausente = 60 % × 6 y 80 % × 2; vacío = sin calentamiento. */
  warmup?: WarmupStep[]
  /** Sonido al terminar el descanso. */
  timerSound: boolean
  /** Cómo suena el aviso de fin de descanso. Ausente = «ding». */
  timerSoundStyle?: SoundStyle
  timerVibration: boolean
  /** Notificación al terminar el descanso con la app en segundo plano (si el usuario dio permiso). Ausente = activada. */
  timerNotification?: boolean
  /** Versión de los datos iniciales (catálogo y rutinas) ya cargados. */
  seedVersion?: number
  /** Fecha en que el usuario aplicó por última vez una sugerencia de ajuste semanal. */
  lastAdjustmentDate?: DateKey
}

export type MealCategory = 'desayuno' | 'almuerzo' | 'cena' | 'snacks'
export type AmountUnit = 'g' | 'porcion'

/** Alimento reutilizable. Los valores nutricionales son para `baseAmount` en `unit`. */
export interface Food {
  /** Última modificación (ms). La pone el seguimiento de cambios (`src/sync/track.ts`); sirve para sincronizar. */
  updatedAt?: number
  id: ID
  name: string
  unit: AmountUnit
  baseAmount: number
  kcal: number
  protein: number
  carbs: number
  fat: number
  favorite: boolean
  lastUsedAt?: number
  createdAt: number
}

/** Entrada de comida: guarda una copia (snapshot) de los valores para no cambiar el historial si se edita el alimento. */
export interface MealEntry {
  /** Última modificación (ms). La pone el seguimiento de cambios (`src/sync/track.ts`); sirve para sincronizar. */
  updatedAt?: number
  id: ID
  date: DateKey
  category: MealCategory
  foodId?: ID
  name: string
  amount: number
  unit: AmountUnit
  kcal: number
  protein: number
  carbs: number
  fat: number
  createdAt: number
}

export interface DayOverride {
  /** Última modificación (ms). La pone el seguimiento de cambios (`src/sync/track.ts`); sirve para sincronizar. */
  updatedAt?: number
  date: DateKey
  dayType: DayType
}

export type Muscle =
  | 'Pecho'
  | 'Espalda alta'
  | 'Dorsales'
  | 'Lumbar'
  | 'Hombros'
  | 'Bíceps'
  | 'Tríceps'
  | 'Antebrazos'
  | 'Abdominales'
  | 'Cuádriceps'
  | 'Isquiotibiales'
  | 'Glúteos'
  | 'Aductores'
  | 'Abductores'
  | 'Pantorrillas'
  | 'Cardio'
  | 'Cuerpo completo'
  | 'Otro'

export type Equipment =
  | 'Barra'
  | 'Mancuerna'
  | 'Máquina'
  | 'Smith'
  | 'Cable'
  | 'Peso corporal'
  | 'Banda'
  | 'Kettlebell'
  | 'Otro'

export const MUSCLES: readonly Muscle[] = [
  'Pecho',
  'Espalda alta',
  'Dorsales',
  'Lumbar',
  'Hombros',
  'Bíceps',
  'Tríceps',
  'Antebrazos',
  'Abdominales',
  'Cuádriceps',
  'Isquiotibiales',
  'Glúteos',
  'Aductores',
  'Abductores',
  'Pantorrillas',
  'Cardio',
  'Cuerpo completo',
  'Otro',
]

export const EQUIPMENT: readonly Equipment[] = [
  'Barra',
  'Mancuerna',
  'Máquina',
  'Smith',
  'Cable',
  'Peso corporal',
  'Banda',
  'Kettlebell',
  'Otro',
]

/** Ejercicio de la biblioteca (catálogo o personalizado). */
export interface Exercise {
  /** Última modificación (ms). La pone el seguimiento de cambios (`src/sync/track.ts`); sirve para sincronizar. */
  updatedAt?: number
  id: ID
  name: string
  muscle: Muscle
  equipment: Equipment
  isCustom: boolean
  archived: boolean
}

export interface TemplateSet {
  targetKg?: number
  /** Reps hechas / a hacer en esta serie: es lo que se precarga en la sesión. Ausente = el tope del rango. */
  reps?: number
  /** Rango de repeticiones de la serie (para la progresión). Si min = max, la serie no tiene rango. */
  repsMin: number
  repsMax: number
}

export interface TemplateExercise {
  /** Id de esta fila dentro de la rutina (estable para reordenar). */
  id: ID
  exerciseId: ID
  note: string
  restSec: number
  sets: TemplateSet[]
}

export interface Template {
  id: ID
  title: string
  order: number
  exercises: TemplateExercise[]
  createdAt: number
  updatedAt: number
}

export interface SessionSet {
  kg: number | null
  reps: number | null
  rir?: number
  done: boolean
  completedAt?: number
  /** Solo en series de calentamiento: el % del peso de trabajo con el que se calculó. */
  pct?: number
}

export interface SessionExercise {
  id: ID
  exerciseId: ID
  note: string
  restSec: number
  /** Rango objetivo copiado de la plantilla, para sugerir progresión. */
  targets: TemplateSet[]
  sets: SessionSet[]
  /** Series de calentamiento (antes de las de trabajo). No cuentan en volumen, series, progresión ni rutina. */
  warmups?: SessionSet[]
}

export interface Session {
  /** Última modificación (ms). La pone el seguimiento de cambios (`src/sync/track.ts`); sirve para sincronizar. */
  updatedAt?: number
  id: ID
  templateId?: ID
  title: string
  /** Comentario del entrenamiento, escrito al guardarlo. */
  notes?: string
  startedAt: number
  endedAt?: number
  exercises: SessionExercise[]
}

export type BodyLogKind = 'weight' | 'waist'

export interface BodyLog {
  /** Última modificación (ms). La pone el seguimiento de cambios (`src/sync/track.ts`); sirve para sincronizar. */
  updatedAt?: number
  id: ID
  date: DateKey
  kind: BodyLogKind
  value: number
  createdAt: number
}

/** Temporizador de descanso en curso; la fuente de verdad es `endAt`. */
export interface RestTimerState {
  id: 'rest'
  endAt: number
  durationSec: number
  sessionId?: ID
}
