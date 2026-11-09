import { BACKUP_FORMAT, SCHEMA_VERSION, type Backup } from '../backup'
import { db as defaultDb, type GymTrackDB } from '../db'
import { DEFAULT_FACTORS } from '../../lib/nutrition'
import { withoutTracking } from '../../sync/track'
import type { Repositories } from './index'

/** Implementación local-first con IndexedDB (Dexie). */
export function createDexieRepositories(db: GymTrackDB): Repositories {
  return {
    settings: {
      get: async () => {
        const s = await db.settings.get('main')
        // Ajustes guardados antes de existir «Entreno + cardio»: se completan los factores que falten.
        return s ? { ...s, factors: { ...DEFAULT_FACTORS, ...s.factors } } : s
      },
      save: async (s) => {
        await db.settings.put(s)
      },
    },
    foods: {
      list: () => db.foods.toArray(),
      get: (id) => db.foods.get(id),
      save: async (f) => {
        await db.foods.put(f)
      },
      remove: (id) => db.foods.delete(id),
    },
    meals: {
      listByDate: (date) => db.mealEntries.where('date').equals(date).sortBy('createdAt'),
      save: async (e) => {
        await db.mealEntries.put(e)
      },
      remove: (id) => db.mealEntries.delete(id),
    },
    dayOverrides: {
      get: (date) => db.dayOverrides.get(date),
      set: async (o) => {
        await db.dayOverrides.put(o)
      },
      clear: (date) => db.dayOverrides.delete(date),
    },
    exercises: {
      list: () => db.exercises.toArray(),
      get: (id) => db.exercises.get(id),
      save: async (e) => {
        await db.exercises.put(e)
      },
      saveMany: async (list) => {
        await db.exercises.bulkPut(list)
      },
      removeOrArchive: async (id) => {
        const sessions = await db.sessions.toArray()
        const used = sessions.some((s) => s.exercises.some((e) => e.exerciseId === id))
        if (used) {
          await db.exercises.update(id, { archived: true })
          return 'archived'
        }
        await db.exercises.delete(id)
        return 'removed'
      },
    },
    templates: {
      list: () => db.templates.orderBy('order').toArray(),
      get: (id) => db.templates.get(id),
      save: async (t) => {
        await db.templates.put(t)
      },
      remove: (id) => db.templates.delete(id),
    },
    sessions: {
      list: async () => (await db.sessions.orderBy('startedAt').toArray()).reverse(),
      get: (id) => db.sessions.get(id),
      getActive: async () => (await db.sessions.toArray()).find((s) => s.endedAt === undefined),
      listByExercise: async (exerciseId) => {
        const all = await db.sessions.orderBy('startedAt').reverse().toArray()
        return all.filter(
          (s) => s.endedAt !== undefined && s.exercises.some((e) => e.exerciseId === exerciseId),
        )
      },
      save: async (s) => {
        await db.sessions.put(s)
      },
      remove: (id) => db.sessions.delete(id),
    },
    bodyLogs: {
      list: async (kind) => {
        const rows = kind
          ? await db.bodyLogs.where('kind').equals(kind).toArray()
          : await db.bodyLogs.toArray()
        return rows.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
      },
      save: async (l) => {
        await db.bodyLogs.put(l)
      },
      remove: (id) => db.bodyLogs.delete(id),
    },
    restTimer: {
      get: () => db.restTimer.get('rest'),
      set: async (s) => {
        await db.restTimer.put(s)
      },
      clear: () => db.restTimer.delete('rest'),
    },
    data: {
      exportAll: async (): Promise<Backup> => ({
        format: BACKUP_FORMAT,
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        data: {
          settings: await db.settings.toArray(),
          foods: await db.foods.toArray(),
          mealEntries: await db.mealEntries.toArray(),
          dayOverrides: await db.dayOverrides.toArray(),
          exercises: await db.exercises.toArray(),
          templates: await db.templates.toArray(),
          sessions: await db.sessions.toArray(),
          bodyLogs: await db.bodyLogs.toArray(),
        },
      }),
      // Borrar todo el dispositivo (p. ej. al cambiar de cuenta) no debe enviarse al servidor como borrados.
      clearAll: async () => {
        const tables = [db.settings, db.foods, db.mealEntries, db.dayOverrides, db.exercises, db.templates, db.sessions, db.bodyLogs, db.restTimer, db.tombstones]
        await withoutTracking(db, tables, async () => {
          await Promise.all(tables.map((t) => t.clear()))
        })
      },
      importAll: async (backup) => {
        const { data } = backup
        await db.transaction(
          'rw',
          [db.settings, db.foods, db.mealEntries, db.dayOverrides, db.exercises, db.templates, db.sessions, db.bodyLogs, db.restTimer],
          async () => {
            await Promise.all([
              db.settings.clear(),
              db.foods.clear(),
              db.mealEntries.clear(),
              db.dayOverrides.clear(),
              db.exercises.clear(),
              db.templates.clear(),
              db.sessions.clear(),
              db.bodyLogs.clear(),
              db.restTimer.clear(),
            ])
            await db.settings.bulkPut(data.settings)
            await db.foods.bulkPut(data.foods)
            await db.mealEntries.bulkPut(data.mealEntries)
            await db.dayOverrides.bulkPut(data.dayOverrides)
            await db.exercises.bulkPut(data.exercises)
            await db.templates.bulkPut(data.templates)
            await db.sessions.bulkPut(data.sessions)
            await db.bodyLogs.bulkPut(data.bodyLogs)
          },
        )
      },
    },
  }
}

let instance: Repositories | undefined

export function getRepositories(): Repositories {
  instance ??= createDexieRepositories(defaultDb)
  return instance
}
