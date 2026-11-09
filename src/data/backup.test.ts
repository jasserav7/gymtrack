import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { backupFilename, parseBackup, summarizeBackup, SCHEMA_VERSION } from './backup'
import { GymTrackDB } from './db'
import { DEFAULT_SETTINGS } from './defaults'
import { EXERCISE_CATALOG } from './exerciseCatalog'
import { createDexieRepositories } from './repositories/dexie'
import { seedTemplates } from './seed'
import type { Repositories } from './repositories'

let n = 0
const fresh = () => createDexieRepositories(new GymTrackDB(`backup-test-${n++}`))

/** Llena una base con al menos un registro en cada tabla. */
async function populate(r: Repositories) {
  await r.settings.save({ ...DEFAULT_SETTINGS, onboarded: true, weightKg: 61.3, deficit: 250, seedVersion: 1, lastAdjustmentDate: '2026-11-09' })
  await r.foods.save({ id: 'f1', name: 'Arroz', unit: 'g', baseAmount: 100, kcal: 130, protein: 2.7, carbs: 28, fat: 0.3, favorite: true, lastUsedAt: 5, createdAt: 1 })
  await r.meals.save({ id: 'm1', date: '2026-11-09', category: 'almuerzo', foodId: 'f1', name: 'Arroz', amount: 200, unit: 'g', kcal: 260, protein: 5.4, carbs: 56, fat: 0.6, createdAt: 2 })
  await r.dayOverrides.set({ date: '2026-11-09', dayType: 'descanso' })
  await r.exercises.saveMany(EXERCISE_CATALOG.slice(0, 5).map((e) => ({ ...e })))
  await r.exercises.save({ id: 'custom-1', name: 'Mi ejercicio', muscle: 'Pecho', equipment: 'Cable', isCustom: true, archived: false })
  for (const t of seedTemplates(10)) await r.templates.save(t)
  await r.sessions.save({
    id: 's1',
    templateId: 'tpl-upper',
    title: 'Upper',
    startedAt: 100,
    endedAt: 200,
    exercises: [{ id: 'row', exerciseId: 'custom-1', note: 'nota', restSec: 90, targets: [{ repsMin: 4, repsMax: 5, targetKg: 60 }], sets: [{ kg: 60, reps: 5, rir: 2, done: true, completedAt: 150 }] }],
  })
  await r.bodyLogs.save({ id: 'b1', date: '2026-11-09', kind: 'weight', value: 70, createdAt: 3 })
  await r.bodyLogs.save({ id: 'b2', date: '2026-11-09', kind: 'waist', value: 72.5, createdAt: 4 })
}

describe('exportar e importar JSON', () => {
  it('reproduce el estado completo en otra base (ida y vuelta)', async () => {
    const a = fresh()
    await populate(a)
    const exported = await a.data.exportAll()
    const text = JSON.stringify(exported)

    const parsed = parseBackup(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    // La base destino ya tiene datos distintos: deben desaparecer.
    const b = fresh()
    await b.foods.save({ id: 'viejo', name: 'Viejo', unit: 'g', baseAmount: 1, kcal: 1, protein: 0, carbs: 0, fat: 0, favorite: false, createdAt: 0 })
    await b.restTimer.set({ id: 'rest', endAt: 1, durationSec: 1 })
    await b.data.importAll(parsed.backup)

    const again = await b.data.exportAll()
    // Al restaurar, cada registro se marca como modificado «ahora» (para que prevalezca al sincronizar): se compara sin esa marca.
    const withoutStamp = (d: unknown) => JSON.parse(JSON.stringify(d, (k, v: unknown) => (k === 'updatedAt' ? undefined : v)))
    expect(withoutStamp(again.data)).toEqual(withoutStamp(exported.data))
    expect(await b.foods.get('viejo')).toBeUndefined()
    expect(await b.restTimer.get()).toBeUndefined()
    expect((await b.settings.get())?.weightKg).toBe(61.3)
    expect((await b.sessions.get('s1'))?.exercises[0]?.sets[0]?.rir).toBe(2)
  })

  it('el resumen cuenta registros por tabla', async () => {
    const a = fresh()
    await populate(a)
    const summary = summarizeBackup(await a.data.exportAll())
    expect(summary.find((s) => s.label === 'Rutinas')?.count).toBe(2)
    expect(summary.find((s) => s.label === 'Mediciones de peso y cintura')?.count).toBe(2)
  })

  it('el nombre del archivo lleva la fecha local', () => {
    expect(backupFilename(new Date(2026, 0, 5))).toBe('gymtrack-backup-2026-01-05.json')
  })
})

describe('parseBackup rechaza archivos inválidos', () => {
  const valid = async () => JSON.parse(JSON.stringify(await (async () => { const a = fresh(); await populate(a); return a.data.exportAll() })()))

  it('JSON roto o de otra app', () => {
    expect(parseBackup('{no es json')).toMatchObject({ ok: false })
    expect(parseBackup('{"hola": 1}')).toMatchObject({ ok: false })
    expect(parseBackup('[]')).toMatchObject({ ok: false })
  })

  it('acepta el formato antiguo "recomp-backup"', async () => {
    const b = await valid()
    b.format = 'recomp-backup'
    expect(parseBackup(JSON.stringify(b)).ok).toBe(true)
  })

  it('versión más nueva', async () => {
    const b = await valid()
    b.schemaVersion = SCHEMA_VERSION + 1
    const r = parseBackup(JSON.stringify(b))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/más nueva/)
  })

  it('tabla ausente o registro dañado indican dónde', async () => {
    const b = await valid()
    delete b.data.templates
    const missing = parseBackup(JSON.stringify(b))
    expect(missing.ok === false && missing.error).toMatch(/Rutinas/)

    const c = await valid()
    c.data.bodyLogs[1].value = 'mucho'
    const bad = parseBackup(JSON.stringify(c))
    expect(bad.ok === false && bad.error).toMatch(/Mediciones.*registro 2/)
  })

  it('un archivo inválido no toca los datos existentes', async () => {
    const a = fresh()
    await populate(a)
    const before = (await a.data.exportAll()).data
    expect(parseBackup('{"format":"gymtrack-backup","schemaVersion":1,"data":{}}').ok).toBe(false)
    expect((await a.data.exportAll()).data).toEqual(before)
  })
})
