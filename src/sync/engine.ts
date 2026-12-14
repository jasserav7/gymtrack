// Motor de sincronización: envía los cambios locales, descarga los del servidor y los aplica.
// Regla de conflicto: gana el cambio con `updatedAt` más reciente (por registro). Sin dependencias de React.
import type { GymTrackDB } from '../data/db'
import { PK_OF, SYNC_TABLES, type SyncChange, type SyncRequest, type SyncResponse } from './protocol'
import { withoutTracking } from './track'

export type SyncErrorKind = 'offline' | 'auth' | 'server' | 'cancelled' | 'quota' | 'unverified'

export class SyncError extends Error {
  readonly kind: SyncErrorKind
  constructor(kind: SyncErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

export type Transport = (request: SyncRequest, signal?: AbortSignal) => Promise<SyncResponse>

export interface SyncStorage {
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
}

interface State {
  /** Último cambio del servidor aplicado. */
  cursor: number
  /** Inicio de la última sincronización completa: lo modificado desde entonces está pendiente de enviar. */
  watermark: number
  /** ¿Este dispositivo ya se sincronizó alguna vez con esta cuenta? */
  initialDone: boolean
}

export interface SyncResult {
  sent: number
  received: number
  /** Primera sincronización de este dispositivo con la cuenta. */
  initial: boolean
}

const stateKey = (userId: string) => `gymtrack:sync:${userId}`
/** Cambios y bytes máximos por petición (el servidor acepta 500 cambios y 2 MB). */
const CHUNK_CHANGES = 200
const CHUNK_BYTES = 600 * 1024

export function loadState(storage: SyncStorage, userId: string): State {
  try {
    const raw = storage.get(stateKey(userId))
    const v = raw ? (JSON.parse(raw) as Partial<State>) : {}
    return {
      cursor: typeof v.cursor === 'number' ? v.cursor : 0,
      watermark: typeof v.watermark === 'number' ? v.watermark : 0,
      initialDone: v.initialDone === true,
    }
  } catch {
    return { cursor: 0, watermark: 0, initialDone: false }
  }
}

export const isFirstSync = (storage: SyncStorage, userId: string) => !loadState(storage, userId).initialDone

export function forgetState(storage: SyncStorage, userId: string): void {
  storage.remove(stateKey(userId))
}

type Row = Record<string, unknown>

interface Outgoing {
  changes: SyncChange[]
  /** Lápidas enviadas: se eliminan al confirmarse. */
  sentTombstones: Array<{ tbl: string; id: string; at: number }>
  /** Lápidas de registros que se volvieron a crear: ya no valen. */
  staleTombstones: Array<[string, string]>
}

async function collectOutgoing(db: GymTrackDB, watermark: number, initial: boolean): Promise<Outgoing> {
  const changes: SyncChange[] = []
  for (const { name, pk } of SYNC_TABLES) {
    const rows = (await db.table(name).toArray()) as Row[]
    for (const row of rows) {
      const updatedAt = typeof row.updatedAt === 'number' ? row.updatedAt : 0
      // `>=`: lo modificado en el mismo milisegundo que el inicio de la última sincronización también se reenvía.
      if (!initial && updatedAt < watermark) continue
      // Una sesión en curso es local de este dispositivo: solo se sincronizan las terminadas.
      if (name === 'sessions' && row.endedAt === undefined) continue
      changes.push({ tbl: name, id: String(row[pk]), data: row, updatedAt })
    }
  }

  const sentTombstones: Outgoing['sentTombstones'] = []
  const staleTombstones: Outgoing['staleTombstones'] = []
  for (const t of await db.tombstones.toArray()) {
    if (!(t.tbl in PK_OF)) {
      staleTombstones.push([t.tbl, t.id])
      continue
    }
    if (await db.table(t.tbl).get(t.id)) staleTombstones.push([t.tbl, t.id])
    else {
      changes.push({ tbl: t.tbl, id: t.id, data: null, updatedAt: t.at })
      sentTombstones.push(t)
    }
  }
  return { changes, sentTombstones, staleTombstones }
}

function chunked(changes: SyncChange[]): SyncChange[][] {
  const chunks: SyncChange[][] = []
  let current: SyncChange[] = []
  let bytes = 0
  for (const change of changes) {
    const size = JSON.stringify(change).length
    if (current.length > 0 && (current.length >= CHUNK_CHANGES || bytes + size > CHUNK_BYTES)) {
      chunks.push(current)
      current = []
      bytes = 0
    }
    current.push(change)
    bytes += size
  }
  chunks.push(current) // siempre hay al menos una petición: aunque no haya nada que enviar, se descarga
  return chunks
}

/** Aplica los cambios del servidor sin que cuenten como cambios locales. Devuelve cuántos modificaron algo. */
async function applyRemote(db: GymTrackDB, changes: SyncChange[], check: () => void): Promise<number> {
  if (changes.length === 0) return 0
  let applied = 0
  const tables = [...SYNC_TABLES.map((t) => db.table(t.name)), db.tombstones]
  await withoutTracking(db, tables, async () => {
    for (const change of changes) {
      // Si se canceló a mitad, la transacción se aborta: no queda ningún cambio aplicado.
      check()
      const pk = PK_OF[change.tbl]
      // Tabla desconocida (un servidor más nuevo que esta versión de la app) o registro mal formado: se ignora.
      if (!pk || (change.data !== null && change.data[pk] !== change.id)) continue

      const table = db.table(change.tbl)
      const local = (await table.get(change.id)) as Row | undefined
      const tombstone = await db.tombstones.get([change.tbl, change.id])
      if (tombstone && tombstone.at >= change.updatedAt) continue // se borró aquí después de ese cambio
      if (local && (typeof local.updatedAt === 'number' ? local.updatedAt : 0) > change.updatedAt) continue // lo local es más nuevo

      if (change.data === null) {
        if (local) {
          await table.delete(change.id)
          applied++
        }
      } else {
        await table.put(change.data)
        applied++
      }
    }
  })
  return applied
}

let running: Promise<SyncResult> | null = null
let controller: AbortController | null = null
/** Cada cancelación la incrementa: una sincronización antigua deja de escribir en cuanto cambia. */
let generation = 0

/**
 * Cancela la sincronización en curso y espera a que termine, para que al volver no quede ninguna
 * escritura pendiente. Después se puede lanzar otra sincronización con normalidad.
 */
export async function cancelSync(): Promise<void> {
  generation++
  controller?.abort()
  const current = running
  if (current) await current.catch(() => undefined)
}

/** Una sincronización completa. Si ya hay una en marcha se espera a esa (no se lanzan dos a la vez). */
export function runSync(db: GymTrackDB, transport: Transport, userId: string, storage: SyncStorage): Promise<SyncResult> {
  if (!running) {
    const expected = generation
    const abort = new AbortController()
    controller = abort
    running = doSync(db, transport, userId, storage, expected, abort.signal).finally(() => {
      running = null
      if (controller === abort) controller = null
    })
  }
  return running
}

async function doSync(
  db: GymTrackDB,
  transport: Transport,
  userId: string,
  storage: SyncStorage,
  expected: number,
  signal: AbortSignal,
): Promise<SyncResult> {
  const check = () => {
    if (expected !== generation || signal.aborted) throw new SyncError('cancelled', 'Sincronización cancelada.')
  }

  check()
  const state = loadState(storage, userId)
  const startedAt = Date.now()
  const initial = !state.initialDone
  const outgoing = await collectOutgoing(db, state.watermark, initial)

  let cursor = state.cursor
  let received = 0
  let hasMore = false
  for (const chunk of chunked(outgoing.changes)) {
    check()
    const response = await transport({ userId, cursor, changes: chunk }, signal)
    check()
    received += await applyRemote(db, response.changes, check)
    cursor = response.cursor
    hasMore = response.hasMore
  }
  while (hasMore) {
    check()
    const response = await transport({ userId, cursor, changes: [] }, signal)
    check()
    received += await applyRemote(db, response.changes, check)
    cursor = response.cursor
    hasMore = response.hasMore
  }

  // Éxito: se retiran las lápidas enviadas (si no se volvió a borrar algo con el mismo id entretanto) y se avanza el estado.
  for (const t of outgoing.sentTombstones) {
    check()
    const now = await db.tombstones.get([t.tbl, t.id])
    if (now && now.at === t.at) await db.tombstones.delete([t.tbl, t.id])
  }
  check()
  if (outgoing.staleTombstones.length) await db.tombstones.bulkDelete(outgoing.staleTombstones)
  check()
  storage.set(stateKey(userId), JSON.stringify({ cursor, watermark: startedAt, initialDone: true } satisfies State))

  return { sent: outgoing.changes.length, received, initial }
}
