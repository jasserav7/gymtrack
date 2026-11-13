// Cuenta por correo: restablecer contraseña y verificar correo, con enlaces de un solo uso.
import { consumeEmailToken, createEmailToken, peekEmailToken } from './emailTokens.ts'
import { resetPasswordMail, verifyEmailMail } from './emailTemplates.ts'
import { getDb, type Db } from './db.ts'
import { clientIp, crossSite, fail, json, readJson } from './http.ts'
import { sendMail } from './mailer.ts'
import { hashPassword, normalizeEmail, passwordError } from './passwords.ts'
import { hashKey, isLimited, recordAttempt, refundSlot, resetBucket, takeSlot } from './rateLimit.ts'
import { readCookie, SESSION_COOKIE, userForToken, type AuthUser } from './sessions.ts'

const HOUR = 3600
const FIFTEEN_MIN = 15 * 60
const FORGOT_PER_IP_PER_HOUR = 10
const FORGOT_PER_EMAIL_PER_HOUR = 3
const RESEND_PER_USER_PER_HOUR = 3
const BAD_LINKS_PER_IP = 20

// Brevo gratis permite ~300 correos/día. Se deja margen y se reserva una parte para restablecer contraseña:
// un pico de registros no debe dejar a nadie sin poder recuperar su cuenta.
const MAIL_GLOBAL_PER_DAY = 240
const MAIL_VERIFY_PER_DAY = 140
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

async function takeMailSlot(db: Db, kind: 'verify' | 'reset'): Promise<boolean> {
  if (!(await takeSlot(db, 'mail:global:day', MAIL_GLOBAL_PER_DAY, DAY))) return false
  if (kind === 'verify' && !(await takeSlot(db, 'mail:verify:day', MAIL_VERIFY_PER_DAY, DAY))) {
    await refundSlot(db, 'mail:global:day')
    return false
  }
  return true
}

/** Devuelve el turno si el envío falló: un error de Brevo no debe gastar el presupuesto del día. */
async function refundMailSlot(db: Db, kind: 'verify' | 'reset'): Promise<void> {
  await refundSlot(db, 'mail:global:day')
  if (kind === 'verify') await refundSlot(db, 'mail:verify:day')
}

export async function sendVerificationEmail(db: Db, request: Request, user: Pick<AuthUser, 'id' | 'email'>): Promise<VerificationSend> {
  if (!(await takeMailSlot(db, 'verify'))) return 'capped'
  const token = await createEmailToken(db, user.id, 'verify', user.email)
  const sent = await sendMail({ to: user.email, ...verifyEmailMail(`${appUrl(request)}/verificar?token=${token}`) })
  if (!sent) await refundMailSlot(db, 'verify')
  return sent ? 'sent' : 'failed'
}

/**
 * POST /api/auth/forgot {email}. Responde siempre igual exista o no la cuenta (no revela quién está registrado)
 * y limita cuántos correos se pueden pedir por IP y por dirección.
 */
export async function handleForgotPassword(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const body = await readJson(request)
  if (!body) return fail(400, 'Datos no válidos.')
  const email = normalizeEmail(body.email)
  if (!email) return fail(400, 'Escribe un correo válido.')

  const ipBucket = `forgot:ip:${hashKey(clientIp(request))}`
  const emailBucket = `forgot:email:${hashKey(email)}`
  if (await isLimited(db, ipBucket, FORGOT_PER_IP_PER_HOUR, HOUR)) return fail(429, TOO_MANY, { 'Retry-After': String(HOUR) })
  await recordAttempt(db, ipBucket)

  const generic = json({ ok: true })
  // Pasado el límite por dirección se calla: así nadie puede llenar de correos la bandeja de otra persona.
  if (await isLimited(db, emailBucket, FORGOT_PER_EMAIL_PER_HOUR, HOUR)) return generic
  await recordAttempt(db, emailBucket)

  const rows = await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email])
  const user = rows[0]
  if (!user) return generic
  if (!(await takeMailSlot(db, 'reset'))) return generic
  const token = await createEmailToken(db, user.id, 'reset', email)
  const sent = await sendMail({ to: email, ...resetPasswordMail(`${appUrl(request)}/restablecer?token=${token}`) })
  if (!sent) await refundMailSlot(db, 'reset')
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
  return json({ ok: true })
}

/** POST /api/auth/verify {token}: marca el correo como verificado. No exige sesión (se abre desde el correo, quizá en otro navegador). */
export async function handleVerifyEmail(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const body = await readJson(request)
  if (!body || typeof body.token !== 'string') return fail(400, 'Datos no válidos.')

  const ipBucket = `badlink:ip:${hashKey(clientIp(request))}`
  if (await isLimited(db, ipBucket, BAD_LINKS_PER_IP, FIFTEEN_MIN)) return fail(429, TOO_MANY, { 'Retry-After': String(FIFTEEN_MIN) })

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

  const bucket = `verify-mail:user:${user.id}`
  if (await isLimited(db, bucket, RESEND_PER_USER_PER_HOUR, HOUR)) return fail(429, 'Ya enviamos varios correos. Revisa tu bandeja (y spam) o espera un rato.', { 'Retry-After': String(HOUR) })
  await recordAttempt(db, bucket)
  const result = await sendVerificationEmail(db, request, user)
  if (result === 'capped') return fail(429, MAIL_CAPPED, { 'Retry-After': String(HOUR) })
  if (result === 'failed') return fail(502, 'No pudimos enviar el correo ahora. Inténtalo en unos minutos.')
  return json({ ok: true })
}
