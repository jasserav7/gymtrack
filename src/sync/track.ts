// Seguimiento de cambios locales: cada escritura recibe `updatedAt` y cada borrado deja una «lápida»,
// para que la sincronización sepa qué enviar. Va en ganchos de Dexie, así cubre cualquier forma de escribir.
import Dexie, { type Transaction } from 'dexie'
import type { GymTrackDB } from '../data/db'
import { SYNC_TABLES } from './protocol'

export interface Tombstone {
  tbl: string
  id: string
  /** Cuándo se borró (ms). */
  at: number
}

type Listener = () => void
const listeners = new Set<Listener>()

/** Avisa cuando hay un cambio local ya guardado (el motor de sincronización lo usa para enviar sin esperar). */
export function onLocalChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const notify = () => {
  for (const listener of listeners) listener()
}

interface Flagged {
  /** La transacción aplica datos que vienen del servidor: no son cambios locales. */
  fromServer?: boolean
  notifyQueued?: boolean
}

const flags = (trans: Transaction) => trans as unknown as Flagged

/**
 * Ejecuta `work` en una transacción cuyas escrituras NO cuentan como cambios locales
 * (datos que llegan del servidor, o un borrado total del dispositivo).
 */
export function withoutTracking<T>(db: GymTrackDB, tables: Dexie.Table[], work: () => Promise<T>): Promise<T> {
  return db.transaction('rw', tables, async () => {
    flags(Dexie.currentTransaction as Transaction).fromServer = true
    return work()
  })
}

function queueNotify(trans: Transaction) {
  const f = flags(trans)
  if (f.notifyQueued) return
  f.notifyQueued = true
  trans.on('complete', notify)
}

export function installTracking(db: GymTrackDB): void {
  for (const { name } of SYNC_TABLES) {
    const table = db.table(name)

    table.hook('creating', (_key, obj, trans) => {
      if (flags(trans).fromServer) return
      ;(obj as Record<string, unknown>).updatedAt = Date.now()
      queueNotify(trans)
    })

    table.hook('updating', (_changes, _key, _obj, trans) => {
      if (flags(trans).fromServer) return
      queueNotify(trans)
      return { updatedAt: Date.now() }
    })

    table.hook('deleting', (key, _obj, trans) => {
      if (flags(trans).fromServer) return
      // Se anota al confirmarse la transacción (esta puede no incluir la tabla de lápidas).
      trans.on('complete', () => {
        void db.tombstones.put({ tbl: name, id: String(key), at: Date.now() }).then(notify)
      })
    })
  }
}
