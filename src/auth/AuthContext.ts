import { createContext, useContext } from 'react'
import type { AuthUser } from './authApi'

export interface AuthState {
  status: 'loading' | 'anonymous' | 'authenticated'
  user: AuthUser | null
  /** Sesión tomada de la copia local porque no hay conexión con el servidor. */
  offline: boolean
  /** Devuelven el mensaje de error, o null si salió bien. */
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (email: string, password: string) => Promise<string | null>
  /** Cierra la sesión y, salvo `keepData`, borra los datos de este dispositivo (ya están en la cuenta). */
  signOut: (options?: { keepData?: boolean }) => Promise<void>
  /** Elimina la cuenta y sus datos (servidor y dispositivo). Devuelve el mensaje de error, o null si salió bien. */
  deleteAccount: (password: string) => Promise<string | null>
  /** Vuelve a comprobar la sesión con el servidor (p. ej. tras un 401 al sincronizar). */
  recheck: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth debe usarse dentro de <AuthProvider>.')
  return value
}
