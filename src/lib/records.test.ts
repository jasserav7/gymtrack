import { describe, expect, it } from 'vitest'
import type { Session, SessionSet } from '../data/types'
import { exerciseRecords, formatRecord, newRecords, recordList } from './records'

const set = (kg: number | null, reps: number, done = true): SessionSet => ({ kg, reps, done })

function session(id: string, startedAt: number, sets: SessionSet[], opts: { exerciseId?: string; warmups?: SessionSet[]; ended?: boolean } = {}): Session {
  return {
    id,
    title: 'Test',
    startedAt,
    endedAt: opts.ended === false ? undefined : startedAt + 3_600_000,
    exercises: [{ id: `${id}-e`, exerciseId: opts.exerciseId ?? 'bench', note: '', restSec: 90, targets: [], sets, warmups: opts.warmups }],
  }
}

describe('récords personales', () => {
  it('calcula peso, 1RM estimado y mejor serie con su fecha', () => {
    const r = exerciseRecords([session('a', 1000, [set(60, 8), set(70, 3), set(50, 12)])], 'bench')
    expect(r.weight).toMatchObject({ value: 70, kg: 70, reps: 3, startedAt: 1000 })
    expect(r.e1rm?.value).toBe(77) // 70 × (1 + 3/30)
    expect(r.volume).toMatchObject({ value: 600, kg: 50, reps: 12 })
    expect(r.reps).toBeUndefined()
  })

  it('ignora series sin marcar, calentamientos, sesiones sin terminar y otros ejercicios', () => {
    const r = exerciseRecords(
      [
        session('a', 1000, [set(60, 5), set(100, 5, false)], { warmups: [set(200, 5)] }),
        session('b', 2000, [set(150, 5)], { ended: false }),
        session('c', 3000, [set(300, 5)], { exerciseId: 'squat' }),
      ],
      'bench',
    )
    expect(r.weight?.value).toBe(60)
  })

  it('peso corporal: guarda solo el máximo de repeticiones', () => {
    const r = exerciseRecords([session('a', 1000, [set(null, 10), set(0, 14)], { exerciseId: 'pullup' })], 'pullup')
    expect(r.reps?.value).toBe(14)
    expect(r.weight).toBeUndefined()
    expect(recordList(r).map((x) => x.kind)).toEqual(['reps'])
  })

  it('en un empate conserva la marca más antigua', () => {
    const r = exerciseRecords([session('b', 2000, [set(60, 5)]), session('a', 1000, [set(60, 5)])], 'bench')
    expect(r.weight?.startedAt).toBe(1000)
  })
})

describe('récords nuevos de una sesión', () => {
  const before = [session('a', 1000, [set(60, 8)]), session('b', 2000, [set(62.5, 6)])]

  it('detecta lo que supera al historial, con la marca anterior', () => {
    const today = session('c', 3000, [set(65, 8)])
    const found = newRecords(before, today)
    expect(found.map((f) => f.kind).sort()).toEqual(['e1rm', 'volume', 'weight'].sort())
    expect(found.find((f) => f.kind === 'weight')).toMatchObject({ value: 65, before: 62.5, reps: 8 })
  })

  it('un mejor volumen sin más peso también cuenta como récord de serie', () => {
    const found = newRecords(before, session('c', 3000, [set(60, 12)]))
    expect(found.map((f) => f.kind)).toContain('volume')
    expect(found.map((f) => f.kind)).not.toContain('weight')
  })

  it('igualar no es récord, ni hacerlo peor', () => {
    expect(newRecords(before, session('c', 3000, [set(62.5, 6)]))).toEqual([])
    expect(newRecords(before, session('c', 3000, [set(40, 5)]))).toEqual([])
  })

  it('la primera vez que se hace un ejercicio no hay récords', () => {
    expect(newRecords([], session('c', 3000, [set(100, 5)]))).toEqual([])
    expect(newRecords(before, session('c', 3000, [set(100, 5)], { exerciseId: 'squat' }))).toEqual([])
  })

  it('no se compara consigo misma si ya está guardada ni usa calentamientos', () => {
    const saved = session('c', 3000, [set(65, 5)])
    expect(newRecords([...before, saved], saved).length).toBeGreaterThan(0)
    expect(newRecords(before, session('d', 3000, [set(60, 5)], { warmups: [set(200, 5)] }))).toEqual([])
  })

  it('con ejercicio repetido en la misma sesión toma la mejor serie de ambas filas', () => {
    const twice: Session = { ...session('c', 3000, [set(60, 5)]), exercises: [...session('c', 3000, [set(60, 5)]).exercises, ...session('x', 3000, [set(70, 3)]).exercises] }
    expect(newRecords(before, twice).find((f) => f.kind === 'weight')?.value).toBe(70)
  })
})

describe('formato', () => {
  it('muestra cada tipo de marca', () => {
    expect(formatRecord('weight', 65, 65, 5)).toBe('65 kg × 5')
    expect(formatRecord('e1rm', 72.5, 65, 5)).toBe('72.5 kg')
    expect(formatRecord('volume', 600, 50, 12)).toBe('50 kg × 12 = 600 kg')
    expect(formatRecord('reps', 14, 0, 14)).toBe('14 reps')
  })
})
