// Progreso corporal: promedios móviles, tendencia y reglas de ajuste semanal.
// Funciones puras. Las reglas solo producen SUGERENCIAS; nunca cambian nada solas.

import { addDays, parseDateKey } from './dates'
import { GOAL_RANGE, LIMITS, weekdayIndex, type GoalMode } from './nutrition'

export interface LogPoint {
  /** "YYYY-MM-DD" local. */
  date: string
  value: number
}

export interface WeekAvg {
  /** Lunes de la semana. */
  weekStart: string
  avg: number
  count: number
}

export interface MovingPoint {
  date: string
  /** Media de las mediciones de ese día. */
  value: number
  /** Promedio móvil de los últimos `windowDays` días (incluye el día). */
  avg: number
}

/** Cantidad de semanas que se evalúan para ajustar. */
export const EVALUATION_WEEKS = 3
/** Pesajes mínimos por semana para que cuente en la evaluación. */
export const MIN_WEIGHINS_PER_WEEK = 2

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

function daysBetween(a: string, b: string): number {
  return Math.round((parseDateKey(a).getTime() - parseDateKey(b).getTime()) / 86_400_000)
}

export function weekStart(date: string): string {
  return addDays(date, -weekdayIndex(parseDateKey(date)))
}

/** Promedio por semana (lunes-domingo), en orden cronológico. */
export function weeklyAverages(logs: readonly LogPoint[]): WeekAvg[] {
  const buckets = new Map<string, number[]>()
  for (const l of logs) {
    const key = weekStart(l.date)
    const list = buckets.get(key)
    if (list) list.push(l.value)
    else buckets.set(key, [l.value])
  }
  return [...buckets.entries()]
    .map(([ws, values]) => ({ weekStart: ws, avg: round(mean(values)), count: values.length }))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
}

/** Promedio móvil de `windowDays` días sobre cada día con mediciones. */
export function movingAverage(logs: readonly LogPoint[], windowDays = 7): MovingPoint[] {
  const byDay = new Map<string, number[]>()
  for (const l of logs) {
    const list = byDay.get(l.date)
    if (list) list.push(l.value)
    else byDay.set(l.date, [l.value])
  }
  const days = [...byDay.keys()].sort()
  return days.map((date) => {
    const inWindow = days.filter((d) => {
      const diff = daysBetween(date, d)
      return diff >= 0 && diff < windowDays
    })
    const values = inWindow.flatMap((d) => byDay.get(d) ?? [])
    return { date, value: round(mean(byDay.get(date) ?? [])), avg: round(mean(values)) }
  })
}

/**
 * Las `n` semanas consecutivas más recientes con al menos `minCount` mediciones cada una.
 * null si no hay suficientes.
 */
export function latestConsecutiveWeeks(
  weeks: readonly WeekAvg[],
  n: number,
  minCount: number,
): WeekAvg[] | null {
  const ok = weeks.filter((w) => w.count >= minCount)
  for (let end = ok.length; end >= n; end--) {
    const slice = ok.slice(end - n, end)
    const consecutive = slice.every((w, i) => i === 0 || daysBetween(w.weekStart, slice[i - 1]!.weekStart) === 7)
    if (consecutive) return slice
  }
  return null
}

/** Cambio semanal (kg/sem): último promedio semanal − primero, entre el nº de intervalos. */
export function weeklyRate(weeks: readonly WeekAvg[]): number {
  if (weeks.length < 2) return 0
  return round((weeks[weeks.length - 1]!.avg - weeks[0]!.avg) / (weeks.length - 1))
}

/** Tendencia informativa: cambio semanal entre las dos últimas semanas consecutivas con ≥ 2 pesajes. */
export function trendKgPerWeek(logs: readonly LogPoint[]): number | null {
  const weeks = latestConsecutiveWeeks(weeklyAverages(logs), 2, MIN_WEIGHINS_PER_WEEK)
  return weeks ? weeklyRate(weeks) : null
}

// ---------- Reglas de ajuste ----------

export type RuleCode = 'losing_fast' | 'gaining_fast' | 'stalled' | 'hold' | 'surplus_fast' | 'surplus_stalled' | 'maintain_gaining' | 'maintain_losing'

export interface Rule {
  code: RuleCode
  /** Cambio sugerido en kcal diarias (negativo = comer menos). 0 = mantener. */
  kcalDelta: number
  /** Rango textual sugerido, si aplica. */
  range: [number, number] | null
  title: string
  message: string
}

/** Umbral de bajada rápida: 0.5 kg/sem o 0.5 % del peso corporal (el que sea menor). */
export function fastLossThreshold(weightKg: number): number {
  return Math.min(0.5, round(weightKg * 0.005, 3))
}

/**
 * Reglas (orden de prioridad):
 * 1. Baja más de 0.5 kg/sem (o 0.5 % del peso) → +100 a +150 kcal.
 * 2. Sube más de 0.25 kg/sem → −100 a −150 kcal.
 * 3. Peso estable (|Δ| ≤ 0.1 kg/sem) y cintura igual o mayor → −100 kcal.
 * 4. Baja ~0.1-0.3 kg/sem y la cintura baja → mantener.
 * Cualquier otro caso → mantener y seguir observando.
 */
export function classify(rateKgPerWeek: number, weightKg: number, waistDeltaCm: number | null): Rule {
  const rate = rateKgPerWeek
  const lossThreshold = fastLossThreshold(weightKg)

  if (rate < 0 && -rate > lossThreshold) {
    const delta = -rate > 0.75 ? 150 : 100
    return {
      code: 'losing_fast',
      kcalDelta: delta,
      range: [100, 150],
      title: 'Estás bajando muy rápido',
      message: `Tu peso baja ${(-rate).toFixed(2)} kg/semana, más de lo recomendado para conservar músculo. Considera subir de +100 a +150 kcal al día.`,
    }
  }
  if (rate > 0.25) {
    const delta = rate > 0.5 ? -150 : -100
    return {
      code: 'gaining_fast',
      kcalDelta: delta,
      range: [-150, -100],
      title: 'Estás subiendo más de lo esperado',
      message: `Tu peso sube ${rate.toFixed(2)} kg/semana. Considera bajar de −100 a −150 kcal al día.`,
    }
  }
  if (Math.abs(rate) <= 0.1) {
    if (waistDeltaCm === null) {
      return {
        code: 'hold',
        kcalDelta: 0,
        range: null,
        title: 'Peso estable: falta la cintura',
        message: 'Tu peso está estable. Registra tu cintura cada semana para saber si conviene ajustar.',
      }
    }
    if (waistDeltaCm >= 0) {
      return {
        code: 'stalled',
        kcalDelta: -100,
        range: [-100, -100],
        title: 'Estancado',
        message: 'Tu peso está estable y tu cintura no baja. Considera bajar 100 kcal al día.',
      }
    }
    return {
      code: 'hold',
      kcalDelta: 0,
      range: null,
      title: 'Mantener: recomposición en marcha',
      message: 'Tu peso está estable y la cintura baja. Sigue igual.',
    }
  }
  if (rate < 0 && waistDeltaCm !== null && waistDeltaCm < 0) {
    return {
      code: 'hold',
      kcalDelta: 0,
      range: null,
      title: 'Mantener: vas bien',
      message: `Bajas ${(-rate).toFixed(2)} kg/semana y la cintura baja. No cambies nada.`,
    }
  }
  return {
    code: 'hold',
    kcalDelta: 0,
    range: null,
    title: 'Mantener y observar',
    message: 'Tus cambios son pequeños. Mantén el plan otras 3 semanas antes de ajustar.',
  }
}

/**
 * Reglas según el objetivo. Déficit y recomposición usan `classify` (se espera bajar o estar estable).
 * - Superávit: se espera subir despacio (hasta ~0.5 % del peso por semana). Más rápido → −100 kcal (más grasa que músculo);
 *   sin subir (< 0.05 kg/sem) → +100 kcal.
 * - Mantenimiento: se espera peso estable (|Δ| ≤ 0.15 kg/sem). Si se desvía solo se avisa (no hay cantidad que ajustar:
 *   para corregirlo se cambia de objetivo).
 */
export function classifyForGoal(goal: GoalMode, rateKgPerWeek: number, weightKg: number, waistDeltaCm: number | null): Rule {
  const rate = rateKgPerWeek
  if (goal === 'deficit' || goal === 'recomp') return classify(rate, weightKg, waistDeltaCm)

  if (goal === 'surplus') {
    const fastGain = round(weightKg * 0.005, 3)
    if (rate > fastGain) {
      return {
        code: 'surplus_fast',
        kcalDelta: -100,
        range: [-150, -100],
        title: 'Estás subiendo muy rápido',
        message: `Tu peso sube ${rate.toFixed(2)} kg/semana, más de ~${fastGain.toFixed(2)} kg (0.5 % de tu peso). Es probable que parte sea grasa. Considera bajar unas 100 kcal al día.`,
      }
    }
    if (rate < 0.05) {
      return {
        code: 'surplus_stalled',
        kcalDelta: 100,
        range: [100, 150],
        title: 'No estás subiendo',
        message: 'Tu peso no sube con el superávit actual. Considera subir unas 100 kcal al día.',
      }
    }
    return {
      code: 'hold',
      kcalDelta: 0,
      range: null,
      title: 'Mantener: vas bien',
      message: `Subes ${rate.toFixed(2)} kg/semana, un ritmo razonable para ganar músculo. No cambies nada.`,
    }
  }

  // maintain
  if (rate > 0.15) {
    return {
      code: 'maintain_gaining',
      kcalDelta: 0,
      range: null,
      title: 'Tu peso está subiendo',
      message: `Subes ${rate.toFixed(2)} kg/semana en mantenimiento: tu gasto real es menor al estimado. Si no buscas subir, cambia el objetivo a Recomposición en Ajustes.`,
    }
  }
  if (rate < -0.15) {
    return {
      code: 'maintain_losing',
      kcalDelta: 0,
      range: null,
      title: 'Tu peso está bajando',
      message: `Bajas ${(-rate).toFixed(2)} kg/semana en mantenimiento: tu gasto real es mayor al estimado. Si no buscas bajar, cambia el objetivo a Superávit en Ajustes.`,
    }
  }
  return {
    code: 'hold',
    kcalDelta: 0,
    range: null,
    title: 'Mantener: peso estable',
    message: 'Tu peso está estable, justo lo que buscas en mantenimiento. Sigue igual.',
  }
}

export type Evaluation =
  | { status: 'insufficient'; weeksFound: number; message: string }
  | {
      status: 'ready'
      rule: Rule
      rateKgPerWeek: number
      waistDeltaCm: number | null
      avgWeightKg: number
      from: string
      to: string
    }

interface EvaluateInput {
  weights: readonly LogPoint[]
  waists: readonly LogPoint[]
  /** Solo se usan datos desde esta fecha (último ajuste aplicado). */
  since?: string
  /** Objetivo del usuario; ausente = déficit (comportamiento anterior). */
  goal?: GoalMode
}

export function evaluateAdjustment({ weights, waists, since, goal = 'deficit' }: EvaluateInput): Evaluation {
  const w = since ? weights.filter((l) => l.date >= since) : weights
  const waistLogs = since ? waists.filter((l) => l.date >= since) : waists
  const weeks = weeklyAverages(w)
  const window = latestConsecutiveWeeks(weeks, EVALUATION_WEEKS, MIN_WEIGHINS_PER_WEEK)

  if (!window) {
    const found = weeks.filter((x) => x.count >= MIN_WEIGHINS_PER_WEEK).length
    return {
      status: 'insufficient',
      weeksFound: Math.min(found, EVALUATION_WEEKS),
      message: `Necesito ${EVALUATION_WEEKS} semanas seguidas con al menos ${MIN_WEIGHINS_PER_WEEK} pesajes cada una${since ? ' desde tu último ajuste' : ''}.`,
    }
  }

  const from = window[0]!.weekStart
  const to = addDays(window[window.length - 1]!.weekStart, 6)
  const inWindow = waistLogs.filter((l) => l.date >= from && l.date <= to).sort((a, b) => a.date.localeCompare(b.date))
  const waistDelta = inWindow.length >= 2 ? round(inWindow[inWindow.length - 1]!.value - inWindow[0]!.value, 1) : null
  const rate = weeklyRate(window)
  const avgWeight = window[window.length - 1]!.avg

  return {
    status: 'ready',
    rule: classifyForGoal(goal, rate, avgWeight, waistDelta),
    rateKgPerWeek: rate,
    waistDeltaCm: waistDelta,
    avgWeightKg: avgWeight,
    from,
    to,
  }
}

/**
 * Nueva cantidad (kcal/día) del objetivo tras aplicar `kcalDelta` (positivo = comer más): en déficit y recomposición
 * comer más es un déficit menor; en superávit, un superávit mayor. Siempre dentro del rango del objetivo.
 */
export function applyDeltaToGoal(goal: GoalMode, amount: number, kcalDelta: number): number {
  const range = GOAL_RANGE[goal]
  if (goal === 'maintain') return amount
  const next = goal === 'surplus' ? amount + kcalDelta : amount - kcalDelta
  return Math.min(range.max, Math.max(range.min, next))
}

/** Nuevo déficit tras aplicar `kcalDelta` (comer menos = más déficit), dentro de 0-500. */
export function applyDeltaToDeficit(deficit: number, kcalDelta: number): number {
  const next = deficit - kcalDelta
  return Math.min(LIMITS.deficit.max, Math.max(LIMITS.deficit.min, next))
}
