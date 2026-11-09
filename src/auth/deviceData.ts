import { repos } from '../hooks/data'
import { browserStorage } from '../sync/api'
import { forgetState } from '../sync/engine'

/** Misma clave que usa AuthGate para saber a qué cuenta pertenecen los datos de este dispositivo. */
export const OWNER_KEY = 'gymtrack:data-owner'

/**
 * Deja el dispositivo sin datos de la cuenta: base local, propietario y estado de sincronización.
 * Se usa al cerrar sesión o eliminar la cuenta, para que quien use el dispositivo después no vea nada ajeno.
 */
export async function wipeDeviceData(userId: string): Promise<void> {
  await repos.data.clearAll()
  forgetState(browserStorage(), userId)
  try {
    localStorage.removeItem(OWNER_KEY)
  } catch {
    /* sin almacenamiento: no hay nada que limpiar */
  }
}
