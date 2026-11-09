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
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth debe usarse dentro de <AuthProvider>.')
  return value
}
