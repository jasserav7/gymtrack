import { SyncError, type SyncStorage, type Transport } from './engine'
import type { SyncResponse } from './protocol'

/** Transporte real: POST /api/sync con la cookie de sesión. */
export const httpTransport: Transport = async (request) => {
  let response: Response
  try {
    response = await fetch('/api/sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    })
  } catch {
    throw new SyncError('offline', 'Sin conexión con el servidor.')
  }
  if (response.status === 401) throw new SyncError('auth', 'La sesión venció.')
  if (!response.ok) throw new SyncError('server', 'El servidor no pudo sincronizar. Se reintentará.')
  const data = (await response.json().catch(() => null)) as SyncResponse | null
  if (!data || !Array.isArray(data.changes) || typeof data.cursor !== 'number') throw new SyncError('server', 'Respuesta no válida del servidor.')
  return data
}

/** Estado de sincronización en localStorage (si está bloqueado, en memoria: se vuelve a sincronizar todo la próxima vez). */
export function browserStorage(): SyncStorage {
  const memory = new Map<string, string>()
  return {
    get: (key) => {
      try {
        return localStorage.getItem(key)
      } catch {
        return memory.get(key) ?? null
      }
    },
    set: (key, value) => {
      try {
        localStorage.setItem(key, value)
      } catch {
        memory.set(key, value)
      }
    },
    remove: (key) => {
      try {
        localStorage.removeItem(key)
      } catch {
        memory.delete(key)
      }
    },
  }
}
