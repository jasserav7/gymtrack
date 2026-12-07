import { describe, expect, it } from 'vitest'
import type { Session } from '../data/types'
import { weekStart, weekSummary } from './week'

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime()

function session(startedAt: number, endedAt: number | undefined, kg: number, reps: number): Session {
  return {
    id: String(startedAt),
    title: 'Upper',
    startedAt,
    endedAt,
    exercises: [{ id: 'e', exerciseId: 'x', note: '', restSec: 90, targets: [], sets: [{ kg, reps, done: true }] }],
  }
}

describe('weekStart', () => {
  it('devuelve el lunes de la semana', () => {
    expect(weekStart('2026-12-07')).toBe('2026-12-07') // lunes
    expect(weekStart('2026-12-09')).toBe('2026-12-07')
    expect(weekStart('2026-12-13')).toBe('2026-12-07') // domingo
    expect(weekStart('2026-12-14')).toBe('2026-12-14')
  })
})

describe('weekSummary', () => {
  it('cuenta solo sesiones terminadas de la semana y suma el volumen', () => {
    const sessions = [
      session(at(2026, 12, 7), at(2026, 12, 7, 11), 80, 8), // lunes
      session(at(2026, 12, 9), at(2026, 12, 9, 11), 100, 5), // miércoles
      session(at(2026, 12, 6), at(2026, 12, 6, 11), 60, 10), // domingo anterior: fuera
      session(at(2026, 12, 10), undefined, 50, 10), // en curso: no cuenta
    ]
    const w = weekSummary(sessions, '2026-12-10')
    expect(w.sessions).toBe(2)
    expect(w.volumeKg).toBe(80 * 8 + 100 * 5)
    expect(w.days.map((d) => d.label).join('')).toBe('LMXJVSD')
    expect(w.days.map((d) => d.trained)).toEqual([true, false, true, false, false, false, false])
    expect(w.days.find((d) => d.isToday)?.key).toBe('2026-12-10')
  })

  it('sin sesiones: todo en cero', () => {
    const w = weekSummary([], '2026-12-12')
    expect(w.sessions).toBe(0)
    expect(w.volumeKg).toBe(0)
    expect(w.days.every((d) => !d.trained)).toBe(true)
  })
})
