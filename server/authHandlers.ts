// Endpoints de cuenta: registro, inicio y cierre de sesión, y "quién soy".
import { sendVerificationEmail } from './accountEmail.ts'
import { getDb } from './db.ts'
import { clientIp, crossSite, fail, json, noContent, readJson } from './http.ts'
import { hashPassword, normalizeEmail, passwordError, verifyDummy, verifyPassword } from './passwords.ts'
import { hashKey, refundSlot, resetBucket, takeSlot } from './rateLimit.ts'
import { clearedSessionCookie, createSession, deleteOtherSessions, deleteSession, readCookie, refreshSessionVersion, SESSION_COOKIE, sessionCookie, userForToken } from './sessions.ts'

const FIFTEEN_MIN = 15 * 60
// Los fallos se cuentan por correo + IP: quien conozca tu correo no puede dejarte fuera desde su conexión.
// El tope por correo (desde cualquier IP) frena a quien reparta los intentos entre muchas direcciones.
const LOGIN_FAILS_PER_EMAIL_AND_IP = 5
const LOGIN_FAILS_PER_EMAIL = 30
const LOGIN_FAILS_PER_IP = 20
/** Comprobaciones de contraseña con sesión iniciada (cambiarla o eliminar la cuenta). */
const PASSWORD_CHECKS_PER_USER = 5
const REGISTERS_PER_IP_PER_HOUR = 10

const TOO_MANY = 'Demasiados intentos. Espera unos 15 minutos e inténtalo de nuevo.'

export async function handleRegister(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()

  const body = await readJson(request)
  if (!body) return fail(400, 'Datos no válidos.')
  const email = normalizeEmail(body.email)
  if (!email) return fail(400, 'Escribe un correo válido.')
  const problem = passwordError(body.password, email)
  if (problem) return fail(400, problem)

  const ipBucket = `register:ip:${hashKey(clientIp(request))}`
  if (!(await takeSlot(db, ipBucket, REGISTERS_PER_IP_PER_HOUR, 3600))) return fail(429, TOO_MANY, { 'Retry-After': '3600' })

  const passwordHash = await hashPassword(body.password as string)
  const rows = await db.query<{ id: string; credential_version: number }>(
    `INSERT INTO users (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id, credential_version`,
    [email, passwordHash],
  )
  const user = rows[0]
  if (!user) return fail(409, 'Ya existe una cuenta con ese correo. Prueba a iniciar sesión.')

  // Si el correo falla, el registro igual se completa: desde Ajustes se puede reenviar.
  await sendVerificationEmail(db, request, { id: user.id, email })
  const token = await createSession(db, user.id, user.credential_version)
  if (!token) return fail(500, 'No se pudo iniciar la sesión. Inténtalo de nuevo.')
  return json({ user: { id: user.id, email, emailVerified: false } }, 201, [sessionCookie(token, request)])
}

export async function handleLogin(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()

  const body = await readJson(request)
  if (!body) return fail(400, 'Datos no válidos.')
  const email = normalizeEmail(body.email)
  const password = typeof body.password === 'string' ? body.password : ''
  if (!email || password.length === 0 || password.length > 1024) return fail(400, 'Escribe tu correo y tu contraseña.')

  const ip = clientIp(request)
  const emailBucket = `login:email:${hashKey(email)}`
  const pairBucket = `login:pair:${hashKey(`${email}|${ip}`)}`
  const ipBucket = `login:ip:${hashKey(ip)}`
  // Se toma el turno antes de mirar la contraseña: ni con la correcta se entra pasado el límite,
  // y una ráfaga en paralelo no puede superar el cupo (cada intento cuenta, falle o no).
  // En este orden y cortando al primer «no»: una IP ya bloqueada no sigue llenando el tope del correo.
  const allowed =
    (await takeSlot(db, ipBucket, LOGIN_FAILS_PER_IP, FIFTEEN_MIN)) &&
    (await takeSlot(db, pairBucket, LOGIN_FAILS_PER_EMAIL_AND_IP, FIFTEEN_MIN)) &&
    (await takeSlot(db, emailBucket, LOGIN_FAILS_PER_EMAIL, FIFTEEN_MIN))
  if (!allowed) return fail(429, TOO_MANY, { 'Retry-After': String(FIFTEEN_MIN) })

  const rows = await db.query<{ id: string; email: string; password_hash: string; verified: boolean; credential_version: number }>(
    `SELECT id, email, password_hash, email_verified_at IS NOT NULL AS verified, credential_version FROM users WHERE email = $1`,
    [email],
  )
  const user = rows[0]
  const ok = user ? await verifyPassword(user.password_hash, password) : (await verifyDummy(password), false)
  if (!user || !ok) {
    // Mismo mensaje exista o no el correo: no se puede averiguar qué cuentas hay.
    return fail(401, 'Correo o contraseña incorrectos.')
  }

  // Si la contraseña cambió mientras se verificaba (reset o cambio desde otro dispositivo), la sesión no se crea.
  const token = await createSession(db, user.id, user.credential_version)
  if (!token) return fail(401, 'Correo o contraseña incorrectos.')
  await resetBucket(db, pairBucket)
  // El intento correcto no gasta los cupos por correo ni por IP (solo cuentan los fallos).
  await refundSlot(db, emailBucket)
  await refundSlot(db, ipBucket)
  return json({ user: { id: user.id, email: user.email, emailVerified: user.verified } }, 200, [sessionCookie(token, request)])
}

export async function handleLogout(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  await deleteSession(getDb(), readCookie(request, SESSION_COOKIE))
  return noContent([clearedSessionCookie(request)])
}

/**
 * Eliminar la cuenta: exige la contraseña (una sesión robada no basta) y borra al usuario;
 * sus sesiones y todos sus datos sincronizados se borran en cascada.
 */
export async function handleDeleteAccount(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const user = await userForToken(db, readCookie(request, SESSION_COOKIE))
  if (!user) return fail(401, 'No has iniciado sesión.')

  const body = await readJson(request)
  const password = body && typeof body.password === 'string' ? body.password : ''
  if (password.length === 0 || password.length > 1024) return fail(400, 'Escribe tu contraseña para confirmar.')

  // Límite de intentos propio de la cuenta: la contraseña no se puede adivinar desde aquí, y los fallos
  // de inicio de sesión de terceros no bloquean a quien ya está dentro.
  const userBucket = `password:user:${user.id}`
  if (!(await takeSlot(db, userBucket, PASSWORD_CHECKS_PER_USER, FIFTEEN_MIN))) return fail(429, TOO_MANY, { 'Retry-After': String(FIFTEEN_MIN) })

  const rows = await db.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = $1`, [user.id])
  if (!rows[0] || !(await verifyPassword(rows[0].password_hash, password))) return fail(401, 'La contraseña no es correcta.')

  await db.query(`DELETE FROM users WHERE id = $1`, [user.id])
  await resetBucket(db, userBucket)
  return noContent([clearedSessionCookie(request)])
}

/**
 * Cambiar la contraseña estando dentro: exige la actual (una sesión robada no basta), usa el mismo límite de intentos
 * que el inicio de sesión y cierra las demás sesiones de la cuenta (esta se conserva).
 */
export async function handleChangePassword(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const token = readCookie(request, SESSION_COOKIE)
  const user = await userForToken(db, token)
  if (!user) return fail(401, 'No has iniciado sesión.')

  const body = await readJson(request)
  const current = body && typeof body.current === 'string' ? body.current : ''
  if (current.length === 0 || current.length > 1024) return fail(400, 'Escribe tu contraseña actual.')
  const next = body?.next
  const problem = passwordError(next, user.email)
  if (problem) return fail(400, problem)
  if (next === current) return fail(400, 'La contraseña nueva debe ser distinta de la actual.')

  const userBucket = `password:user:${user.id}`
  if (!(await takeSlot(db, userBucket, PASSWORD_CHECKS_PER_USER, FIFTEEN_MIN))) return fail(429, TOO_MANY, { 'Retry-After': String(FIFTEEN_MIN) })

  const rows = await db.query<{ password_hash: string; credential_version: number }>(
    `SELECT password_hash, credential_version FROM users WHERE id = $1`,
    [user.id],
  )
  if (!rows[0] || !(await verifyPassword(rows[0].password_hash, current))) return fail(401, 'La contraseña actual no es correcta.')

  // La versión sube en el mismo UPDATE que la contraseña: cualquier login en curso con la clave vieja no creará sesión.
  // Y solo se escribe si sigue siendo la versión verificada: un restablecimiento hecho entretanto no se pisa.
  const updated = await db.query(
    `UPDATE users SET password_hash = $1, credential_version = credential_version + 1
     WHERE id = $2 AND credential_version = $3 RETURNING id`,
    [await hashPassword(next as string), user.id, rows[0].credential_version],
  )
  if (!updated[0]) return fail(409, 'Tu contraseña cambió mientras tanto. Vuelve a iniciar sesión.')
  await deleteOtherSessions(db, user.id, token)
  // Esta sesión se conserva: se alinea con la versión nueva.
  await refreshSessionVersion(db, user.id, token)
  await db.query(`DELETE FROM email_tokens WHERE user_id = $1 AND purpose = 'reset'`, [user.id])
  await resetBucket(db, userBucket)
  return json({ ok: true })
}

export async function handleMe(request: Request): Promise<Response> {
  const user = await userForToken(getDb(), readCookie(request, SESSION_COOKIE))
  if (!user) return fail(401, 'No has iniciado sesión.')
  return json({ user })
}
