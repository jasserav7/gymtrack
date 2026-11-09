import type { ID, Session } from '../data/types'
import { localDateKey } from './nutrition'
import { doneSets, estimate1RM, setsVolume } from './training'

export interface ExercisePoint {
  startedAt: number
  date: string
  /** Mejor 1RM estimado (Epley) entre las series de la sesión. */
  e1rm: number
  volume: number
  topKg: number
  bestSet: { kg: number; reps: number }
}

/** Evolución de un ejercicio: un punto por sesión terminada, en orden cronológico. */
export function exerciseHistory(sessions: readonly Session[], exerciseId: ID): ExercisePoint[] {
  const points: ExercisePoint[] = []
  for (const s of sessions) {
    if (s.endedAt === undefined) continue
    const rows = s.exercises.filter((e) => e.exerciseId === exerciseId)
    const sets = rows.flatMap((e) => doneSets(e))
    if (sets.length === 0) continue
    let best = { kg: 0, reps: 0, e1rm: -1 }
    for (const set of sets) {
      const kg = set.kg ?? 0
      const reps = set.reps ?? 0
      const e = estimate1RM(kg, reps)
      if (e > best.e1rm) best = { kg, reps, e1rm: e }
    }
    points.push({
      startedAt: s.startedAt,
      date: localDateKey(new Date(s.startedAt)),
      e1rm: Math.round(best.e1rm * 10) / 10,
      volume: Math.round(rows.reduce((v, e) => v + setsVolume(e.sets), 0)),
      topKg: Math.max(...sets.map((x) => x.kg ?? 0)),
      bestSet: { kg: best.kg, reps: best.reps },
    })
  }
  return points.sort((a, b) => a.startedAt - b.startedAt)
}

/** Ids de ejercicios que tienen al menos una serie completada en alguna sesión terminada. */
export function exercisesWithHistory(sessions: readonly Session[]): Set<ID> {
  const ids = new Set<ID>()
  for (const s of sessions) {
    if (s.endedAt === undefined) continue
    for (const e of s.exercises) if (doneSets(e).length > 0) ids.add(e.exerciseId)
  }
  return ids
}
