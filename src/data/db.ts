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
import { installTracking, type Tombstone } from '../sync/track'

export class GymTrackDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>
  foods!: EntityTable<Food, 'id'>
  mealEntries!: EntityTable<MealEntry, 'id'>
  dayOverrides!: EntityTable<DayOverride, 'date'>
  exercises!: EntityTable<Exercise, 'id'>
  templates!: EntityTable<Template, 'id'>
  sessions!: EntityTable<Session, 'id'>
  bodyLogs!: EntityTable<BodyLog, 'id'>
  restTimer!: EntityTable<RestTimerState, 'id'>
  /** Borrados pendientes de enviar al servidor (ver src/sync/track.ts). */
  tombstones!: Dexie.Table<Tombstone, [string, string]>

  /** El nombre interno de la base sigue siendo 'recomp' (antiguo nombre de la app) para no perder los datos ya guardados. */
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
    this.version(2).stores({ tombstones: '[tbl+id]' })
    installTracking(this)
  }
}

export const db = new GymTrackDB()
