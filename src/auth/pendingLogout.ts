// Cierre de sesión pendiente: si el servidor no responde, el dispositivo recuerda que hay que
// terminar de cerrar la sesión antes de volver a entrar. Sin dependencias de React.

export const PENDING_LOGOUT_KEY = 'gymtrack:logout-pending'

export const PENDING_LOGOUT_MESSAGE = 'Conéctate para terminar de cerrar la sesión anterior.'

export interface PendingStorage {
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
}

/** localStorage con reserva en memoria, para cuando el navegador lo bloquea. */
export function browserPendingStorage(): PendingStorage {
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

export function isLogoutPending(storage: PendingStorage): boolean {
  return storage.get(PENDING_LOGOUT_KEY) !== null
}

export function markLogoutPending(storage: PendingStorage): void {
  storage.set(PENDING_LOGOUT_KEY, '1')
}

export function clearLogoutPending(storage: PendingStorage): void {
  storage.remove(PENDING_LOGOUT_KEY)
}

/**
 * Cierra la sesión en el servidor. Si falla (p. ej. sin conexión), deja la marca puesta para
 * reintentarlo más adelante. Devuelve true solo si el servidor confirmó el cierre.
 */
export async function closeSession(storage: PendingStorage, attempt: () => Promise<boolean>): Promise<boolean> {
  markLogoutPending(storage)
  if (!(await attempt())) return false
  clearLogoutPending(storage)
  return true
}

/**
 * Termina un cierre de sesión pendiente. Devuelve true si no había ninguno o si el servidor lo
 * confirmó; mientras devuelva false, la app no debe volver a autenticar al usuario.
 */
export async function resolvePendingLogout(storage: PendingStorage, attempt: () => Promise<boolean>): Promise<boolean> {
  if (!isLogoutPending(storage)) return true
  return closeSession(storage, attempt)
}
