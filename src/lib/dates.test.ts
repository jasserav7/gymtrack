import { describe, expect, it } from 'vitest'
import { addDays, parseDateKey } from './dates'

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
