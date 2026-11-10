/**
 * Series de calentamiento: cada paso es un porcentaje del peso de trabajo y unas repeticiones.
 * Funciones puras (sin DB ni DOM). Cada persona define sus pasos en Ajustes.
 */

export interface WarmupStep {
  /** % del peso de trabajo (10-95). */
  pct: number
  /** Repeticiones de la serie de calentamiento (1-30). */
  reps: number
}

/** Los del propietario: 60 % × 6 y 80 % × 2. Sirven de punto de partida para cualquiera. */
export const DEFAULT_WARMUP: readonly WarmupStep[] = [
  { pct: 60, reps: 6 },
  { pct: 80, reps: 2 },
]

export const MAX_WARMUP_STEPS = 4
export const WARMUP_PCT_RANGE = { min: 10, max: 95 } as const
export const WARMUP_REPS_RANGE = { min: 1, max: 30 } as const

/** Los pesos se redondean a discos de 1.25 kg por lado (2.5 kg en total), igual que la progresión. */
export const WARMUP_ROUND_KG = 2.5

/** Pasos del usuario; sin configurar = los de siempre. Una lista vacía significa «sin calentamiento». */
export function warmupSteps(settings: { warmup?: readonly WarmupStep[] }): readonly WarmupStep[] {
  return settings.warmup ?? DEFAULT_WARMUP
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Deja los pasos dentro de los rangos permitidos (enteros, máximo `MAX_WARMUP_STEPS`). */
export function sanitizeWarmup(steps: readonly WarmupStep[]): WarmupStep[] {
  return steps.slice(0, MAX_WARMUP_STEPS).map((s) => ({
    pct: clamp(Math.round(s.pct), WARMUP_PCT_RANGE.min, WARMUP_PCT_RANGE.max),
    reps: clamp(Math.round(s.reps), WARMUP_REPS_RANGE.min, WARMUP_REPS_RANGE.max),
  }))
}

export function roundToPlate(kg: number, step = WARMUP_ROUND_KG): number {
  return Math.round(Math.round(kg / step) * step * 100) / 100
}

export interface WarmupSet {
  kg: number
  reps: number
  pct: number
}

/**
 * Series de calentamiento para un peso de trabajo. Se omiten los pasos que, ya redondeados, no quedan por debajo
 * del peso de trabajo (no calientan) o repiten el peso del paso anterior (p. ej. 60 % y 80 % de 5 kg).
 * Sin peso de trabajo (0 o vacío) no hay nada que calcular.
 */
export function warmupPlan(workKg: number | null | undefined, steps: readonly WarmupStep[]): WarmupSet[] {
  if (!workKg || workKg <= 0) return []
  const out: WarmupSet[] = []
  for (const s of [...steps].sort((a, b) => a.pct - b.pct)) {
    const kg = roundToPlate(workKg * (s.pct / 100))
    if (kg <= 0 || kg >= workKg) continue
    if (out.at(-1)?.kg === kg) continue
    out.push({ kg, reps: s.reps, pct: s.pct })
  }
  return out
}

/** Texto corto de un paso, p. ej. «60 % × 6». */
export function formatWarmupStep(s: WarmupStep): string {
  return `${s.pct} % × ${s.reps}`
}
