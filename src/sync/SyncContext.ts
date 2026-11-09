import { createContext, useContext } from 'react'

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error'

export interface SyncState {
  status: SyncStatus
  /** Última vez que se sincronizó con éxito (ms), o null si aún no en esta sesión. */
  lastSyncAt: number | null
  error: string | null
  /** Sincroniza ahora. Devuelve true si salió bien. */
  syncNow: () => Promise<boolean>
}

export const SyncContext = createContext<SyncState | null>(null)

export function useSync(): SyncState {
  const value = useContext(SyncContext)
  if (!value) throw new Error('useSync debe usarse dentro de <SyncProvider>.')
  return value
}
