// Cuenta por correo: restablecer contraseña y verificar correo, con enlaces de un solo uso.
import { consumeEmailToken, createEmailToken, peekEmailToken } from './emailTokens.ts'
import { resetPasswordMail, verifyEmailMail } from './emailTemplates.ts'
import { getDb, type Db } from './db.ts'
import { clientIp, crossSite, fail, json, readJson } from './http.ts'
import { sendMail } from './mailer.ts'
import { hashPassword, normalizeEmail, passwordError } from './passwords.ts'
import { hashKey, isLimited, recordAttempt, resetBucket } from './rateLimit.ts'
import { readCookie, SESSION_COOKIE, userForToken, type AuthUser } from './sessions.ts'

const HOUR = 3600
const FIFTEEN_MIN = 15 * 60
const FORGOT_PER_IP_PER_HOUR = 10
const FORGOT_PER_EMAIL_PER_HOUR = 3
const RESEND_PER_USER_PER_HOUR = 3
const BAD_LINKS_PER_IP = 20

const TOO_MANY = 'Demasiados intentos. Espera un rato e inténtalo de nuevo.'
const BAD_LINK = 'El enlace no es válido o ya caducó. Pide uno nuevo.'

/** Base de los enlaces: APP_URL si está definida (producción); si no, el origen de la petición (desarrollo). */
function appUrl(request: Request): string {
  return (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, '')
}

/** Manda el correo de verificación. Devuelve false si no se pudo enviar. */
export async function sendVerificationEmail(db: Db, request: Request, user: Pick<AuthUser, 'id' | 'email'>): Promise<boolean> {
  const token = await createEmailToken(db, user.id, 'verify', user.email)
  return sendMail({ to: user.email, ...verifyEmailMail(`${appUrl(request)}/verificar?token=${token}`) })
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
  const token = await createEmailToken(db, user.id, 'reset', email)
  await sendMail({ to: email, ...resetPasswordMail(`${appUrl(request)}/restablecer?token=${token}`) })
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
  // Recibir el correo demuestra que la dirección es suya: queda verificada. La versión sube en el mismo UPDATE,
  // así un login que empezó con la clave vieja no podrá crear una sesión válida.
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
  if (!(await sendVerificationEmail(db, request, user))) return fail(502, 'No pudimos enviar el correo ahora. Inténtalo en unos minutos.')
  return json({ ok: true })
}
