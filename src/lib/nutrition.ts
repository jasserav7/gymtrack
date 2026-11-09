// Motor de nutrición: funciones puras, sin DOM ni base de datos.

export type Sex = 'male' | 'female' | 'other'
export type BmrFormula = 'male' | 'female'
export type DayType = 'entreno' | 'entreno_cardio' | 'descanso_activo' | 'descanso'

/** Lunes (0) a domingo (6). */
export type WeekMap = readonly [DayType, DayType, DayType, DayType, DayType, DayType, DayType]

/** Qué busca el usuario con sus kcal: bajar grasa, recomponer, mantener el peso o ganar. */
export type GoalMode = 'deficit' | 'recomp' | 'maintain' | 'surplus'

export interface NutritionProfile {
  weightKg: number
  heightCm: number
  age: number
  sex: Sex
  /** Solo se usa si sex === 'other': fórmula elegida por el usuario. */
  formulaForOther?: BmrFormula
  proteinPerKg: number
  fatPerKg: number
  /**
   * Déficit en kcal respecto al mantenimiento (campo heredado). Si el perfil no tiene `goal`, se interpreta con
   * `legacyGoal`. Con `goal`, este campo solo se mantiene sincronizado (déficit/recomposición = cantidad; resto = 0).
   */
  deficit: number
  /** Objetivo. Ausente = se deduce del déficit heredado. */
  goal?: GoalMode
  /** Cantidad de kcal/día del objetivo (siempre ≥ 0): déficit, déficit ligero o superávit. */
  goalKcal?: number
  factors: Record<DayType, number>
  /** Objetivo de pasos diarios; cuenta en «Entreno + cardio» y «Descanso activo». */
  stepsGoal?: number
}

export interface Macros {
  bmr: number
  maintenance: number
  kcal: number
  proteinG: number
  fatG: number
  carbsG: number
}

export type WarningCode =
  | 'minor'
  | 'kcal_below_bmr'
  | 'carbs_low'
  | 'fat_below_floor'
  | 'protein_out_of_recommended'
  | 'formula_required'

export interface NutritionWarning {
  code: WarningCode
  message: string
  /** Si es true, no se debe guardar sin confirmación explícita del usuario. */
  requiresConfirmation: boolean
}

export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const

export const LIMITS = {
  deficit: { min: 0, max: 500 },
  proteinPerKg: { min: 1.2, max: 2.4, recommendedMin: 1.6, recommendedMax: 1.8 },
  fatPerKgFloor: 0.8,
  minCarbsG: 50,
  adultAge: 18,
  kcalStep: 5,
} as const

export const GOAL_MODES: readonly GoalMode[] = ['deficit', 'recomp', 'maintain', 'surplus']

export const GOAL_INFO: Record<GoalMode, { label: string; short: string; blurb: string; amountLabel: string }> = {
  deficit: { label: 'Déficit', short: 'Déficit', blurb: 'Bajar grasa: comes menos de lo que gastas.', amountLabel: 'Déficit' },
  recomp: {
    label: 'Recomposición',
    short: 'Recomp.',
    blurb: 'Perder grasa y ganar músculo a la vez: déficit ligero con proteína alta.',
    amountLabel: 'Déficit ligero',
  },
  maintain: { label: 'Mantenimiento', short: 'Mantener', blurb: 'Mantener tu peso: comes lo que gastas.', amountLabel: 'Mantenimiento' },
  surplus: { label: 'Superávit', short: 'Superávit', blurb: 'Ganar músculo: comes más de lo que gastas.', amountLabel: 'Superávit' },
}

/** Rango (kcal/día) que se puede elegir en cada objetivo y su valor inicial. En mantenimiento no hay cantidad. */
export const GOAL_RANGE: Record<GoalMode, { min: number; max: number; def: number }> = {
  deficit: { min: 0, max: 500, def: 300 },
  recomp: { min: 0, max: 250, def: 150 },
  maintain: { min: 0, max: 0, def: 0 },
  surplus: { min: 0, max: 500, def: 250 },
}

/** kcal que corresponden a 1 kg de peso (regla habitual, solo orientativa). */
export const KCAL_PER_KG = 7700

/** Objetivo de datos guardados antes de existir los modos: 0 → mantener; hasta 200 → recomposición; más → déficit. */
export function legacyGoal(deficit: number): GoalMode {
  if (!(deficit > 0)) return 'maintain'
  return deficit <= 200 ? 'recomp' : 'deficit'
}

/** Cambio diario de kcal respecto al mantenimiento (negativo = déficit, positivo = superávit). */
export function signedDelta(goal: GoalMode, amount: number): number {
  if (goal === 'maintain') return 0
  return goal === 'surplus' ? amount : -amount
}

export interface GoalPlan {
  goal: GoalMode
  /** kcal/día, siempre dentro del rango del objetivo. */
  amount: number
  /** Cambio firmado respecto al mantenimiento. */
  delta: number
}

export function resolveGoal(p: Pick<NutritionProfile, 'goal' | 'goalKcal' | 'deficit'>): GoalPlan {
  const goal = p.goal ?? legacyGoal(p.deficit)
  const range = GOAL_RANGE[goal]
  const raw = p.goal ? (p.goalKcal ?? range.def) : p.deficit
  const amount = Number.isFinite(raw) ? clamp(raw, range.min, range.max) : range.def
  return { goal, amount, delta: signedDelta(goal, amount) }
}

/** Valores a guardar al elegir un objetivo y una cantidad: mantiene sincronizado el campo heredado `deficit`. */
export function goalPatch(goal: GoalMode, amount: number): { goal: GoalMode; goalKcal: number; deficit: number } {
  const range = GOAL_RANGE[goal]
  const kcal = clamp(Math.round(amount), range.min, range.max)
  return { goal, goalKcal: kcal, deficit: goal === 'deficit' || goal === 'recomp' ? kcal : 0 }
}

/** Cambio de peso semanal aproximado (kg) para un cambio diario de kcal. Solo orientativo. */
export function weeklyChangeKg(deltaKcalPerDay: number): number {
  return (deltaKcalPerDay * 7) / KCAL_PER_KG
}

export const DEFAULT_FACTORS: Record<DayType, number> = {
  entreno: 1.55,
  // Los días con pasos no usan factor propio: son el factor base (entreno o descanso) + las kcal de los pasos.
  entreno_cardio: 1.55,
  descanso_activo: 1.3,
  descanso: 1.3,
}

export const DEFAULT_WEEK_MAP: WeekMap = [
  'entreno', // lunes
  'entreno', // martes
  'descanso_activo', // miércoles
  'entreno', // jueves
  'entreno', // viernes
  'descanso', // sábado
  'descanso', // domingo
]

export const DAY_TYPES: readonly DayType[] = ['entreno', 'entreno_cardio', 'descanso_activo', 'descanso']

/** Objetivo de pasos diarios por defecto (se muestra en la meta «Entreno + cardio»). */
export const DEFAULT_STEPS_GOAL = 10000
/** Gasto neto aproximado por paso: 0.00038 kcal por kg (≈ 0.0225 kcal/paso a 59 kg; 10 000 pasos ≈ +225 kcal, lo que equivale al factor 1.45 de descanso activo del brief). */
export const KCAL_PER_STEP_PER_KG = 0.00038

/** Tipos de día con factor de actividad editable. Los días con pasos parten del factor de entreno o de descanso. */
export const FACTOR_DAY_TYPES: readonly DayType[] = ['entreno', 'descanso']

/** Días con pasos: tipo de día → tipo de día base cuyo factor se usa. */
export const STEP_DAY_BASE: Partial<Record<DayType, DayType>> = { entreno_cardio: 'entreno', descanso_activo: 'descanso' }

export const STEPS_LIMITS = { min: 1000, max: 40000, step: 500 } as const

export const DAY_TYPE_LABELS: Record<DayType, string> = {
  entreno: 'Entreno',
  entreno_cardio: 'Entreno + cardio',
  descanso_activo: 'Descanso activo',
  descanso: 'Descanso',
}

export function roundToStep(value: number, step: number = LIMITS.kcalStep): number {
  return Math.round(value / step) * step
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Fórmula de BMR a usar; null si el sexo es "otro" y aún no se eligió. */
export function resolveFormula(
  profile: Pick<NutritionProfile, 'sex' | 'formulaForOther'>,
): BmrFormula | null {
  if (profile.sex === 'other') return profile.formulaForOther ?? null
  return profile.sex
}

/** Mifflin-St Jeor. Con sexo "otro" sin fórmula elegida lanza error: validar antes con `validateProfile`. */
export function bmr(profile: NutritionProfile): number {
  const formula = resolveFormula(profile)
  if (formula === null) throw new Error('Falta elegir la fórmula de BMR para sexo "otro".')
  const base = 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age
  return base + (formula === 'male' ? 5 : -161)
}

/** Factor de actividad; si faltara (ajustes guardados antes de existir ese tipo de día) usa el valor por defecto. */
export function factorFor(factors: Partial<Record<DayType, number>>, dayType: DayType): number {
  return factors[dayType] ?? DEFAULT_FACTORS[dayType]
}

/** kcal extra por caminar `stepsGoal` pasos (según el peso). */
export function stepsKcal(profile: Pick<NutritionProfile, 'weightKg' | 'stepsGoal'>): number {
  return (profile.stepsGoal ?? DEFAULT_STEPS_GOAL) * KCAL_PER_STEP_PER_KG * profile.weightKg
}

export function maintenanceKcal(profile: NutritionProfile, dayType: DayType): number {
  const base = STEP_DAY_BASE[dayType]
  if (base) return bmr(profile) * factorFor(profile.factors, base) + stepsKcal(profile)
  return bmr(profile) * factorFor(profile.factors, dayType)
}

export function targetKcal(profile: NutritionProfile, dayType: DayType): number {
  return roundToStep(maintenanceKcal(profile, dayType) + resolveGoal(profile).delta)
}

export function macrosForDay(profile: NutritionProfile, dayType: DayType): Macros {
  const b = bmr(profile)
  const maintenance = maintenanceKcal(profile, dayType)
  const kcal = targetKcal(profile, dayType)
  const protein =
    clamp(profile.proteinPerKg, LIMITS.proteinPerKg.min, LIMITS.proteinPerKg.max) * profile.weightKg
  const fat = Math.max(profile.fatPerKg, LIMITS.fatPerKgFloor) * profile.weightKg
  const carbs = (kcal - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat) / KCAL_PER_G.carbs
  return {
    bmr: Math.round(b),
    maintenance: Math.round(maintenance),
    kcal,
    proteinG: Math.round(protein),
    fatG: Math.round(fat),
    carbsG: Math.round(carbs),
  }
}

export function macrosForAllDays(profile: NutritionProfile): Record<DayType, Macros> {
  return {
    entreno: macrosForDay(profile, 'entreno'),
    entreno_cardio: macrosForDay(profile, 'entreno_cardio'),
    descanso_activo: macrosForDay(profile, 'descanso_activo'),
    descanso: macrosForDay(profile, 'descanso'),
  }
}

/** Advertencias del perfil completo (todos los tipos de día). */
export function validateProfile(profile: NutritionProfile): NutritionWarning[] {
  const warnings: NutritionWarning[] = []

  if (profile.age < LIMITS.adultAge) {
    warnings.push({
      code: 'minor',
      message:
        'Esta app no está pensada para menores de 18 años. Consulta con un profesional de la salud.',
      requiresConfirmation: false,
    })
  }

  if (resolveFormula(profile) === null) {
    warnings.push({
      code: 'formula_required',
      message: 'Elige la fórmula de BMR que quieres usar (masculina o femenina).',
      requiresConfirmation: true,
    })
    return warnings
  }

  const { proteinPerKg, fatPerKg } = profile
  if (
    proteinPerKg < LIMITS.proteinPerKg.recommendedMin ||
    proteinPerKg > LIMITS.proteinPerKg.recommendedMax
  ) {
    warnings.push({
      code: 'protein_out_of_recommended',
      message: `Proteína fuera del rango recomendado (${LIMITS.proteinPerKg.recommendedMin}-${LIMITS.proteinPerKg.recommendedMax} g/kg).`,
      requiresConfirmation: false,
    })
  }
  if (fatPerKg < LIMITS.fatPerKgFloor) {
    warnings.push({
      code: 'fat_below_floor',
      message: `La grasa no puede bajar de ${LIMITS.fatPerKgFloor} g/kg; se usará ese mínimo.`,
      requiresConfirmation: false,
    })
  }

  const b = bmr(profile)
  for (const dayType of DAY_TYPES) {
    const m = macrosForDay(profile, dayType)
    const label = DAY_TYPE_LABELS[dayType].toLowerCase()
    if (m.kcal < b) {
      warnings.push({
        code: 'kcal_below_bmr',
        message: `En día de ${label} el objetivo (${m.kcal} kcal) queda por debajo de tu BMR (${Math.round(b)} kcal).`,
        requiresConfirmation: true,
      })
    }
    if (m.carbsG < LIMITS.minCarbsG) {
      warnings.push({
        code: 'carbs_low',
        message: `En día de ${label} los carbohidratos salen en ${m.carbsG} g (menos de ${LIMITS.minCarbsG} g).`,
        requiresConfirmation: true,
      })
    }
  }
  return warnings
}

export function needsConfirmation(warnings: readonly NutritionWarning[]): boolean {
  return warnings.some((w) => w.requiresConfirmation)
}

/** Índice lunes=0 … domingo=6 a partir de una fecha en hora local. */
export function weekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7
}

export function dayTypeForDate(date: Date, weekMap: WeekMap, override?: DayType): DayType {
  return override ?? weekMap[weekdayIndex(date)]!
}

/** Clave de día local "YYYY-MM-DD" (nunca UTC). */
export function localDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Devuelve una copia del mapa semanal con otro tipo de día en la posición `index` (lunes=0). */
export function withDayType(map: WeekMap, index: number, type: DayType): WeekMap {
  const next: DayType[] = [...map]
  next[index] = type
  // Se mantiene la longitud 7: solo se reemplaza un elemento.
  return next as [DayType, DayType, DayType, DayType, DayType, DayType, DayType]
}
