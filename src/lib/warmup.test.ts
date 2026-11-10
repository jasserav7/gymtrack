import { describe, expect, it } from 'vitest'
import { emptySession } from './training'
import { clearWarmups, finalizeSession, sessionDoneCount, sessionVolume, setWarmups, updateWarmupSet, warmupRestSec, workingKg } from './training'
import { DEFAULT_WARMUP, roundToPlate, sanitizeWarmup, warmupPlan, warmupSteps } from './warmup'
import type { Session } from '../data/types'

describe('calentamiento: cálculo de series', () => {
  it('los pasos por defecto son 60 % × 6 y 80 % × 2', () => {
    expect(warmupSteps({})).toEqual(DEFAULT_WARMUP)
    expect(warmupSteps({ warmup: [] })).toEqual([])
  })

  it('calcula y redondea a discos de 2.5 kg', () => {
    // 60 kg: 60 % = 36 → 35; 80 % = 48 → 47.5
    expect(warmupPlan(60, DEFAULT_WARMUP)).toEqual([
      { kg: 35, reps: 6, pct: 60 },
      { kg: 47.5, reps: 2, pct: 80 },
    ])
    expect(roundToPlate(36)).toBe(35)
    expect(roundToPlate(48)).toBe(47.5)
  })

  it('ordena de menor a mayor porcentaje', () => {
    const plan = warmupPlan(100, [{ pct: 80, reps: 2 }, { pct: 50, reps: 8 }])
    expect(plan.map((p) => p.kg)).toEqual([50, 80])
  })

  it('sin peso de trabajo no hay calentamiento', () => {
    expect(warmupPlan(null, DEFAULT_WARMUP)).toEqual([])
    expect(warmupPlan(0, DEFAULT_WARMUP)).toEqual([])
  })

  it('omite pasos que no quedan por debajo del peso de trabajo o repiten el peso', () => {
    // 5 kg: 60 % = 3 → 2.5; 80 % = 4 → 5 (= peso de trabajo, se omite)
    expect(warmupPlan(5, DEFAULT_WARMUP)).toEqual([{ kg: 2.5, reps: 6, pct: 60 }])
    // 2.5 kg: ambos redondean a 2.5 (= trabajo)
    expect(warmupPlan(2.5, DEFAULT_WARMUP)).toEqual([])
    // 10 kg: 60 % = 6 → 5; 80 % = 8 → 7.5
    expect(warmupPlan(10, DEFAULT_WARMUP).map((p) => p.kg)).toEqual([5, 7.5])
    // dos pasos que dan el mismo peso se quedan en uno
    expect(warmupPlan(10, [{ pct: 50, reps: 5 }, { pct: 55, reps: 5 }]).map((p) => p.kg)).toEqual([5])
  })

  it('acota porcentajes, repeticiones y número de pasos', () => {
    const out = sanitizeWarmup([
      { pct: 5, reps: 0 },
      { pct: 120, reps: 99 },
      { pct: 60.4, reps: 5.6 },
      { pct: 70, reps: 5 },
      { pct: 80, reps: 5 },
    ])
    expect(out).toHaveLength(4)
    expect(out[0]).toEqual({ pct: 10, reps: 1 })
    expect(out[1]).toEqual({ pct: 95, reps: 30 })
    expect(out[2]).toEqual({ pct: 60, reps: 6 })
  })
})

function session(kg: number | null): Session {
  return {
    ...emptySession('s1', 1000),
    exercises: [
      {
        id: 'e1',
        exerciseId: 'bench',
        note: '',
        restSec: 120,
        targets: [],
        sets: [
          { kg, reps: 8, done: true, completedAt: 1 },
          { kg, reps: 8, done: true, completedAt: 2 },
        ],
      },
    ],
  }
}

describe('calentamiento en la sesión', () => {
  it('toma el peso de la primera serie con peso y crea las series sin marcar', () => {
    expect(workingKg(session(60).exercises[0]!)).toBe(60)
    const s = setWarmups(session(60), 0, DEFAULT_WARMUP)
    expect(s.exercises[0]!.warmups).toEqual([
      { kg: 35, reps: 6, pct: 60, done: false },
      { kg: 47.5, reps: 2, pct: 80, done: false },
    ])
  })

  it('sin peso de trabajo no crea nada', () => {
    expect(setWarmups(session(null), 0, DEFAULT_WARMUP).exercises[0]!.warmups).toBeUndefined()
  })

  it('recalcular reemplaza y quitar borra', () => {
    const once = setWarmups(session(60), 0, DEFAULT_WARMUP)
    const again = setWarmups({ ...once, exercises: [{ ...once.exercises[0]!, sets: once.exercises[0]!.sets.map((x) => ({ ...x, kg: 100 })) }] }, 0, DEFAULT_WARMUP)
    expect(again.exercises[0]!.warmups!.map((w) => w.kg)).toEqual([60, 80])
    expect(clearWarmups(again, 0).exercises[0]!.warmups).toBeUndefined()
  })

  it('no cuenta en volumen ni en series hechas', () => {
    const base = session(60)
    const withW = updateWarmupSet(setWarmups(base, 0, DEFAULT_WARMUP), 0, 0, { done: true })
    expect(sessionVolume(withW)).toBe(sessionVolume(base))
    expect(sessionDoneCount(withW)).toBe(sessionDoneCount(base))
  })

  it('al terminar solo se guardan los calentamientos hechos', () => {
    const marked = updateWarmupSet(setWarmups(session(60), 0, DEFAULT_WARMUP), 0, 1, { done: true })
    const saved = finalizeSession(marked, { title: 'x', notes: '', now: 5000 })
    expect(saved.exercises[0]!.warmups).toEqual([{ kg: 47.5, reps: 2, pct: 80, done: true }])
    const none = finalizeSession(setWarmups(session(60), 0, DEFAULT_WARMUP), { title: 'x', notes: '', now: 5000 })
    expect(none.exercises[0]!.warmups).toBeUndefined()
  })

  it('el descanso tras calentar es breve y respeta el del ejercicio', () => {
    expect(warmupRestSec(180)).toBe(60)
    expect(warmupRestSec(45)).toBe(45)
    expect(warmupRestSec(0)).toBe(0)
  })
})
