import Dexie, { type EntityTable } from 'dexie'
import type {
  BodyLog,
  DayOverride,
  Exercise,
  Food,
  MealEntry,
  RestTimerState,
  Session,
  Settings,
  Template,
} from './types'

/** Versión del formato de exportación/importación JSON. */
export const SCHEMA_VERSION = 1

export class RecompDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>
  foods!: EntityTable<Food, 'id'>
  mealEntries!: EntityTable<MealEntry, 'id'>
  dayOverrides!: EntityTable<DayOverride, 'date'>
  exercises!: EntityTable<Exercise, 'id'>
  templates!: EntityTable<Template, 'id'>
  sessions!: EntityTable<Session, 'id'>
  bodyLogs!: EntityTable<BodyLog, 'id'>
  restTimer!: EntityTable<RestTimerState, 'id'>

  constructor(name = 'recomp') {
    super(name)
    this.version(1).stores({
      settings: 'id',
      foods: 'id, name, favorite, lastUsedAt',
      mealEntries: 'id, date, category',
      dayOverrides: 'date',
      exercises: 'id, name, muscle, equipment',
      templates: 'id, order',
      sessions: 'id, startedAt, endedAt, templateId',
      bodyLogs: 'id, date, kind',
      restTimer: 'id',
    })
  }
}

export const db = new RecompDB()
