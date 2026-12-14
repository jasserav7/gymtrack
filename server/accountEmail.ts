// Cuenta por correo: restablecer contraseña y verificar correo, con enlaces de un solo uso.
import { waitUntil } from '@vercel/functions'
import { consumeEmailToken, createEmailToken, peekEmailToken } from './emailTokens.ts'
import { resetPasswordMail, verifyEmailMail } from './emailTemplates.ts'
import { getDb, type Db } from './db.ts'
import { clientIp, crossSite, fail, json, readJson } from './http.ts'
import { sendMail } from './mailer.ts'
import { hashPassword, normalizeEmail, passwordError } from './passwords.ts'
import { hashKey, isLimited, recordAttempt, refundSlot, resetBucket, takeSlot, takeSlots, type SlotRequest } from './rateLimit.ts'
import { readCookie, SESSION_COOKIE, userForToken, type AuthUser } from './sessions.ts'

const HOUR = 3600
const FIFTEEN_MIN = 15 * 60
const FORGOT_PER_IP_PER_HOUR = 10
// Los topes diarios evitan que una sola persona agote el presupuesto de correo de todos.
const FORGOT_PER_IP_PER_DAY = 30
const FORGOT_PER_EMAIL_PER_HOUR = 3
const FORGOT_PER_EMAIL_PER_DAY = 5
const RESEND_PER_USER_PER_HOUR = 3
const BAD_LINKS_PER_IP = 20

// Brevo gratis permite ~300 correos/día. Se deja margen y se reserva una parte para restablecer contraseña:
// un pico de registros no debe dejar a nadie sin poder recuperar su cuenta.
const MAIL_GLOBAL_PER_DAY = 240
const MAIL_VERIFY_PER_DAY = 140
const MAIL_RESET_PER_DAY = 100
// Parte del cupo de restablecer queda apartada para cuentas ya verificadas.
const MAIL_RESET_UNVERIFIED_PER_DAY = 60
// El tope por dirección sobrevive a borrar la cuenta y volver a registrarla; el de IP frena a quien use muchas direcciones.
const VERIFY_PER_ADDRESS_PER_DAY = 5
const VERIFY_PER_IP_PER_DAY = 20
const DAY = 24 * 60 * 60

const TOO_MANY = 'Demasiados intentos. Espera un rato e inténtalo de nuevo.'
const MAIL_CAPPED = 'No podemos enviar más correos ahora. Inténtalo más tarde.'
const BAD_LINK = 'El enlace no es válido o ya caducó. Pide uno nuevo.'

/**
 * Base de los enlaces de los correos. En producción APP_URL es obligatoria: sin ella los enlaces se construirían con
 * el `Host` de la petición, que el cliente puede falsificar, y acabarían apuntando a un dominio ajeno (robo del enlace).
 * En desarrollo se usa el origen de la petición para poder probar desde el móvil.
 */
function appUrl(request: Request): string {
  const configured = process.env.APP_URL
  if (configured) return configured.replace(/\/$/, '')
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Falta APP_URL en producción: no se puede construir el enlace del correo.')
  }
  return new URL(request.url).origin
}

/** Manda el correo de verificación. Devuelve si se envió, si el tope global lo impidió o si Brevo falló. */
export type VerificationSend = 'sent' | 'capped' | 'failed'

const daily = (bucket: string, max: number): SlotRequest => ({ bucket, max, windowSeconds: DAY })

const verifySlots = (request: Request, email: string): SlotRequest[] => [
  daily(`verify-mail:address-day:${hashKey(email)}`, VERIFY_PER_ADDRESS_PER_DAY),
  daily(`verify-mail:ip-day:${hashKey(clientIp(request))}`, VERIFY_PER_IP_PER_DAY),
  daily('mail:global:day', MAIL_GLOBAL_PER_DAY),
  daily('mail:verify:day', MAIL_VERIFY_PER_DAY),
]

const resetSlots = (verified: boolean): SlotRequest[] => [
  daily('mail:global:day', MAIL_GLOBAL_PER_DAY),
  daily('mail:reset:day', MAIL_RESET_PER_DAY),
  ...(verified ? [] : [daily('mail:reset-unverified:day', MAIL_RESET_UNVERIFIED_PER_DAY)]),
]

/** Devuelve los turnos si el envío falló: un error de Brevo no debe gastar el presupuesto del día. */
async function refundMailSlots(db: Db, slots: SlotRequest[]): Promise<void> {
  for (const { bucket } of slots) await refundSlot(db, bucket)
}

export async function sendVerificationEmail(db: Db, request: Request, user: Pick<AuthUser, 'id' | 'email'>): Promise<VerificationSend> {
  const slots = verifySlots(request, user.email)
  if (!(await takeSlots(db, slots))) return 'capped'
  const token = await createEmailToken(db, user.id, 'verify', user.email)
  const sent = await sendMail({ to: user.email, ...verifyEmailMail(`${appUrl(request)}/verificar?token=${token}`) })
  if (!sent) await refundMailSlots(db, slots)
  return sent ? 'sent' : 'failed'
}

/** Mantiene viva la función hasta que termine una tarea lanzada después de responder. */
export type Defer = (task: Promise<unknown>) => void

/** Busca la cuenta y, si existe, le manda el enlace. */
async function sendResetLink(db: Db, request: Request, email: string): Promise<void> {
  const rows = await db.query<{ id: string; verified: boolean }>(
    `SELECT id, email_verified_at IS NOT NULL AS verified FROM users WHERE email = $1`,
    [email],
  )
  const user = rows[0]
  if (!user) return
  const slots = resetSlots(user.verified)
  if (!(await takeSlots(db, slots))) return
  const token = await createEmailToken(db, user.id, 'reset', email)
  const sent = await sendMail({ to: email, ...resetPasswordMail(`${appUrl(request)}/restablecer?token=${token}`) })
  if (!sent) await refundMailSlots(db, slots)
}

/**
 * POST /api/auth/forgot {email}. Responde siempre igual exista o no la cuenta (no revela quién está registrado)
 * y limita cuántos correos se pueden pedir por IP y por dirección. La búsqueda y el envío ocurren después de
 * responder: así el tiempo de respuesta tampoco delata si el correo está registrado.
 */
export async function handleForgotPassword(request: Request, defer: Defer = waitUntil): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const body = await readJson(request)
  if (!body) return fail(400, 'Datos no válidos.')
  const email = normalizeEmail(body.email)
  if (!email) return fail(400, 'Escribe un correo válido.')

  // Cada turno se toma de forma atómica: una ráfaga en paralelo no puede colarse.
  const ip = hashKey(clientIp(request))
  if (!(await takeSlot(db, `forgot:ip:${ip}`, FORGOT_PER_IP_PER_HOUR, HOUR)) || !(await takeSlot(db, `forgot:ip-day:${ip}`, FORGOT_PER_IP_PER_DAY, DAY))) {
    return fail(429, TOO_MANY, { 'Retry-After': String(HOUR) })
  }

  const generic = json({ ok: true })
  // Pasado el límite por dirección se calla: así nadie puede llenar de correos la bandeja de otra persona.
  const address = hashKey(email)
  if (!(await takeSlot(db, `forgot:email:${address}`, FORGOT_PER_EMAIL_PER_HOUR, HOUR))) return generic
  if (!(await takeSlot(db, `forgot:email-day:${address}`, FORGOT_PER_EMAIL_PER_DAY, DAY))) return generic

  defer(sendResetLink(db, request, email).catch((error) => console.error('No se pudo enviar el enlace de recuperación:', error)))
  return generic
}

/** POST /api/auth/reset {token, password}: pone la contraseña nueva y cierra todas las sesiones de la cuenta. */
export async function handleResetPassword(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const body = await readJson(request)
  if (!body || typeof body.token !== 'string') return fail(400, 'Datos no válidos.')

  const ipBucket = `badlink:ip:${hashKey(clientIp(request))}`
  if (await isLimited(db, ipBucket, BAD_LINKS_PER_IP, FIFTEEN_MIN)) return fail(429, TOO_MANY, { 'Retry-After': String(FIFTEEN_MIN) })

  // Primero se comprueba el enlace y la contraseña sin gastarlo: una clave floja no obliga a pedir otro correo.
  const info = await peekEmailToken(db, body.token, 'reset')
  if (!info) {
    await recordAttempt(db, ipBucket)
    return fail(400, BAD_LINK)
  }
  const problem = passwordError(body.password, info.email)
  if (problem) return fail(400, problem)

  const used = await consumeEmailToken(db, body.token, 'reset')
  if (!used) {
    await recordAttempt(db, ipBucket)
    return fail(400, BAD_LINK)
  }
  const passwordHash = await hashPassword(body.password as string)
  // Recibir el correo demuestra que la dirección es suya. Pero si la cuenta nunca se verificó, pudo crearse con el
  // correo de otra persona para llenarle la cuenta: los datos del servidor se descartan antes de darla por verificada.
  const [account] = await db.query<{ unverified: boolean }>(
    `SELECT email_verified_at IS NULL AS unverified FROM users WHERE id = $1`,
    [used.userId],
  )
  if (account?.unverified) await db.query(`DELETE FROM records WHERE user_id = $1`, [used.userId])
  // La versión sube en el mismo UPDATE, así un login que empezó con la clave vieja no podrá crear una sesión válida.
  await db.query(
    `UPDATE users SET password_hash = $1, email_verified_at = COALESCE(email_verified_at, now()), credential_version = credential_version + 1 WHERE id = $2`,
    [passwordHash, used.userId],
  )
  // Quien tuviera la sesión abierta (por ejemplo un ladrón de la clave vieja) queda fuera, y se levanta el bloqueo por intentos.
  await db.query(`DELETE FROM sessions WHERE user_id = $1`, [used.userId])
  await db.query(`DELETE FROM email_tokens WHERE user_id = $1 AND purpose = 'reset'`, [used.userId])
  await resetBucket(db, `login:email:${hashKey(used.email)}`)
  await resetBucket(db, `login:pair:${hashKey(`${used.email}|${clientIp(request)}`)}`)
  await resetBucket(db, `password:user:${used.userId}`)
  return json({ ok: true })
}

/**
 * POST /api/auth/verify {token}: marca el correo como verificado. Exige la sesión de esa misma cuenta: así, abrir el
 * enlace de una cuenta que otra persona creó con tu correo no la activa. Sin sesión el enlace no se gasta.
 */
export async function handleVerifyEmail(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const body = await readJson(request)
  if (!body || typeof body.token !== 'string') return fail(400, 'Datos no válidos.')

  const ipBucket = `badlink:ip:${hashKey(clientIp(request))}`
  if (await isLimited(db, ipBucket, BAD_LINKS_PER_IP, FIFTEEN_MIN)) return fail(429, TOO_MANY, { 'Retry-After': String(FIFTEEN_MIN) })

  const info = await peekEmailToken(db, body.token, 'verify')
  if (!info) {
    await recordAttempt(db, ipBucket)
    return fail(400, BAD_LINK)
  }
  const user = await userForToken(db, readCookie(request, SESSION_COOKIE))
  if (user?.id !== info.userId) {
    return json({ error: 'Inicia sesión con la cuenta de ese correo para confirmarlo.', code: 'login_required' }, 401)
  }

  const used = await consumeEmailToken(db, body.token, 'verify')
  if (!used) {
    await recordAttempt(db, ipBucket)
    return fail(400, BAD_LINK)
  }
  await db.query(`UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1`, [used.userId])
  return json({ ok: true })
}

/** POST /api/auth/resend-verification: con sesión, reenvía el correo de verificación (máx. 3 por hora). */
export async function handleResendVerification(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const user = await userForToken(db, readCookie(request, SESSION_COOKIE))
  if (!user) return fail(401, 'No has iniciado sesión.')
  if (user.emailVerified) return json({ ok: true, alreadyVerified: true })

  if (!(await takeSlot(db, `verify-mail:user:${user.id}`, RESEND_PER_USER_PER_HOUR, HOUR))) {
    return fail(429, 'Ya enviamos varios correos. Revisa tu bandeja (y spam) o espera un rato.', { 'Retry-After': String(HOUR) })
  }
  const result = await sendVerificationEmail(db, request, user)
  if (result === 'capped') return fail(429, MAIL_CAPPED, { 'Retry-After': String(HOUR) })
  if (result === 'failed') return fail(502, 'No pudimos enviar el correo ahora. Inténtalo en unos minutos.')
  return json({ ok: true })
}
