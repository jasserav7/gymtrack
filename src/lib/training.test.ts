import { describe, expect, it } from 'vitest'
import type { Exercise, Session, Template } from '../data/types'
import {
  addExerciseToSession,
  addSessionSet,
  arrayMove,
  duplicateTemplate,
  estimate1RM,
  previousByExercise,
  previousSetAt,
  removeSessionSet,
  restOptions,
  sessionDoneCount,
  sessionFromTemplate,
  sessionVolume,
  slugify,
  suggestProgression,
  templateStats,
  updateSessionSet,
} from './training'

const template: Template = {
  id: 't1',
  title: 'Upper',
  order: 0,
  createdAt: 0,
  updatedAt: 0,
  exercises: [
    {
      id: 'r1',
      exerciseId: 'bench',
      note: 'pausa',
      restSec: 180,
      sets: [
        { repsMin: 4, repsMax: 5 },
        { repsMin: 4, repsMax: 5 },
      ],
    },
    { id: 'r2', exerciseId: 'row', note: '', restSec: 120, sets: [{ repsMin: 6, repsMax: 6 }] },
  ],
}

describe('plantillas', () => {
  it('templateStats cuenta ejercicios y series', () => {
    expect(templateStats(template)).toEqual({ exercises: 2, sets: 3 })
  })

  it('duplicateTemplate genera ids nuevos y no comparte referencias', () => {
    let n = 0
    const copy = duplicateTemplate(template, () => `n${n++}`, 5, 1)
    expect(copy.title).toBe('Upper (copia)')
    expect(copy.id).not.toBe(template.id)
    expect(copy.exercises[0]!.id).not.toBe('r1')
    copy.exercises[0]!.sets[0]!.repsMax = 99
    expect(template.exercises[0]!.sets[0]!.repsMax).toBe(5)
  })

  it('arrayMove reordena y tolera índices inválidos', () => {
    expect(arrayMove([1, 2, 3], 0, 2)).toEqual([2, 3, 1])
    expect(arrayMove([1, 2, 3], 2, 0)).toEqual([3, 1, 2])
    expect(arrayMove([1, 2, 3], 5, 0)).toEqual([1, 2, 3])
  })

  it('slugify quita acentos y símbolos', () => {
    expect(slugify('Bench Press (Smith Machine)')).toBe('bench-press-smith-machine')
    expect(slugify('Extensión de Tríceps')).toBe('extension-de-triceps')
  })

  it('restOptions incluye el valor actual', () => {
    expect(restOptions(90)).toContain(90)
    expect(restOptions(100)).toContain(100)
    expect(restOptions(100)).toEqual([...restOptions(100)].sort((a, b) => a - b))
  })
})

describe('sesión', () => {
  it('sessionFromTemplate copia objetivos, descanso y nota', () => {
    const s = sessionFromTemplate(template, 's1', 1000)
    expect(s.exercises).toHaveLength(2)
    expect(s.exercises[0]!.restSec).toBe(180)
    expect(s.exercises[0]!.note).toBe('pausa')
    expect(s.exercises[0]!.sets).toHaveLength(2)
    expect(s.exercises[0]!.targets[0]).toEqual({ repsMin: 4, repsMax: 5 })
    expect(s.endedAt).toBeUndefined()
  })

  it('updateSessionSet / addSessionSet / removeSessionSet son inmutables', () => {
    const s = sessionFromTemplate(template, 's1', 1000)
    const s2 = updateSessionSet(s, 0, 1, { kg: 60, reps: 5, done: true })
    expect(s.exercises[0]!.sets[1]!.done).toBe(false)
    expect(s2.exercises[0]!.sets[1]).toMatchObject({ kg: 60, reps: 5, done: true })
    expect(addSessionSet(s2, 0).exercises[0]!.sets).toHaveLength(3)
    expect(removeSessionSet(s2, 0, 0).exercises[0]!.sets).toHaveLength(1)
  })

  it('addExerciseToSession añade con una serie vacía', () => {
    const ex: Exercise = { id: 'curl', name: 'Curl', muscle: 'Bíceps', equipment: 'Mancuerna', isCustom: false, archived: false }
    const s = addExerciseToSession(sessionFromTemplate(template, 's', 0), ex, 'row-x')
    expect(s.exercises.at(-1)).toMatchObject({ id: 'row-x', exerciseId: 'curl' })
    expect(s.exercises.at(-1)!.sets).toHaveLength(1)
  })

  it('volumen y series hechas solo cuentan series completadas', () => {
    let s = sessionFromTemplate(template, 's1', 0)
    s = updateSessionSet(s, 0, 0, { kg: 60, reps: 5, done: true })
    s = updateSessionSet(s, 0, 1, { kg: 100, reps: 5, done: false })
    expect(sessionDoneCount(s)).toBe(1)
    expect(sessionVolume(s)).toBe(300)
  })
})

describe('sesión anterior y progresión', () => {
  const mk = (id: string, startedAt: number, endedAt: number | undefined, kg: number, reps: number[]): Session => ({
    id,
    title: 'x',
    startedAt,
    endedAt,
    exercises: [
      {
        id: 'r',
        exerciseId: 'bench',
        note: '',
        restSec: 90,
        targets: [],
        sets: reps.map((r) => ({ kg, reps: r, done: true })),
      },
    ],
  })

  it('previousByExercise usa la sesión terminada más reciente e ignora la activa', () => {
    const map = previousByExercise([mk('old', 1, 2, 50, [5]), mk('new', 10, 11, 60, [5, 4]), mk('active', 20, undefined, 99, [1])])
    expect(map.get('bench')?.map((s) => s.kg)).toEqual([60, 60])
  })

  it('previousSetAt usa la última serie si hay menos', () => {
    const sets = [{ kg: 60, reps: 5, done: true }, { kg: 62, reps: 4, done: true }]
    expect(previousSetAt(sets, 0)?.kg).toBe(60)
    expect(previousSetAt(sets, 5)?.kg).toBe(62)
    expect(previousSetAt(undefined, 0)).toBeUndefined()
  })

  const targets = [{ repsMin: 4, repsMax: 5 }, { repsMin: 4, repsMax: 5 }]

  it('sugiere subir peso si se alcanzó el tope en todas las series', () => {
    const p = suggestProgression([{ kg: 60, reps: 5, done: true }, { kg: 60, reps: 5, done: true }], targets)
    expect(p?.nextKg).toBe(62.5)
  })

  it('no sugiere si alguna serie quedó por debajo del tope', () => {
    expect(suggestProgression([{ kg: 60, reps: 5, done: true }, { kg: 60, reps: 4, done: true }], targets)).toBeNull()
  })

  it('no sugiere sin historial o con menos series que el objetivo', () => {
    expect(suggestProgression(undefined, targets)).toBeNull()
    expect(suggestProgression([{ kg: 60, reps: 5, done: true }], targets)).toBeNull()
    expect(suggestProgression([{ kg: 60, reps: 9, done: true }], [])).toBeNull()
  })

  it('estimate1RM (Epley)', () => {
    expect(estimate1RM(100, 1)).toBe(100)
    expect(estimate1RM(100, 5)).toBeCloseTo(116.67, 1)
    expect(estimate1RM(0, 5)).toBe(0)
  })
})
