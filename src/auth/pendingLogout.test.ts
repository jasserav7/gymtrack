import { afterEach, describe, expect, it, vi } from 'vitest'
import * as authApi from './authApi'
import {
  clearLogoutPending,
  closeSession,
  isLogoutPending,
  markLogoutPending,
  PENDING_LOGOUT_MESSAGE,
  resolvePendingLogout,
  type PendingStorage,
} from './pendingLogout'

function memoryStorage(): PendingStorage {
  const m = new Map<string, string>()
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) }
}

const offline = () => Promise.reject(new TypeError('Failed to fetch'))

afterEach(() => vi.unstubAllGlobals())

describe('cerrar sesión sin conexión (regresión R4)', () => {
  it('logout() avisa del fallo en vez de tragárselo', async () => {
    vi.stubGlobal('fetch', offline)
    await expect(authApi.logout()).resolves.toBe(false)
  })

  it('un cierre fallido deja la marca pendiente: la app no vuelve a autenticar al usuario', async () => {
    const storage = memoryStorage()
    vi.stubGlobal('fetch', offline)

    await expect(closeSession(storage, authApi.logout)).resolves.toBe(false)
    expect(isLogoutPending(storage)).toBe(true)

    // Con la marca puesta, AuthProvider no consulta /me aunque la cookie siga viva: sigue anónimo.
    expect(await resolvePendingLogout(storage, authApi.logout)).toBe(false)
    expect(isLogoutPending(storage)).toBe(true)
    expect(PENDING_LOGOUT_MESSAGE).toContain('Conéctate')
  })

  it('al volver la conexión se completa el cierre y se desbloquea el acceso', async () => {
    const storage = memoryStorage()
    markLogoutPending(storage)
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }))

    await expect(resolvePendingLogout(storage, authApi.logout)).resolves.toBe(true)
    expect(isLogoutPending(storage)).toBe(false)
  })

  it('un cierre correcto no deja marca pendiente', async () => {
    const storage = memoryStorage()
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }))

    await expect(closeSession(storage, authApi.logout)).resolves.toBe(true)
    expect(isLogoutPending(storage)).toBe(false)
  })

  it('sin cierre pendiente no se llama al servidor al comprobar la sesión', async () => {
    const storage = memoryStorage()
    const attempt = vi.fn(async () => true)

    await expect(resolvePendingLogout(storage, attempt)).resolves.toBe(true)
    expect(attempt).not.toHaveBeenCalled()
  })

  it('marcar y limpiar son idempotentes', () => {
    const storage = memoryStorage()
    expect(isLogoutPending(storage)).toBe(false)
    markLogoutPending(storage)
    markLogoutPending(storage)
    expect(isLogoutPending(storage)).toBe(true)
    clearLogoutPending(storage)
    expect(isLogoutPending(storage)).toBe(false)
  })
})
