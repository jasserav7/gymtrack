// Todas las rutas /api/auth/* en UNA sola función (el plan Hobby de Vercel admite como máximo 12 funciones).
// Las rutas públicas no cambian: /api/auth/login, /api/auth/me, etc.
import { handleForgotPassword, handleResendVerification, handleResetPassword, handleVerifyEmail } from '../../server/accountEmail.ts'
import { handleChangePassword, handleDeleteAccount, handleLogin, handleLogout, handleMe, handleRegister } from '../../server/authHandlers.ts'
import { fail, safe } from '../../server/http.ts'

type Handler = (request: Request) => Promise<Response>

const ROUTES: Record<string, { method: 'GET' | 'POST'; handler: Handler }> = {
  'change-password': { method: 'POST', handler: handleChangePassword },
  delete: { method: 'POST', handler: handleDeleteAccount },
  forgot: { method: 'POST', handler: handleForgotPassword },
  login: { method: 'POST', handler: handleLogin },
  logout: { method: 'POST', handler: handleLogout },
  me: { method: 'GET', handler: handleMe },
  register: { method: 'POST', handler: handleRegister },
  'resend-verification': { method: 'POST', handler: handleResendVerification },
  reset: { method: 'POST', handler: handleResetPassword },
  verify: { method: 'POST', handler: handleVerifyEmail },
}

function dispatch(method: 'GET' | 'POST'): Handler {
  return safe(async (request) => {
    const action = new URL(request.url).pathname.replace(/\/$/, '').split('/').pop() ?? ''
    const route = Object.hasOwn(ROUTES, action) ? ROUTES[action] : undefined
    if (!route) return fail(404, 'No encontrado.')
    if (route.method !== method) return fail(405, 'Método no permitido.')
    return route.handler(request)
  })
}

export const GET = dispatch('GET')
export const POST = dispatch('POST')
