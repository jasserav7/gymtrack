import type { Repositories } from './repositories'
import { catalogId, EXERCISE_CATALOG } from './exerciseCatalog'
import type { Template, TemplateExercise } from './types'

export const SEED_VERSION = 1

/**
 * Cuentas que reciben las rutinas Upper/Lower de ejemplo al empezar. El resto de usuarios empieza SIN rutinas
 * (solo con la biblioteca de ejercicios) y crea las suyas.
 */
const ROUTINE_SEED_EMAILS: readonly string[] = ['persona@example.com']

export function shouldSeedRoutines(email: string | null | undefined): boolean {
  return !!email && ROUTINE_SEED_EMAILS.includes(email.trim().toLowerCase())
}

/** [nombre, series, repsMin, repsMax, descansoSeg] */
type Row = readonly [string, number, number, number, number]

const UPPER: readonly Row[] = [
  ['Single Arm Lateral Raise (Cable)', 2, 8, 8, 90],
  ['Bench Press (Smith Machine)', 2, 4, 5, 180],
  ['Incline Bench Press (Smith Machine)', 1, 6, 6, 150],
  ['Overhead Press (Smith Machine)', 1, 4, 4, 120],
  ['Lat Pulldown (Cable)', 2, 5, 6, 150],
  ['T Bar Row', 2, 5, 5, 180],
  ['Single Arm Triceps Pushdown (Cable)', 2, 5, 7, 120],
  ['Preacher Curl (Dumbbell)', 2, 3, 6, 90],
  ['Hammer Curl (Dumbbell)', 1, 7, 7, 90],
]

const LOWER: readonly Row[] = [
  ['Standing Calf Raise (Smith Machine)', 2, 6, 6, 120],
  ['Hip Adduction (Machine)', 1, 6, 6, 90],
  ['Leg Extension (Machine)', 2, 6, 7, 150],
  ['Lying Leg Curl (Machine)', 2, 6, 7, 150],
  ['Straight Leg Deadlift', 1, 6, 6, 180],
  ['Cable Crunch', 2, 7, 7, 150],
]

function build(id: string, title: string, order: number, rows: readonly Row[], now: number): Template {
  const exercises: TemplateExercise[] = rows.map(([name, sets, min, max, rest], i) => ({
    id: `${id}-${i + 1}`,
    exerciseId: catalogId(name),
    note: '',
    restSec: rest,
    sets: Array.from({ length: sets }, () => ({ repsMin: min, repsMax: max })),
  }))
  return { id, title, order, exercises, createdAt: now, updatedAt: now }
}

export function seedTemplates(now: number): Template[] {
  return [build('tpl-upper', 'Upper', 0, UPPER, now), build('tpl-lower', 'Lower', 1, LOWER, now)]
}

/**
 * Carga el catálogo de ejercicios (para todos) y, solo si `options.routines`, las rutinas iniciales. Idempotente: no pisa
 * ejercicios ni rutinas existentes, y las rutinas solo se crean la primera vez (antes de que exista `seedVersion`).
 */
export async function ensureSeed(repos: Repositories, options: { routines: boolean }): Promise<void> {
  const settings = await repos.settings.get()
  if (!settings || settings.seedVersion === SEED_VERSION) return

  const existing = new Set((await repos.exercises.list()).map((e) => e.id))
  await repos.exercises.saveMany(EXERCISE_CATALOG.filter((e) => !existing.has(e.id)).map((e) => ({ ...e })))

  if (options.routines && settings.seedVersion === undefined) {
    const have = new Set((await repos.templates.list()).map((t) => t.id))
    for (const t of seedTemplates(Date.now())) {
      if (!have.has(t.id)) await repos.templates.save(t)
    }
  }

  const fresh = await repos.settings.get()
  if (fresh) await repos.settings.save({ ...fresh, seedVersion: SEED_VERSION })
}
