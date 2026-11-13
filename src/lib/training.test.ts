import { describe, expect, it } from 'vitest'
import type { Exercise, Session, Template } from '../data/types'
import {
  addExerciseToSession,
  addSessionSet,
  applyKgToPending,
  arrayMove,
  beatsWeightRecord,
  formatKg,
  duplicateTemplate,
  estimatedDurationSec,
  formatDuration,
  repsSummary,
  routineUpdate,
  NO_RANGE,
  rangeOptions,
  rangeValue,
  setReps,
  withRange,
  withReps,
  setsByMuscle,
  finalizeSession,
  unfinishedSetCount,
  formatRestLabel,
  prefillSet,
  updateSessionExercise,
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

  const done = (kg: number, reps: number) => ({ kg, reps, done: true })

  it('toca +2,5 kg si se alcanzó el tope en todas las series', () => {
    const p = suggestProgression([done(60, 5), done(60, 5)], targets)
    expect(p).toEqual({ lastKg: 60, lastReps: 5, nextKg: 62.5, kind: 'up' })
  })

  it('toca +1,25 kg si solo la serie más pesada llegó al tope y ninguna bajó del mínimo', () => {
    const p = suggestProgression([done(60, 5), done(60, 4)], targets)
    expect(p?.kind).toBe('micro')
    expect(p?.nextKg).toBe(61.25)
  })

  it('repite el peso si alguna serie bajó del mínimo o no se llegó al tope', () => {
    expect(suggestProgression([done(60, 5), done(60, 3)], targets)).toMatchObject({ kind: 'hold', nextKg: 60 })
    expect(suggestProgression([done(60, 4), done(60, 4)], targets)).toMatchObject({ kind: 'hold', nextKg: 60 })
  })

  it('con series de distinto peso, parte de la más pesada', () => {
    const p = suggestProgression([done(80, 8), done(80, 8), done(80, 7), done(77.5, 8)], [{ repsMin: 6, repsMax: 8 }, { repsMin: 6, repsMax: 8 }, { repsMin: 6, repsMax: 8 }, { repsMin: 6, repsMax: 8 }])
    expect(p).toMatchObject({ lastKg: 80, lastReps: 8, kind: 'micro', nextKg: 81.25 })
  })

  it('sin objetivo de reps solo repite; sin historial o sin peso no hay sugerencia', () => {
    expect(suggestProgression([done(60, 9)], [])).toMatchObject({ kind: 'hold', nextKg: 60 })
    expect(suggestProgression(undefined, targets)).toBeNull()
    expect(suggestProgression([done(0, 15)], targets)).toBeNull()
  })

  it('applyKgToPending cambia solo las series sin hacer del ejercicio indicado', () => {
    const s = {
      id: 's', title: 't', startedAt: 0, createdAt: 0, updatedAt: 0,
      exercises: [{ id: 'e', exerciseId: 'x', restSec: 90, note: '', targets: [], sets: [{ kg: 80, reps: 8, done: true }, { kg: 80, reps: 8, done: false }] }],
    } as unknown as Session
    const next = applyKgToPending(s, 0, 82.5)
    expect(next.exercises[0]!.sets.map((x) => x.kg)).toEqual([80, 82.5])
  })

  it('formatKg usa coma decimal y beatsWeightRecord exige superar el récord', () => {
    expect(formatKg(82.5)).toBe('82,5')
    expect(formatKg(80)).toBe('80')
    expect(beatsWeightRecord(82.5, 80)).toBe(true)
    expect(beatsWeightRecord(80, 80)).toBe(false)
    expect(beatsWeightRecord(82.5, undefined)).toBe(false)
  })

  it('estimate1RM (Epley)', () => {
    expect(estimate1RM(100, 1)).toBe(100)
    expect(estimate1RM(100, 5)).toBeCloseTo(116.67, 1)
    expect(estimate1RM(0, 5)).toBe(0)
  })
})

describe('valores prellenados (como Hevy)', () => {
  const prev = new Map([['bench', [{ kg: 60, reps: 5, done: true }, { kg: 62.5, reps: 4, done: true }]]])

  it('prefillSet: sesión anterior > objetivo de la rutina > vacío', () => {
    expect(prefillSet({ kg: 20, reps: 7, done: true }, { repsMin: 6, repsMax: 8, targetKg: 15 })).toEqual({ kg: 20, reps: 7, done: false })
    expect(prefillSet(undefined, { repsMin: 4, repsMax: 5, targetKg: 15 })).toEqual({ kg: 15, reps: 5, done: false })
    expect(prefillSet(undefined, { repsMin: 4, repsMax: 5 })).toEqual({ kg: null, reps: 5, done: false })
    expect(prefillSet(undefined, undefined)).toEqual({ kg: null, reps: null, done: false })
  })

  it('sessionFromTemplate rellena con la sesión anterior y nunca marca series como hechas', () => {
    const s = sessionFromTemplate(template, 's', 0, prev)
    expect(s.exercises[0]!.sets.map((x) => [x.kg, x.reps, x.done])).toEqual([[60, 5, false], [62.5, 4, false]])
    // 'row' no tiene historial: reps = tope del rango objetivo (6)
    expect(s.exercises[1]!.sets[0]).toEqual({ kg: null, reps: 6, done: false })
  })

  it('sin historial usa el tope del rango, así el check siempre se puede marcar', () => {
    const s = sessionFromTemplate(template, 's', 0)
    expect(s.exercises[0]!.sets.every((x) => x.reps === 5 && !x.done)).toBe(true)
  })

  it('addSessionSet copia kg y reps de la última serie', () => {
    let s = sessionFromTemplate(template, 's', 0)
    s = updateSessionSet(s, 0, 1, { kg: 70, reps: 3 })
    const added = addSessionSet(s, 0).exercises[0]!.sets
    expect(added).toHaveLength(3)
    expect(added[2]).toEqual({ kg: 70, reps: 3, done: false })
  })

  it('updateSessionExercise cambia descanso y nota solo en la sesión', () => {
    const s = sessionFromTemplate(template, 's', 0)
    const s2 = updateSessionExercise(s, 0, { restSec: 120, note: 'ok' })
    expect(s2.exercises[0]).toMatchObject({ restSec: 120, note: 'ok' })
    expect(s.exercises[0]!.restSec).toBe(180)
    expect(template.exercises[0]!.restSec).toBe(180)
  })

  it('formatRestLabel', () => {
    expect(formatRestLabel(90)).toBe('1min 30s')
    expect(formatRestLabel(180)).toBe('3min 0s')
    expect(formatRestLabel(45)).toBe('45s')
  })
})

describe('terminar y guardar la sesión', () => {
  const base = (): Session => {
    let s = sessionFromTemplate(template, 's1', 1_000_000)
    s = updateSessionSet(s, 0, 0, { kg: 60, reps: 5, done: true })
    // serie 2 del press queda prellenada pero sin hacer; el ejercicio 'row' no se toca
    return s
  }

  it('unfinishedSetCount cuenta las series sin marcar', () => {
    expect(unfinishedSetCount(base())).toBe(2) // press serie 2 + remo serie 1
  })

  it('finalizeSession conserva solo series hechas y quita ejercicios sin series hechas', () => {
    const f = finalizeSession(base(), { title: '  Upper A ', notes: '  buena sesión ', now: 1_000_000 + 45 * 60_000 })
    expect(f.title).toBe('Upper A')
    expect(f.notes).toBe('buena sesión')
    expect(f.exercises).toHaveLength(1)
    expect(f.exercises[0]!.sets).toHaveLength(1)
    expect(f.endedAt).toBe(1_000_000 + 45 * 60_000)
  })

  it('título vacío conserva el original y notas vacías se omiten', () => {
    const f = finalizeSession(base(), { title: '   ', notes: '  ', now: 2_000_000 })
    expect(f.title).toBe('Upper')
    expect(f.notes).toBeUndefined()
  })

  it('cambiar la fecha desplaza inicio y fin conservando la duración', () => {
    const f = finalizeSession(base(), { title: 'Upper', notes: '', now: 1_000_000 + 30 * 60_000, startedAt: 500_000 })
    expect(f.startedAt).toBe(500_000)
    expect(f.endedAt).toBe(500_000 + 30 * 60_000)
  })

  it('no modifica la sesión original', () => {
    const s = base()
    finalizeSession(s, { title: 'X', notes: 'n', now: 9_000_000 })
    expect(s.endedAt).toBeUndefined()
    expect(s.exercises).toHaveLength(2)
  })
})

describe('resumen de la rutina', () => {
  const ex = (id: string, restSec: number, reps: Array<[number, number]>) => ({
    id: `r-${id}`,
    exerciseId: id,
    note: '',
    restSec,
    sets: reps.map(([repsMin, repsMax]) => ({ repsMin, repsMax })),
  })

  it('la duración estimada de «Upper» coincide con la de Hevy (43 min)', () => {
    const upper = {
      exercises: [
        ex('a', 90, [[8, 8], [8, 8]]),
        ex('b', 180, [[4, 5], [4, 5]]),
        ex('c', 150, [[6, 6]]),
        ex('d', 120, [[4, 4]]),
        ex('e', 150, [[5, 6], [5, 6]]),
        ex('f', 180, [[5, 5], [5, 5]]),
        ex('g', 120, [[5, 7], [5, 7]]),
        ex('h', 90, [[3, 6], [3, 6]]),
        ex('i', 90, [[7, 7]]),
      ],
    }
    expect(formatDuration(estimatedDurationSec(upper))).toBe('43 min')
  })

  it('formatea horas', () => {
    expect(formatDuration(3900)).toBe('1 h 5 min')
    expect(formatDuration(120)).toBe('2 min')
  })

  it('cuenta las series por músculo, de más a menos, y usa «Otro» si el ejercicio ya no existe', () => {
    const t = { exercises: [ex('x', 60, [[5, 5], [5, 5]]), ex('y', 60, [[5, 5]]), ex('z', 60, [[5, 5], [5, 5], [5, 5]]), ex('fantasma', 60, [[5, 5]])] }
    const byId = new Map([
      ['x', { muscle: 'Pecho' as const }],
      ['y', { muscle: 'Pecho' as const }],
      ['z', { muscle: 'Hombros' as const }],
    ])
    expect(setsByMuscle(t, byId)).toEqual([
      { muscle: 'Hombros', sets: 3 },
      { muscle: 'Pecho', sets: 3 },
      { muscle: 'Otro', sets: 1 },
    ])
  })

  it('resume las reps: iguales, rango o rango completo si varían', () => {
    expect(repsSummary([{ repsMin: 8, repsMax: 8 }])).toBe('8')
    expect(repsSummary([{ repsMin: 7, repsMax: 8 }, { repsMin: 7, repsMax: 8 }])).toBe('7-8')
    expect(repsSummary([{ repsMin: 4, repsMax: 5 }, { repsMin: 6, repsMax: 8 }])).toBe('4-8')
    expect(repsSummary([])).toBe('—')
  })
})

describe('reps hechas y rango de la serie', () => {
  it('las reps de la serie son las indicadas o, si no, el tope del rango', () => {
    expect(setReps({ repsMax: 8 })).toBe(8)
    expect(setReps({ reps: 7, repsMax: 8 })).toBe(7)
  })

  it('la sesión se precarga con las reps de la serie (si no hubo sesión anterior)', () => {
    expect(prefillSet(undefined, { reps: 7, repsMin: 6, repsMax: 8 }).reps).toBe(7)
    expect(prefillSet(undefined, { repsMin: 6, repsMax: 8 }).reps).toBe(8)
    expect(prefillSet({ kg: 20, reps: 9, done: true }, { reps: 7, repsMin: 6, repsMax: 8 }).reps).toBe(9) // lo anterior manda
  })

  it('elegir un rango no toca las reps; quitarlo fija min = max = reps', () => {
    const set = { reps: 7, repsMin: 8, repsMax: 12 }
    expect(withRange(set, '6-8')).toEqual({ reps: 7, repsMin: 6, repsMax: 8 })
    expect(withRange(set, NO_RANGE)).toEqual({ reps: 7, repsMin: 7, repsMax: 7 })
    expect(withRange({ repsMin: 8, repsMax: 12 }, NO_RANGE)).toEqual({ reps: 12, repsMin: 12, repsMax: 12 })
    expect(withRange(set, 'basura')).toBe(set)
  })

  it('cambiar las reps: con rango se conserva; sin rango el rango sigue a las reps', () => {
    expect(withReps({ repsMin: 6, repsMax: 8 }, 7)).toEqual({ reps: 7, repsMin: 6, repsMax: 8 })
    expect(withReps({ repsMin: 8, repsMax: 8 }, 10)).toEqual({ reps: 10, repsMin: 10, repsMax: 10 })
  })

  it('el selector ofrece los rangos habituales y conserva uno antiguo que no está en la lista', () => {
    const values = rangeOptions('6-8').map((o) => o.value)
    for (const r of ['none', '4-8', '5-8', '6-8', '8-10', '10-12', '12-15']) expect(values).toContain(r)
    expect(rangeOptions('4-5').map((o) => o.value)).toContain('4-5')
    expect(rangeOptions('4-5').filter((o) => o.value === '4-5')).toHaveLength(1)
    expect(rangeValue({ repsMin: 4, repsMax: 8 })).toBe('4-8')
    expect(rangeValue({ repsMin: 8, repsMax: 8 })).toBe(NO_RANGE)
  })
})

describe('actualizar la rutina con el entrenamiento', () => {
  const tpl: Template = {
    id: 't',
    title: 'Upper',
    order: 0,
    createdAt: 0,
    updatedAt: 0,
    exercises: [
      { id: 'r1', exerciseId: 'press', note: '', restSec: 90, sets: [{ targetKg: 20, repsMin: 6, repsMax: 8 }, { targetKg: 20, repsMin: 6, repsMax: 8 }] },
      { id: 'r2', exerciseId: 'curl', note: '', restSec: 60, sets: [{ repsMin: 10, repsMax: 10 }] },
    ],
  }
  const done = (kg: number | null, reps: number | null, d = true) => ({ kg, reps, done: d })
  const sess = (exs: Array<[string, ReturnType<typeof done>[]]>) => ({
    exercises: exs.map(([exerciseId, sets], i) => ({ id: `s${i}`, exerciseId, note: '', restSec: 0, targets: [], sets })),
  })

  it('sin diferencias no propone nada', () => {
    const r = routineUpdate(tpl, sess([['press', [done(20, 8), done(20, 8)]], ['curl', [done(null, 10)]]]))
    expect(r.changes).toEqual([])
    expect(r.template).toEqual(tpl)
  })

  it('actualiza kg y reps de las series hechas y conserva el rango', () => {
    const r = routineUpdate(tpl, sess([['press', [done(22.5, 7), done(20, 8)]]]))
    expect(r.changes).toEqual([{ exerciseId: 'press', set: 1, kg: { from: 20, to: 22.5 }, reps: { from: 8, to: 7 } }])
    expect(r.template.exercises[0]!.sets[0]).toEqual({ targetKg: 22.5, reps: 7, repsMin: 6, repsMax: 8 })
    expect(r.template.exercises[0]!.sets[1]).toEqual(tpl.exercises[0]!.sets[1]) // sin cambios
  })

  it('una serie sin rango sigue a las reps', () => {
    const r = routineUpdate(tpl, sess([['curl', [done(12, 12)]]]))
    expect(r.template.exercises[1]!.sets[0]).toEqual({ targetKg: 12, reps: 12, repsMin: 12, repsMax: 12 })
  })

  it('las series sin hacer no cambian la rutina ni se borran; cuenta la posición real de la serie', () => {
    const r = routineUpdate(tpl, sess([['press', [done(20, 8, false), done(25, 5)]]]))
    expect(r.template.exercises[0]!.sets).toHaveLength(2)
    expect(r.template.exercises[0]!.sets[0]).toEqual(tpl.exercises[0]!.sets[0])
    expect(r.template.exercises[0]!.sets[1]).toMatchObject({ targetKg: 25, reps: 5 })
    expect(r.changes.map((c) => c.set)).toEqual([2])
  })

  it('si hiciste más series que las planeadas, las añade copiando la última', () => {
    const r = routineUpdate(tpl, sess([['press', [done(20, 8), done(20, 8), done(20, 6)]]]))
    expect(r.template.exercises[0]!.sets).toHaveLength(3)
    expect(r.template.exercises[0]!.sets[2]).toMatchObject({ targetKg: 20, reps: 6, repsMin: 6, repsMax: 8 })
    expect(r.changes).toEqual([{ exerciseId: 'press', set: 3, added: true, kg: { from: 20, to: 20 }, reps: { from: 8, to: 6 } }])
  })

  it('ignora ejercicios que no están en la rutina y no modifica la rutina original', () => {
    const before = JSON.stringify(tpl)
    const r = routineUpdate(tpl, sess([['sentadilla', [done(60, 5)]]]))
    expect(r.changes).toEqual([])
    expect(JSON.stringify(tpl)).toBe(before)
  })
})
