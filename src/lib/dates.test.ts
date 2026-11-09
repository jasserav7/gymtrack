import { describe, expect, it } from 'vitest'
import { addDays, fromDatetimeLocal, parseDateKey, toDatetimeLocal } from './dates'

describe('dates', () => {
  it('parseDateKey crea la fecha local', () => {
    const d = parseDateKey('2026-11-09')
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 10, 9])
  })

  it('addDays cruza mes y año', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
})

describe('datetime-local', () => {
  it('ida y vuelta en hora local', () => {
    const ms = new Date(2026, 10, 9, 10, 55).getTime()
    expect(toDatetimeLocal(ms)).toBe('2026-11-09T10:55')
    expect(fromDatetimeLocal('2026-11-09T10:55')).toBe(ms)
  })

  it('valor vacío da NaN', () => {
    expect(Number.isNaN(fromDatetimeLocal(''))).toBe(true)
  })
})
