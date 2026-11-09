import type { Settings } from '../../data/types'
import { FACTOR_DAY_TYPES, DAY_TYPE_LABELS, STEPS_LIMITS, factorFor } from '../../lib/nutrition'

/** Rangos de entrada aceptados (errores bloquean el guardado). */
export function inputErrors(s: Settings): string[] {
  const errors: string[] = []
  if (!(s.weightKg >= 30 && s.weightKg <= 300)) errors.push('El peso debe estar entre 30 y 300 kg.')
  if (!(s.heightCm >= 100 && s.heightCm <= 250)) errors.push('La estatura debe estar entre 100 y 250 cm.')
  if (!(s.age >= 12 && s.age <= 100)) errors.push('La edad debe estar entre 12 y 100 años.')
  if (!(s.fatPerKg >= 0.3 && s.fatPerKg <= 3)) errors.push('La grasa debe estar entre 0.3 y 3 g/kg.')
  for (const d of FACTOR_DAY_TYPES) {
    const f = factorFor(s.factors, d)
    if (!(f >= 1 && f <= 2.5)) {
      errors.push(`El factor de ${DAY_TYPE_LABELS[d].toLowerCase()} debe estar entre 1.0 y 2.5.`)
    }
  }
  if (s.stepsGoal !== undefined && !(s.stepsGoal >= STEPS_LIMITS.min && s.stepsGoal <= STEPS_LIMITS.max)) {
    errors.push(`Los pasos deben estar entre ${STEPS_LIMITS.min} y ${STEPS_LIMITS.max}.`)
  }
  return errors
}
