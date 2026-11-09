// Formato de copia de seguridad (JSON) y su validación. Sin dependencias de Dexie ni del DOM.

import type {
  BodyLog,
  DayOverride,
  Exercise,
  Food,
  MealEntry,
  Session,
  Settings,
  Template,
} from './types'

export const BACKUP_FORMAT = 'gymtrack-backup'
/** Nombre que tenía el formato antes de llamarse GymTrack; se sigue aceptando al importar. */
const LEGACY_FORMAT = 'recomp-backup'
/** Versión del formato. Súbela (y añade una migración en `parseBackup`) si cambia el modelo de datos. */
export const SCHEMA_VERSION = 1

export interface BackupData {
  settings: Settings[]
  foods: Food[]
  mealEntries: MealEntry[]
  dayOverrides: DayOverride[]
  exercises: Exercise[]
  templates: Template[]
  sessions: Session[]
  bodyLogs: BodyLog[]
}

export interface Backup {
  format: typeof BACKUP_FORMAT
  schemaVersion: number
  exportedAt: string
  data: BackupData
}

export type BackupResult = { ok: true; backup: Backup } | { ok: false; error: string }

export const TABLE_LABELS: Record<keyof BackupData, string> = {
  settings: 'Ajustes',
  foods: 'Alimentos guardados',
  mealEntries: 'Comidas registradas',
  dayOverrides: 'Cambios de tipo de día',
  exercises: 'Ejercicios',
  templates: 'Rutinas',
  sessions: 'Sesiones de entrenamiento',
  bodyLogs: 'Mediciones de peso y cintura',
}

const TABLES = Object.keys(TABLE_LABELS) as Array<keyof BackupData>

type Row = Record<string, unknown>
const isObj = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string' && v !== ''
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** Validadores mínimos por tabla: comprueban lo que la app necesita para no romperse al leer. */
const VALIDATORS: Record<keyof BackupData, (r: Row) => boolean> = {
  settings: (r) =>
    r.id === 'main' &&
    isNum(r.weightKg) &&
    isNum(r.heightCm) &&
    isNum(r.age) &&
    isNum(r.proteinPerKg) &&
    isNum(r.fatPerKg) &&
    isNum(r.deficit) &&
    isObj(r.factors) &&
    Array.isArray(r.weekMap) &&
    r.weekMap.length === 7,
  foods: (r) => isStr(r.id) && isStr(r.name) && isNum(r.kcal) && isNum(r.baseAmount),
  mealEntries: (r) => isStr(r.id) && isDate(r.date) && isStr(r.category) && isStr(r.name) && isNum(r.kcal),
  dayOverrides: (r) => isDate(r.date) && isStr(r.dayType),
  exercises: (r) => isStr(r.id) && isStr(r.name) && isStr(r.muscle) && isStr(r.equipment),
  templates: (r) => isStr(r.id) && isStr(r.title) && Array.isArray(r.exercises),
  sessions: (r) => isStr(r.id) && isNum(r.startedAt) && Array.isArray(r.exercises),
  bodyLogs: (r) => isStr(r.id) && isDate(r.date) && (r.kind === 'weight' || r.kind === 'waist') && isNum(r.value),
}

export function parseBackup(text: string): BackupResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'El archivo no es un JSON válido.' }
  }
  if (!isObj(raw) || (raw.format !== BACKUP_FORMAT && raw.format !== LEGACY_FORMAT)) {
    return { ok: false, error: 'Este archivo no es una copia de seguridad de GymTrack.' }
  }
  const version = raw.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'La copia no indica una versión válida.' }
  }
  if (version > SCHEMA_VERSION) {
    return { ok: false, error: 'La copia fue creada con una versión más nueva de GymTrack. Actualiza la app e inténtalo de nuevo.' }
  }
  // Aquí irían las migraciones de versiones antiguas (version < SCHEMA_VERSION).

  if (!isObj(raw.data)) return { ok: false, error: 'La copia no tiene datos.' }
  const data: Partial<Record<keyof BackupData, unknown[]>> = {}
  for (const table of TABLES) {
    const rows = raw.data[table]
    if (!Array.isArray(rows)) return { ok: false, error: `Falta la sección "${TABLE_LABELS[table]}".` }
    const bad = rows.findIndex((r) => !isObj(r) || !VALIDATORS[table](r))
    if (bad !== -1) {
      return { ok: false, error: `Datos dañados en "${TABLE_LABELS[table]}" (registro ${bad + 1}).` }
    }
    data[table] = rows
  }
  if ((data.settings?.length ?? 0) > 1) return { ok: false, error: 'La copia tiene más de un registro de ajustes.' }

  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
      data: data as unknown as BackupData,
    },
  }
}

export function summarizeBackup(b: Backup): Array<{ label: string; count: number }> {
  return TABLES.map((t) => ({ label: TABLE_LABELS[t], count: b.data[t].length })).filter((x) => x.count > 0)
}

export function backupFilename(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `gymtrack-backup-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.json`
}
