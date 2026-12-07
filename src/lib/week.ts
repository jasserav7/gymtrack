import type { Session } from '../data/types'
import { addDays, parseDateKey } from './dates'
import { localDateKey } from './nutrition'
import { sessionVolume } from './training'

export interface WeekDay {
  key: string
  /** Inicial del día (L M X J V S D). */
  label: string
  trained: boolean
  isToday: boolean
}

export interface WeekSummary {
  days: WeekDay[]
  /** Entrenamientos terminados esta semana. */
  sessions: number
  /** Volumen total (kg × reps de las series hechas). */
  volumeKg: number
}

const LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const

/** Lunes de la semana (clave local «AAAA-MM-DD») que contiene el día dado. */
export function weekStart(key: string): string {
  const dow = (parseDateKey(key).getDay() + 6) % 7 // lunes = 0
  return addDays(key, -dow)
}

/** Resumen de la semana (lunes a domingo) del día `today`: días entrenados, nº de sesiones y volumen. */
export function weekSummary(sessions: readonly Session[], today: string): WeekSummary {
  const start = weekStart(today)
  const end = addDays(start, 6)
  const trained = new Set<string>()
  let count = 0
  let volumeKg = 0
  for (const s of sessions) {
    if (s.endedAt === undefined) continue // la sesión en curso aún no cuenta
    const key = localDateKey(new Date(s.startedAt))
    if (key < start || key > end) continue // las claves AAAA-MM-DD se ordenan como texto
    trained.add(key)
    count++
    volumeKg += sessionVolume(s)
  }
  const days = LABELS.map((label, i) => {
    const key = addDays(start, i)
    return { key, label, trained: trained.has(key), isToday: key === today }
  })
  return { days, sessions: count, volumeKg }
}
