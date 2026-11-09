import { db as defaultDb, type RecompDB } from '../db'
import type { Repositories } from './index'

/** Implementación local-first con IndexedDB (Dexie). */
export function createDexieRepositories(db: RecompDB): Repositories {
  return {
    settings: {
      get: () => db.settings.get('main'),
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
  }
}

let instance: Repositories | undefined

export function getRepositories(): Repositories {
  instance ??= createDexieRepositories(defaultDb)
  return instance
}
