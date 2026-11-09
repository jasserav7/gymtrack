import { describe, expect, it } from 'vitest'
import type { Session } from '../data/types'
import { exerciseHistory, exercisesWithHistory } from './history'

const mk = (id: string, startedAt: number, sets: Array<[number, number, boolean]>, ended = true): Session => ({
  id,
  title: 'x',
  startedAt,
  endedAt: ended ? startedAt + 1000 : undefined,
  exercises: [
    {
      id: 'r',
      exerciseId: 'bench',
      note: '',
      restSec: 90,
      targets: [],
      sets: sets.map(([kg, reps, done]) => ({ kg, reps, done })),
    },
    { id: 'r2', exerciseId: 'other', note: '', restSec: 90, targets: [], sets: [{ kg: 10, reps: 10, done: true }] },
  ],
})

describe('history', () => {
  const sessions = [
    mk('b', 2_000_000_000, [[62.5, 5, true], [62.5, 4, true]]),
    mk('a', 1_000_000_000, [[60, 5, true], [100, 5, false]]),
    mk('active', 3_000_000_000, [[200, 5, true]], false),
  ]

  it('un punto por sesión terminada, en orden cronológico, ignorando series sin completar y la sesión activa', () => {
    const h = exerciseHistory(sessions, 'bench')
    expect(h.map((p) => p.startedAt)).toEqual([1_000_000_000, 2_000_000_000])
    expect(h[0]).toMatchObject({ topKg: 60, volume: 300, bestSet: { kg: 60, reps: 5 } })
    expect(h[1]!.volume).toBe(563) // 562.5 redondeado
    expect(h[1]!.e1rm).toBeCloseTo(72.9, 1) // 62.5 × (1 + 5/30)
  })

  it('exercisesWithHistory', () => {
    expect([...exercisesWithHistory(sessions)].sort()).toEqual(['bench', 'other'])
    expect(exerciseHistory(sessions, 'nada')).toEqual([])
  })
})
