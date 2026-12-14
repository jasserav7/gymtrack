import { SyncError, type SyncStorage, type Transport } from './engine'
import type { SyncResponse } from './protocol'

/** Transporte real: POST /api/sync con la cookie de sesión. */
export const httpTransport: Transport = async (request, signal) => {
  let response: Response
  try {
    response = await fetch('/api/sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    })
  } catch (error) {
    // Abortar es una cancelación deliberada (cerrar sesión), no un fallo de red.
    if (signal?.aborted || (error as { name?: string } | null)?.name === 'AbortError') {
      throw new SyncError('cancelled', 'Sincronización cancelada.')
    }
    throw new SyncError('offline', 'Sin conexión con el servidor.')
  }
  if (response.status === 401) throw new SyncError('auth', 'La sesión venció.')
  // La sesión ahora es de otra cuenta (se inició en otra pestaña): se vuelve a comprobar quién está dentro.
  if (response.status === 409) throw new SyncError('auth', 'La sesión cambió de cuenta.')
  if (response.status === 403) {
    const body = (await response.json().catch(() => null)) as { error?: unknown; code?: unknown } | null
    if (body?.code === 'email_unverified') {
      throw new SyncError(
        'unverified',
        typeof body.error === 'string' ? body.error : 'Confirma tu correo para poder sincronizar.',
      )
    }
  }
  if (response.status === 413) {
    // La cuenta llegó a su cuota: reintentar no sirve hasta que se borren datos.
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    const message = typeof body?.error === 'string' ? body.error : 'Tu cuenta llegó al límite de almacenamiento.'
    throw new SyncError('quota', message)
  }
  if (!response.ok) throw new SyncError('server', 'El servidor no pudo sincronizar. Se reintentará.')
  const data = (await response.json().catch(() => null)) as SyncResponse | null
  // La señal puede abortar mientras se lee el cuerpo: eso también es una cancelación, no un error del servidor.
  if (signal?.aborted) throw new SyncError('cancelled', 'Sincronización cancelada.')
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
