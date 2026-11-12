// Sesiones: token aleatorio de 256 bits en una cookie httpOnly; en la base solo se guarda su hash SHA-256.
import { createHash, randomBytes } from 'node:crypto'
import type { Db } from './db.ts'

export const SESSION_COOKIE = 'gt_session'
export const SESSION_DAYS = 30

export interface AuthUser {
  id: string
  email: string
  emailVerified: boolean
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/**
 * Crea una sesión solo si la contraseña sigue siendo la misma con la que se verificó (`credentialVersion`).
 * Así, un login que empezó antes de un restablecimiento o cambio de contraseña no puede crear una sesión válida.
 * Devuelve null si la versión cambió entretanto.
 */
export async function createSession(db: Db, userId: string, credentialVersion: number): Promise<string | null> {
  const token = randomBytes(32).toString('base64url')
  const rows = await db.query<{ token_hash: string }>(
    `INSERT INTO sessions (token_hash, user_id, credential_version, expires_at)
     SELECT $1, u.id, u.credential_version, now() + ($3 || ' days')::interval
     FROM users u
     WHERE u.id = $2 AND u.credential_version = $4
     RETURNING token_hash`,
    [sha256(token), userId, String(SESSION_DAYS), credentialVersion],
  )
  if (!rows[0]) return null
  // Limpieza oportunista de sesiones vencidas.
  await db.query(`DELETE FROM sessions WHERE expires_at < now()`)
  return token
}

export async function userForToken(db: Db, token: string | undefined): Promise<AuthUser | null> {
  if (!token) return null
  const rows = await db.query<{ id: string; email: string; verified: boolean }>(
    `SELECT u.id, u.email, u.email_verified_at IS NOT NULL AS verified
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND s.credential_version = u.credential_version`,
    [sha256(token)],
  )
  return rows[0] ? { id: rows[0].id, email: rows[0].email, emailVerified: rows[0].verified } : null
}

/** Alinea la sesión actual con la versión nueva tras cambiar la contraseña (esa sesión se conserva). */
export async function refreshSessionVersion(db: Db, userId: string, token: string | undefined): Promise<void> {
  if (!token) return
  await db.query(
    `UPDATE sessions s SET credential_version = u.credential_version FROM users u WHERE u.id = $1 AND s.user_id = $1 AND s.token_hash = $2`,
    [userId, sha256(token)],
  )
}

export async function deleteSession(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)])
}

/** Cierra todas las sesiones de la cuenta salvo la actual (por ejemplo tras cambiar la contraseña). */
export async function deleteOtherSessions(db: Db, userId: string, currentToken: string | undefined): Promise<void> {
  await db.query(`DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2`, [userId, currentToken ? sha256(currentToken) : ''])
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie')
  if (!header) return undefined
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return undefined
}

/** Cookie de sesión: no legible por JavaScript, solo por HTTPS, y no se envía desde otros sitios. */
export function sessionCookie(token: string, request: Request): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`
}

export function clearedSessionCookie(request: Request): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`
}
