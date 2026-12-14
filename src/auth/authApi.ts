// Llamadas a /api/auth. La sesión vive en una cookie httpOnly: el JavaScript de la página nunca ve el token.

export interface AuthUser {
  id: string
  email: string
  /** Ausente en copias antiguas guardadas en el dispositivo. */
  emailVerified?: boolean
}

export type AuthOutcome = { ok: true; user: AuthUser } | { ok: false; error: string }

export type MeOutcome = { kind: 'user'; user: AuthUser } | { kind: 'anonymous' } | { kind: 'unreachable' }

const NETWORK_ERROR = 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.'

async function send(path: string, method: 'GET' | 'POST', body?: unknown): Promise<Response | null> {
  try {
    return await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    return null
  }
}

async function authenticate(path: string, email: string, password: string): Promise<AuthOutcome> {
  const res = await send(path, 'POST', { email, password })
  if (!res) return { ok: false, error: NETWORK_ERROR }
  const data = (await res.json().catch(() => null)) as { user?: AuthUser; error?: string } | null
  if (res.ok && data?.user) return { ok: true, user: data.user }
  return { ok: false, error: data?.error ?? 'No se pudo completar la operación. Inténtalo de nuevo.' }
}

export const register = (email: string, password: string) => authenticate('/api/auth/register', email, password)
export const login = (email: string, password: string) => authenticate('/api/auth/login', email, password)

/** Cierra la sesión en el servidor. Devuelve false si no se pudo (la cookie sigue válida). */
export async function logout(): Promise<boolean> {
  const res = await send('/api/auth/logout', 'POST', {})
  return res !== null && res.ok
}

/** Elimina la cuenta y todos sus datos del servidor. Exige la contraseña. Devuelve el mensaje de error o null. */
export async function deleteAccount(password: string): Promise<string | null> {
  const res = await send('/api/auth/delete', 'POST', { password })
  if (!res) return NETWORK_ERROR
  if (res.status === 204) return null
  const data = (await res.json().catch(() => null)) as { error?: string } | null
  return data?.error ?? 'No se pudo eliminar la cuenta. Inténtalo de nuevo.'
}

/** ¿Hay sesión? `unreachable` = sin internet o servidor caído (no es lo mismo que "sin sesión"). */
export async function me(): Promise<MeOutcome> {
  const res = await send('/api/auth/me', 'GET')
  if (!res || res.status >= 500) return { kind: 'unreachable' }
  if (res.status === 401) return { kind: 'anonymous' }
  const data = (await res.json().catch(() => null)) as { user?: AuthUser } | null
  return data?.user ? { kind: 'user', user: data.user } : { kind: 'anonymous' }
}

type Result = { ok: true } | { ok: false; error: string }

async function simple(path: string, body: unknown, fallback: string): Promise<Result & { alreadyVerified?: boolean }> {
  const res = await send(path, 'POST', body)
  if (!res) return { ok: false, error: NETWORK_ERROR }
  const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; alreadyVerified?: boolean } | null
  if (res.ok && data?.ok) return { ok: true, alreadyVerified: data.alreadyVerified }
  return { ok: false, error: data?.error ?? fallback }
}

/** Pide el correo para restablecer la contraseña. El servidor responde igual exista o no la cuenta. */
export const requestPasswordReset = (email: string) => simple('/api/auth/forgot', { email }, 'No se pudo enviar el correo. Inténtalo de nuevo.')

export const resetPassword = (token: string, password: string) =>
  simple('/api/auth/reset', { token, password }, 'No se pudo cambiar la contraseña. Inténtalo de nuevo.')

/** `loginRequired`: hay que iniciar sesión con la cuenta de ese correo (el enlace no se gasta). */
export async function verifyEmail(token: string): Promise<Result & { loginRequired?: boolean }> {
  const res = await send('/api/auth/verify', 'POST', { token })
  if (!res) return { ok: false, error: NETWORK_ERROR }
  const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; code?: string } | null
  if (res.ok && data?.ok) return { ok: true }
  return {
    ok: false,
    error: data?.error ?? 'No se pudo verificar el correo. Inténtalo de nuevo.',
    loginRequired: data?.code === 'login_required',
  }
}

export const resendVerification = () => simple('/api/auth/resend-verification', {}, 'No se pudo enviar el correo. Inténtalo de nuevo.')

/** Cambia la contraseña de la sesión actual (exige la actual; cierra las demás sesiones). */
export const changePassword = (current: string, next: string) =>
  simple('/api/auth/change-password', { current, next }, 'No se pudo cambiar la contraseña. Inténtalo de nuevo.')
