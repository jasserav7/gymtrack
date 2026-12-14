import 'fake-indexeddb/auto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleRegister } from './authHandlers.ts'
import { setDb, type Db } from './db.ts'
import { migrate } from './migrations.ts'
import { SESSION_COOKIE } from './sessions.ts'
import { handleSync } from './syncHandler.ts'
import { GymTrackDB } from '../src/data/db'
import { DEFAULT_SETTINGS } from '../src/data/defaults'
import { createDexieRepositories } from '../src/data/repositories/dexie'
import type { Food, Session } from '../src/data/types'
import { runSync, type SyncStorage, type Transport } from '../src/sync/engine'
import { withoutTracking } from '../src/sync/track'

const pg = new PGlite()
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never }
const ORIGIN = 'https://gymtrack.test'

let cookie = ''
let userId = 'user-a'
let n = 0
let sentBatches: number[] = []

/** Transporte de prueba: llama al manejador real del servidor (con Postgres en memoria). */
const transportFor = (sessionCookie: () => string): Transport => async (request) => {
  sentBatches.push(request.changes.length)
  const res = await handleSync(
    new Request(`${ORIGIN}/api/sync`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: sessionCookie() },
      body: JSON.stringify(request),
    }),
  )
  if (!res.ok) throw new Error(`sync ${res.status}`)
  return res.json()
}

function memoryStorage(): SyncStorage {
  const m = new Map<string, string>()
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) }
}

/** Un «dispositivo»: su propia base local y su propio almacenamiento de estado. */
function device() {
  const local = new GymTrackDB(`sync-test-${n++}`)
  const repos = createDexieRepositories(local)
  const storage = memoryStorage()
  const transport = transportFor(() => cookie)
  return { local, repos, storage, sync: () => runSync(local, transport, userId, storage) }
}

const food = (id: string, name: string): Food => ({ id, name, unit: 'g', baseAmount: 100, kcal: 100, protein: 1, carbs: 1, fat: 1, favorite: false, createdAt: 1 })
const session = (id: string, endedAt?: number): Session => ({ id, title: id, startedAt: 1000, endedAt, exercises: [] }) as Session

beforeAll(async () => {
  setDb(db)
  await migrate(db)
})
afterAll(() => setDb(undefined))
beforeEach(async () => {
  await pg.query('DELETE FROM users')
  const res = await handleRegister(
    new Request(`${ORIGIN}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': `9.9.9.${n}` },
      body: JSON.stringify({ email: `u${n}@correo.com`, password: 'clave-larga-segura-1' }),
    }),
  )
  cookie = (res.headers.getSetCookie().find((c) => c.startsWith(SESSION_COOKIE)) ?? '').split(';')[0]!
  // La cuenta ya abrió el enlace del correo: la sincronización exige el correo verificado.
  await pg.query('UPDATE users SET email_verified_at = now()')
  userId = ((await res.json()) as { user: { id: string } }).user.id
  sentBatches = []
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_700_000_000_000)
})
afterEach(() => vi.useRealTimers())

const tick = (ms = 10_000) => vi.setSystemTime(Date.now() + ms)

describe('seguimiento de cambios', () => {
  it('cada escritura recibe updatedAt (crear y modificar)', async () => {
    const { repos } = device()
    await repos.foods.save(food('f1', 'Arroz'))
    expect((await repos.foods.get('f1'))?.updatedAt).toBe(Date.now())
    tick()
    await repos.foods.save({ ...food('f1', 'Arroz integral') })
    expect((await repos.foods.get('f1'))?.updatedAt).toBe(Date.now())
  })

  it('borrar deja una lápida; recrear el registro la invalida al sincronizar', async () => {
    const a = device()
    await a.repos.foods.save(food('f1', 'Arroz'))
    await a.repos.foods.remove('f1')
    await vi.waitFor(async () => expect(await a.local.tombstones.count()).toBe(1))
    await a.repos.foods.save(food('f1', 'Otra vez'))
    tick()
    await a.sync()
    expect(await a.local.tombstones.count()).toBe(0)
    const b = device()
    await b.sync()
    expect((await b.repos.foods.get('f1'))?.name).toBe('Otra vez')
  })

  it('borrar todo el dispositivo (clearAll) no genera borrados para el servidor', async () => {
    const a = device()
    await a.repos.foods.save(food('f1', 'Arroz'))
    await a.repos.data.clearAll()
    await new Promise((r) => setTimeout(r, 20))
    expect(await a.local.tombstones.count()).toBe(0)
  })
})

describe('sincronizar entre dispositivos', () => {
  it('lo creado en un dispositivo aparece en otro nuevo (sin sesiones en curso)', async () => {
    const a = device()
    await a.repos.settings.save({ ...DEFAULT_SETTINGS, onboarded: true, weightKg: 61 })
    await a.repos.foods.save(food('f1', 'Arroz'))
    await a.repos.sessions.save(session('s-fin', 5000))
    await a.repos.sessions.save(session('s-curso')) // en curso: se queda en este dispositivo
    await a.sync()

    const b = device()
    const result = await b.sync()
    expect(result.initial).toBe(true)
    expect((await b.repos.settings.get())?.weightKg).toBe(61)
    expect((await b.repos.foods.get('f1'))?.name).toBe('Arroz')
    expect(await b.repos.sessions.get('s-fin')).toBeDefined()
    expect(await b.repos.sessions.get('s-curso')).toBeUndefined()
  })

  it('una modificación viaja en ambos sentidos', async () => {
    const a = device()
    const b = device()
    await a.repos.foods.save(food('f1', 'Arroz'))
    await a.sync()
    await b.sync()

    tick()
    await b.repos.foods.save(food('f1', 'Arroz integral'))
    await b.sync()
    tick()
    await a.sync()
    expect((await a.repos.foods.get('f1'))?.name).toBe('Arroz integral')
  })

  it('un borrado se propaga y la lápida desaparece tras confirmarse', async () => {
    const a = device()
    const b = device()
    await a.repos.foods.save(food('f1', 'Arroz'))
    await a.sync()
    await b.sync()
    expect(await b.repos.foods.get('f1')).toBeDefined()

    tick()
    await a.repos.foods.remove('f1')
    await vi.waitFor(async () => expect(await a.local.tombstones.count()).toBe(1))
    await a.sync()
    expect(await a.local.tombstones.count()).toBe(0)
    tick()
    await b.sync()
    expect(await b.repos.foods.get('f1')).toBeUndefined()
  })

  it('conflicto: gana la última modificación en los dos dispositivos', async () => {
    const a = device()
    const b = device()
    await a.repos.foods.save(food('f1', 'Original'))
    await a.sync()
    await b.sync()

    tick(5_000)
    await a.repos.foods.save(food('f1', 'Edición de A'))
    tick(5_000)
    await b.repos.foods.save(food('f1', 'Edición de B (más reciente)'))
    await a.sync() // A sube primero, pero su cambio es más antiguo
    await b.sync()
    tick()
    await a.sync()
    expect((await a.repos.foods.get('f1'))?.name).toBe('Edición de B (más reciente)')
    expect((await b.repos.foods.get('f1'))?.name).toBe('Edición de B (más reciente)')
  })

  it('un cambio antiguo del servidor no revive algo borrado aquí después', async () => {
    const a = device()
    const b = device()
    await a.repos.foods.save(food('f1', 'Arroz'))
    await a.sync()
    tick()
    await b.sync()
    tick()
    await b.repos.foods.remove('f1') // borrado local aún sin enviar
    await vi.waitFor(async () => expect(await b.local.tombstones.count()).toBe(1))
    await b.sync()
    expect(await b.repos.foods.get('f1')).toBeUndefined()
    tick()
    await a.sync()
    expect(await a.repos.foods.get('f1')).toBeUndefined()
  })

  it('los datos que ya tenía el dispositivo (sin marca de fecha) se suben en la primera sincronización', async () => {
    const a = device()
    // Datos de antes de existir las cuentas: sin updatedAt.
    await withoutTracking(a.local, [a.local.foods, a.local.settings], async () => {
      await a.local.foods.put(food('viejo', 'Dato antiguo'))
      await a.local.settings.put({ ...DEFAULT_SETTINGS, onboarded: true, weightKg: 70 })
    })
    expect((await a.repos.foods.get('viejo'))?.updatedAt).toBeUndefined()
    await a.sync()

    const b = device()
    await b.sync()
    expect((await b.repos.foods.get('viejo'))?.name).toBe('Dato antiguo')
    expect((await b.repos.settings.get())?.weightKg).toBe(70)
  })

  it('al aplicar datos del servidor no se generan cambios locales (la siguiente sincronización no reenvía nada)', async () => {
    const a = device()
    const b = device()
    for (let i = 0; i < 5; i++) await a.repos.foods.save(food(`f${i}`, 'x'))
    await a.sync()
    tick()
    await b.sync()
    tick()
    sentBatches = []
    const again = await b.sync()
    expect(again.sent).toBe(0)
    expect(sentBatches).toEqual([0])
  })

  it('con muchos registros se envía en varias peticiones y llega todo', async () => {
    const a = device()
    await a.local.foods.bulkPut(Array.from({ length: 450 }, (_, i) => food(`f${i}`, 'x')))
    await a.sync()
    expect(sentBatches.length).toBeGreaterThan(1)
    const b = device()
    await b.sync()
    expect(await b.local.foods.count()).toBe(450)
  })

  it('si el servidor falla, no se pierde nada y la siguiente sincronización lo envía', async () => {
    const a = device()
    await a.repos.foods.save(food('f1', 'Arroz'))
    const broken: Transport = async () => {
      throw new Error('sin red')
    }
    await expect(runSync(a.local, broken, userId, a.storage)).rejects.toThrow('sin red')
    expect(a.storage.get(`gymtrack:sync:${userId}`)).toBeNull() // el estado no avanzó
    await a.sync()
    const b = device()
    await b.sync()
    expect((await b.repos.foods.get('f1'))?.name).toBe('Arroz')
  })
})
