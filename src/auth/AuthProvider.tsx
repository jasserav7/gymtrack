import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { deleteAccount, login, logout, me, register, type AuthOutcome, type AuthUser } from './authApi'
import { wipeDeviceData } from './deviceData'
import {
  browserPendingStorage,
  closeSession,
  isLogoutPending,
  PENDING_LOGOUT_MESSAGE,
  resolvePendingLogout,
} from './pendingLogout'
import { AuthContext, type AuthState } from './AuthContext'

const USER_KEY = 'gymtrack:user'
const pendingStorage = browserPendingStorage()
/** Cada cuánto se vuelve a comprobar la sesión al regresar a la app. */
const RECHECK_MS = 5 * 60 * 1000

function cachedUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    const value = raw ? (JSON.parse(raw) as Partial<AuthUser>) : null
    return value && typeof value.id === 'string' && typeof value.email === 'string'
      ? { id: value.id, email: value.email, emailVerified: value.emailVerified === true }
      : null
  } catch {
    return null
  }
}

function cacheUser(user: AuthUser | null): void {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user))
    else localStorage.removeItem(USER_KEY)
  } catch {
    /* almacenamiento bloqueado: la sesión sigue en la cookie */
  }
}

/**
 * Estado de la sesión. Sin internet se confía en el último usuario conocido para poder entrenar en el gimnasio;
 * en cuanto hay conexión se vuelve a comprobar contra el servidor (si la sesión venció, se pide iniciar sesión).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Pick<AuthState, 'status' | 'user' | 'offline'>>({ status: 'loading', user: null, offline: false })

  const check = useCallback(async () => {
    // Mientras haya un cierre pendiente no se consulta /me: aunque la cookie siga viva, el usuario
    // ha pedido salir y no debe volver a entrar solo porque el servidor lo reconozca.
    if (isLogoutPending(pendingStorage)) {
      const closed = await resolvePendingLogout(pendingStorage, logout)
      cacheUser(null)
      setState({ status: 'anonymous', user: null, offline: !closed })
      return
    }
    const result = await me()
    if (result.kind === 'user') {
      cacheUser(result.user)
      setState({ status: 'authenticated', user: result.user, offline: false })
    } else if (result.kind === 'anonymous') {
      cacheUser(null)
      setState({ status: 'anonymous', user: null, offline: false })
    } else {
      const user = cachedUser()
      setState(user ? { status: 'authenticated', user, offline: true } : { status: 'anonymous', user: null, offline: true })
    }
  }, [])

  useEffect(() => {
    // La comprobación inicial llega de la red: el estado se actualiza al resolverse.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void check()
    let last = Date.now()
    const recheck = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > RECHECK_MS) {
        last = Date.now()
        void check()
      }
    }
    const onOnline = () => void check()
    document.addEventListener('visibilitychange', recheck)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', recheck)
      window.removeEventListener('online', onOnline)
    }
  }, [check])

  const finish = useCallback((outcome: AuthOutcome): string | null => {
    if (!outcome.ok) return outcome.error
    cacheUser(outcome.user)
    setState({ status: 'authenticated', user: outcome.user, offline: false })
    return null
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      ...state,
      signIn: async (email, password) => {
        // Si quedó un cierre a medias, primero se termina (o se avisa de que hace falta conexión).
        if (!(await resolvePendingLogout(pendingStorage, logout))) return PENDING_LOGOUT_MESSAGE
        return finish(await login(email, password))
      },
      signUp: async (email, password) => {
        if (!(await resolvePendingLogout(pendingStorage, logout))) return PENDING_LOGOUT_MESSAGE
        return finish(await register(email, password))
      },
      recheck: check,
      signOut: async (options) => {
        const id = state.user?.id
        // La marca se guarda antes de la petición: si no hay conexión, se reintentará al volver.
        const closed = await closeSession(pendingStorage, logout)
        cacheUser(null)
        // Primero se desmonta la app (pantalla de acceso) y después se borran los datos: así no se ve el onboarding un instante.
        setState({ status: 'anonymous', user: null, offline: !closed })
        if (id && !options?.keepData) await wipeDeviceData(id)
      },
      deleteAccount: async (password) => {
        const id = state.user?.id
        const error = await deleteAccount(password)
        if (error) return error
        cacheUser(null)
        setState({ status: 'anonymous', user: null, offline: false })
        if (id) await wipeDeviceData(id)
        return null
      },
    }),
    [state, finish, check],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
