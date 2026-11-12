import { db } from '../data/db'
import { repos } from '../hooks/data'
import { browserStorage } from '../sync/api'
import { cancelSync, forgetState } from '../sync/engine'
import { SYNC_TABLES } from '../sync/protocol'

/** Misma clave que usa AuthGate para saber a qué cuenta pertenecen los datos de este dispositivo. */
export const OWNER_KEY = 'gymtrack:data-owner'

/** ¿Hay datos de usuario guardados en este dispositivo? */
export async function hasLocalData(): Promise<boolean> {
  for (const { name } of SYNC_TABLES) {
    if ((await db.table(name).count()) > 0) return true
  }
  return false
}

/**
 * Deja el dispositivo sin datos de la cuenta: base local, propietario y estado de sincronización.
 * Se usa al cerrar sesión o eliminar la cuenta, para que quien use el dispositivo después no vea nada ajeno.
 */
export async function wipeDeviceData(userId: string): Promise<void> {
  // Una sincronización en vuelo podría volver a escribir después del borrado: se cancela y se espera.
  await cancelSync()
  await repos.data.clearAll()
  const storage = browserStorage()
  forgetState(storage, userId)
  // Los datos podían pertenecer a otra cuenta (cambio de cuenta): su estado también deja de valer,
  // para que la próxima vez descargue todo en lugar de continuar desde un cursor antiguo.
  const owner = readOwner()
  if (owner && owner !== userId) forgetState(storage, owner)
  try {
    localStorage.removeItem(OWNER_KEY)
  } catch {
    /* sin almacenamiento: no hay nada que limpiar */
  }
}

function readOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY)
  } catch {
    return null
  }
}
