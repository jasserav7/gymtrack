import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { GymTrackDB } from '../db'
import { DEFAULT_SETTINGS } from '../defaults'
import type { Exercise, Session } from '../types'
import { createDexieRepositories } from './dexie'

let repos: ReturnType<typeof createDexieRepositories>
let n = 0

beforeEach(() => {
  repos = createDexieRepositories(new GymTrackDB(`test-${n++}`))
})

describe('repositorios Dexie', () => {
  it('guarda y recupera los ajustes (persisten tras releer)', async () => {
    expect(await repos.settings.get()).toBeUndefined()
    await repos.settings.save({ ...DEFAULT_SETTINGS, weightKg: 61 })
    expect((await repos.settings.get())?.weightKg).toBe(61)
  })

  it('lista comidas por día en orden de creación y permite borrar', async () => {
    const mk = (id: string, date: string, createdAt: number) => ({
      id,
      date,
      category: 'almuerzo' as const,
      name: id,
      amount: 100,
      unit: 'g' as const,
      kcal: 100,
      protein: 10,
      carbs: 10,
      fat: 1,
      createdAt,
    })
    await repos.meals.save(mk('b', '2026-11-09', 2))
    await repos.meals.save(mk('a', '2026-11-09', 1))
    await repos.meals.save(mk('c', '2026-11-10', 3))
    expect((await repos.meals.listByDate('2026-11-09')).map((m) => m.id)).toEqual(['a', 'b'])
    await repos.meals.remove('a')
    expect(await repos.meals.listByDate('2026-11-09')).toHaveLength(1)
  })

  it('override de día puntual: set y clear', async () => {
    await repos.dayOverrides.set({ date: '2026-11-09', dayType: 'descanso' })
    expect((await repos.dayOverrides.get('2026-11-09'))?.dayType).toBe('descanso')
    await repos.dayOverrides.clear('2026-11-09')
    expect(await repos.dayOverrides.get('2026-11-09')).toBeUndefined()
  })

  it('un ejercicio sin historial se borra y uno con historial se archiva', async () => {
    const ex = (id: string): Exercise => ({
      id,
      name: id,
      muscle: 'Pecho',
      equipment: 'Barra',
      isCustom: true,
      archived: false,
    })
    await repos.exercises.saveMany([ex('free'), ex('used')])
    const session: Session = {
      id: 's1',
      title: 'Upper',
      startedAt: 1,
      endedAt: 2,
      exercises: [{ id: 'r1', exerciseId: 'used', note: '', restSec: 90, targets: [], sets: [] }],
    }
    await repos.sessions.save(session)

    expect(await repos.exercises.removeOrArchive('free')).toBe('removed')
    expect(await repos.exercises.get('free')).toBeUndefined()
    expect(await repos.exercises.removeOrArchive('used')).toBe('archived')
    expect((await repos.exercises.get('used'))?.archived).toBe(true)
    expect((await repos.sessions.listByExercise('used')).map((s) => s.id)).toEqual(['s1'])
  })

  it('getActive devuelve la sesión sin terminar', async () => {
    await repos.sessions.save({ id: 'old', title: 'x', startedAt: 1, endedAt: 2, exercises: [] })
    await repos.sessions.save({ id: 'open', title: 'y', startedAt: 3, exercises: [] })
    expect((await repos.sessions.getActive())?.id).toBe('open')
  })

  it('el temporizador persiste endAt', async () => {
    await repos.restTimer.set({ id: 'rest', endAt: 12345, durationSec: 90 })
    expect((await repos.restTimer.get())?.endAt).toBe(12345)
    await repos.restTimer.clear()
    expect(await repos.restTimer.get()).toBeUndefined()
  })
})
