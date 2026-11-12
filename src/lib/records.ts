import type { ID, Session } from '../data/types'
import { doneSets, estimate1RM } from './training'

/**
 * Récords personales por ejercicio. Las series de calentamiento no cuentan (viven en `warmups`, aparte).
 * - weight: más kg levantados en una serie.
 * - e1rm: mejor 1RM estimado (Epley) de una serie.
 * - volume: mayor kg × reps en una sola serie.
 * - reps: más repeticiones en una serie sin peso (peso corporal).
 */
export type RecordKind = 'weight' | 'e1rm' | 'volume' | 'reps'

export interface RecordValue {
  kind: RecordKind
  value: number
  kg: number
  reps: number
  /** Inicio de la sesión en que se logró. */
  startedAt: number
}

export type RecordSet = Partial<Record<RecordKind, RecordValue>>

export const RECORD_LABELS: Record<RecordKind, string> = {
  weight: 'Peso máximo',
  e1rm: '1RM estimado',
  volume: 'Mejor serie (kg × reps)',
  reps: 'Más repeticiones',
}

const ORDER: RecordKind[] = ['weight', 'e1rm', 'volume', 'reps']
const round1 = (n: number) => Math.round(n * 10) / 10

/** Mejores marcas de un ejercicio en las sesiones terminadas dadas (empate: gana la más antigua). */
export function exerciseRecords(sessions: readonly Session[], exerciseId: ID): RecordSet {
  const best: RecordSet = {}
  const offer = (kind: RecordKind, value: number, kg: number, reps: number, startedAt: number) => {
    if (value <= 0) return
    const cur = best[kind]
    if (!cur || value > cur.value) best[kind] = { kind, value, kg, reps, startedAt }
  }
  const ordered = sessions.filter((s) => s.endedAt !== undefined).sort((a, b) => a.startedAt - b.startedAt)
  for (const s of ordered) {
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue
      for (const set of doneSets(e)) {
        const kg = set.kg ?? 0
        const reps = set.reps ?? 0
        if (reps <= 0) continue
        if (kg > 0) {
          offer('weight', kg, kg, reps, s.startedAt)
          offer('e1rm', round1(estimate1RM(kg, reps)), kg, reps, s.startedAt)
          offer('volume', Math.round(kg * reps * 10) / 10, kg, reps, s.startedAt)
        } else {
          offer('reps', reps, 0, reps, s.startedAt)
        }
      }
    }
  }
  return best
}

export const recordList = (records: RecordSet): RecordValue[] => ORDER.flatMap((k) => (records[k] ? [records[k]] : []))

export interface NewRecord {
  exerciseId: ID
  kind: RecordKind
  /** Marca de hoy. */
  value: number
  kg: number
  reps: number
  /** Marca anterior que se superó. */
  before: number
}

/**
 * Récords que `session` (ya terminada o por guardar) le gana a todo el historial anterior.
 * El primer día que se hace un ejercicio no cuenta (no hay nada que superar), ni un tipo de marca sin antecedentes.
 */
export function newRecords(history: readonly Session[], session: Session): NewRecord[] {
  const previous = history.filter((s) => s.id !== session.id && s.endedAt !== undefined)
  const found: NewRecord[] = []
  const ids = [...new Set(session.exercises.map((e) => e.exerciseId))]
  for (const exerciseId of ids) {
    const before = exerciseRecords(previous, exerciseId)
    const today = exerciseRecords([{ ...session, endedAt: session.endedAt ?? session.startedAt }], exerciseId)
    for (const kind of ORDER) {
      const prev = before[kind]
      const now = today[kind]
      if (prev && now && now.value > prev.value) found.push({ exerciseId, kind, value: now.value, kg: now.kg, reps: now.reps, before: prev.value })
    }
  }
  return found
}

/** Solo el número con su unidad («65 kg», «14 reps»), para comparar con la marca anterior. */
export function formatRecordValue(kind: RecordKind, value: number): string {
  const n = value.toLocaleString('es-419', { maximumFractionDigits: 1 })
  return kind === 'reps' ? `${n} reps` : `${n} kg`
}

/** «60 kg × 5», «72.5 kg», «12 reps»… */
export function formatRecord(kind: RecordKind, value: number, kg: number, reps: number): string {
  const n = (x: number) => x.toLocaleString('es-419', { maximumFractionDigits: 1 })
  if (kind === 'weight') return `${n(kg)} kg × ${reps}`
  if (kind === 'volume') return `${n(kg)} kg × ${reps} = ${n(value)} kg`
  if (kind === 'e1rm') return `${n(value)} kg`
  return `${n(value)} reps`
}
