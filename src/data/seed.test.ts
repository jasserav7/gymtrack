import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { GymTrackDB } from './db'
import { DEFAULT_SETTINGS } from './defaults'
import { EXERCISE_CATALOG } from './exerciseCatalog'
import { createDexieRepositories } from './repositories/dexie'
import { ensureSeed, seedTemplates, SEED_VERSION } from './seed'
import { templateStats } from '../lib/training'

describe('catálogo', () => {
  it('tiene al menos 100 ejercicios con ids únicos', () => {
    expect(EXERCISE_CATALOG.length).toBeGreaterThanOrEqual(100)
    expect(new Set(EXERCISE_CATALOG.map((e) => e.id)).size).toBe(EXERCISE_CATALOG.length)
  })
})

describe('seed de rutinas', () => {
  const [upper, lower] = seedTemplates(0)

  it('Upper: 9 ejercicios, 15 series; Lower: 6 ejercicios, 10 series', () => {
    expect(templateStats(upper!)).toEqual({ exercises: 9, sets: 15 })
    expect(templateStats(lower!)).toEqual({ exercises: 6, sets: 10 })
  })

  it('todos los ejercicios de las rutinas existen en el catálogo', () => {
    const ids = new Set(EXERCISE_CATALOG.map((e) => e.id))
    for (const t of [upper!, lower!]) for (const e of t.exercises) expect(ids.has(e.exerciseId)).toBe(true)
  })

  it('descansos y rangos del brief', () => {
    const bench = upper!.exercises[1]!
    expect(bench.restSec).toBe(180)
    expect(bench.sets).toEqual([
      { repsMin: 4, repsMax: 5 },
      { repsMin: 4, repsMax: 5 },
    ])
    expect(lower!.exercises[2]!.sets[0]).toEqual({ repsMin: 6, repsMax: 7 })
  })
})

describe('ensureSeed', () => {
  it('carga la biblioteca una sola vez y respeta lo que el usuario borró', async () => {
    const repos = createDexieRepositories(new GymTrackDB('seed-test'))
    // Sin ajustes aún: no hace nada.
    await ensureSeed(repos)
    expect(await repos.exercises.list()).toHaveLength(0)

    await repos.settings.save({ ...DEFAULT_SETTINGS, onboarded: true })
    await ensureSeed(repos)
    await ensureSeed(repos)
    expect((await repos.exercises.list()).length).toBe(EXERCISE_CATALOG.length)
    expect((await repos.settings.get())?.seedVersion).toBe(SEED_VERSION)

    // El usuario borra un ejercicio: no reaparece.
    await repos.exercises.removeOrArchive(EXERCISE_CATALOG[0]!.id)
    await ensureSeed(repos)
    expect((await repos.exercises.list()).length).toBe(EXERCISE_CATALOG.length - 1)
  })
})

describe('usuarios nuevos', () => {
  it('reciben la biblioteca de ejercicios pero ninguna rutina', async () => {
    const repos = createDexieRepositories(new GymTrackDB('seed-test-nuevo'))
    await repos.settings.save({ ...DEFAULT_SETTINGS, onboarded: true })
    await ensureSeed(repos)
    await ensureSeed(repos)
    expect(await repos.templates.list()).toHaveLength(0)
    expect((await repos.exercises.list()).length).toBe(EXERCISE_CATALOG.length)
  })
})
