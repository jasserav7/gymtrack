import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db as appDb, GymTrackDB } from '../data/db'
import { createDexieRepositories } from '../data/repositories/dexie'
import { wipeDeviceData, OWNER_KEY } from '../auth/deviceData'
import { cancelSync, runSync, type SyncStorage, type Transport } from './engine'
import type { SyncResponse } from './protocol'

function memoryStorage(): SyncStorage {
  const m = new Map<string, string>()
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** Transporte que deja la petición «en vuelo» hasta que la prueba la libera. */
function slowTransport() {
  const gate = deferred<SyncResponse>()
  const called = deferred<void>()
  const transport: Transport = () => {
    called.resolve()
    return gate.promise
  }
  return { transport, gate, called }
}

let n = 0
const freshDb = () => new GymTrackDB(`cancel-test-${n++}`)

beforeEach(async () => {
  await Promise.all(appDb.tables.map((t) => t.clear()))
})

afterEach(async () => {
  await cancelSync()
  vi.unstubAllGlobals()
})

describe('cancelar una sincronización en vuelo (regresión R7)', () => {
  it('no aplica la respuesta que llega después de cancelar ni recrea el estado', async () => {
    const db = freshDb()
    const repos = createDexieRepositories(db)
    const storage = memoryStorage()
    const slow = slowTransport()

    const inFlight = runSync(db, slow.transport, 'A', storage)
    await slow.called.promise

    const cancelled = cancelSync()
    // La respuesta ya estaba en el servidor/red: llega después de cancelar.
    slow.gate.resolve({
      changes: [{ tbl: 'foods', id: 'privado-de-A', updatedAt: 5, data: { id: 'privado-de-A', name: 'Dato de la cuenta A', updatedAt: 5 } }],
      cursor: 5,
      hasMore: false,
    })

    await expect(inFlight).rejects.toMatchObject({ kind: 'cancelled' })
    await cancelled

    expect(await repos.foods.list()).toEqual([])
    expect(storage.get('gymtrack:sync:A')).toBeNull()
  })

  it('después de cancelar se puede sincronizar de nuevo sin perder los datos locales', async () => {
    const db = freshDb()
    const repos = createDexieRepositories(db)
    const storage = memoryStorage()
    const slow = slowTransport()
    await repos.foods.save({ id: 'f1', name: 'Arroz', unit: 'g', baseAmount: 100, kcal: 100, protein: 1, carbs: 1, fat: 1, favorite: false, createdAt: 1 })

    const inFlight = runSync(db, slow.transport, 'A', storage)
    await slow.called.promise
    const cancelled = cancelSync()
    slow.gate.resolve({ changes: [], cursor: 0, hasMore: false })
    await inFlight.catch(() => undefined)
    await cancelled

    const sent: string[] = []
    const recording: Transport = async (request) => {
      sent.push(...request.changes.map((c) => c.id))
      return { changes: [], cursor: 0, hasMore: false }
    }
    await runSync(db, recording, 'B', storage)

    expect(sent).toContain('f1')
    expect(storage.get('gymtrack:sync:B')).not.toBeNull()
  })

  it('wipeDeviceData espera a la sincronización en vuelo y no deja escrituras posteriores', async () => {
    const local = new Map<string, string>([[OWNER_KEY, 'A']])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => void local.set(key, value),
      removeItem: (key: string) => void local.delete(key),
    })
    await appDb.foods.put({ id: 'f1', name: 'Arroz', unit: 'g', baseAmount: 100, kcal: 100, protein: 1, carbs: 1, fat: 1, favorite: false, createdAt: 1 })

    const slow = slowTransport()
    const inFlight = runSync(appDb, slow.transport, 'A', memoryStorage())
    await slow.called.promise

    const wiping = wipeDeviceData('A')
    // Todavía no se ha vaciado: primero hay que cancelar y esperar a la petición en vuelo.
    expect(await appDb.foods.count()).toBe(1)

    slow.gate.resolve({
      changes: [{ tbl: 'foods', id: 'privado-de-A', updatedAt: 5, data: { id: 'privado-de-A', name: 'Dato de la cuenta A', updatedAt: 5 } }],
      cursor: 5,
      hasMore: false,
    })
    await inFlight.catch(() => undefined)
    await wiping

    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(await appDb.foods.count()).toBe(0)
    expect(local.has(OWNER_KEY)).toBe(false)
  })
})
