import { localDateKey } from './nutrition'

/** "YYYY-MM-DD" → Date a medianoche local. */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

export function addDays(key: string, days: number): string {
  const d = parseDateKey(key)
  d.setDate(d.getDate() + days)
  return localDateKey(d)
}

export function todayKey(): string {
  return localDateKey(new Date())
}

export function formatDateLong(key: string): string {
  const s = new Intl.DateTimeFormat('es-419', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(parseDateKey(key))
  return s.charAt(0).toUpperCase() + s.slice(1)
}
