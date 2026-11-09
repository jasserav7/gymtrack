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

const p2 = (n: number) => String(n).padStart(2, '0')

/** ms → valor para <input type="datetime-local"> en hora local: "2026-11-09T10:55". */
export function toDatetimeLocal(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`
}

/** Valor de <input type="datetime-local"> → ms (hora local); NaN si está vacío o es inválido. */
export function fromDatetimeLocal(value: string): number {
  return new Date(value).getTime()
}
