import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'
import { db } from '../data/db'
import { browserStorage, httpTransport } from './api'
import { isFirstSync, runSync, SyncError } from './engine'
import { SyncContext, type SyncState, type SyncStatus } from './SyncContext'
import { onLocalChange } from './track'

/** Espera tras un cambio local antes de enviarlo (agrupa varias ediciones seguidas). */
const DEBOUNCE_MS = 3000
/** Con la app a la vista, cada cuánto se consulta si hay cambios de otros dispositivos. */
const POLL_MS = 2 * 60 * 1000

const storage = browserStorage()

function messageFor(error: unknown): { status: SyncStatus; message: string } {
  if (error instanceof SyncError) {
    if (error.kind === 'offline') return { status: 'offline', message: 'Sin conexión: los cambios se enviarán al volver.' }
    if (error.kind === 'auth') return { status: 'error', message: 'Tu sesión venció. Vuelve a iniciar sesión.' }
    if (error.kind === 'unverified') return { status: 'error', message: 'Confirma tu correo para poder sincronizar.' }
    return { status: 'error', message: error.message }
  }
  return { status: 'error', message: 'No se pudo sincronizar. Se reintentará.' }
}

/**
 * Mantiene los datos locales y la cuenta en sincronía. En un dispositivo que nunca se sincronizó con esta cuenta,
 * bloquea la app hasta terminar la primera sincronización (así no se pide el onboarding otra vez ni se pisan ajustes).
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { user, recheck } = useAuth()
  const userId = user?.id ?? ''
  // Sin el correo verificado el servidor no acepta cambios: la app funciona en local y no se intenta sincronizar.
  const canSync = Boolean(userId) && user?.emailVerified !== false
  const [ready, setReady] = useState(() => !canSync || !isFirstSync(storage, userId))
  const [state, setState] = useState<Pick<SyncState, 'status' | 'lastSyncAt' | 'error'>>({
    status: ready ? 'idle' : 'syncing',
    lastSyncAt: null,
    error: null,
  })
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Tras un 413 no tiene sentido reintentar solo: se espera a que el usuario borre algo (eso sí dispara un sync).
  const overQuota = useRef(false)

  const syncNow = useCallback(async (): Promise<boolean> => {
    if (!userId || !canSync) return false
    setState((s) => ({ ...s, status: 'syncing', error: null }))
    try {
      await runSync(db, httpTransport, userId, storage)
      overQuota.current = false
      setState({ status: 'idle', lastSyncAt: Date.now(), error: null })
      setReady(true)
      return true
    } catch (error) {
      // La cancelación la provoca el cierre de sesión: no es un error que haya que mostrar.
      if (error instanceof SyncError && error.kind === 'cancelled') return false
      overQuota.current = error instanceof SyncError && error.kind === 'quota'
      const { status, message } = messageFor(error)
      setState((s) => ({ ...s, status, error: message }))
      // Sesión vencida o correo sin verificar: se refresca el usuario para que la app muestre el aviso correcto.
      if (error instanceof SyncError && (error.kind === 'auth' || error.kind === 'unverified')) void recheck()
      return false
    }
  }, [userId, canSync, recheck])

  // Primera sincronización de este dispositivo con la cuenta.
  useEffect(() => {
    // Se actualiza el estado al terminar la petición de red.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!ready) void syncNow()
    // Solo al montar: si falla, el usuario decide (reintentar / continuar).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sincronización continua (solo cuando ya se pasó la primera).
  useEffect(() => {
    if (!ready || !canSync) return
    const soon = () => {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void syncNow(), DEBOUNCE_MS)
    }
    const visible = () => {
      if (document.visibilityState === 'visible' && !overQuota.current) void syncNow()
    }
    const offChange = onLocalChange(soon)
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible' && !overQuota.current) void syncNow()
    }, POLL_MS)
    window.addEventListener('online', visible)
    document.addEventListener('visibilitychange', visible)
    void syncNow() // al abrir la app
    return () => {
      offChange()
      clearInterval(poll)
      clearTimeout(timer.current)
      window.removeEventListener('online', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [ready, canSync, syncNow])

  const value = useMemo<SyncState>(() => ({ ...state, syncNow }), [state, syncNow])

  if (!ready) return <FirstSync state={state} retry={() => void syncNow()} skip={() => setReady(true)} />
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>
}

function FirstSync({ state, retry, skip }: { state: Pick<SyncState, 'status' | 'error'>; retry: () => void; skip: () => void }) {
  const [canSkip, setCanSkip] = useState(false)
  useEffect(() => {
    // Solo se permite seguir sin sincronizar si este dispositivo ya tiene datos propios (si no, habría que repetir el onboarding).
    void db.settings.count().then((n) => setCanSkip(n > 0))
  }, [])

  if (state.status === 'syncing') {
    return (
      <div className="grid min-h-dvh place-items-center px-4" role="status">
        <div className="text-center">
          <p className="text-2xl font-bold text-emerald-400">GymTrack</p>
          <p className="mt-2 text-zinc-300">Sincronizando tus datos…</p>
        </div>
      </div>
    )
  }
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 px-4 py-10">
      <h1 className="text-2xl font-bold">No pudimos traer tus datos</h1>
      <p role="alert" className="text-zinc-300">
        {state.error ?? 'No se pudo sincronizar.'}
      </p>
      <button type="button" className="btn btn-primary" onClick={retry}>
        Reintentar
      </button>
      {canSkip && (
        <button type="button" className="btn" onClick={skip}>
          Continuar sin sincronizar
        </button>
      )}
    </main>
  )
}
