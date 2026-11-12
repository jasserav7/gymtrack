// Enlaces de un solo uso por correo. El token es aleatorio (256 bits); en la base solo se guarda su SHA-256.
import { createHash, randomBytes } from 'node:crypto'
import type { Db } from './db.ts'

export type TokenPurpose = 'verify' | 'reset'

/** Validez de cada enlace, en segundos. */
export const TOKEN_TTL: Record<TokenPurpose, number> = { verify: 24 * 3600, reset: 30 * 60 }

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/** Crea un enlace nuevo; los anteriores del mismo tipo sin usar dejan de servir (solo vale el último correo). */
export async function createEmailToken(db: Db, userId: string, purpose: TokenPurpose, email: string): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  await db.query(`DELETE FROM email_tokens WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`, [userId, purpose])
  await db.query(
    `INSERT INTO email_tokens (token_hash, user_id, purpose, email, expires_at) VALUES ($1, $2, $3, $4, now() + ($5 || ' seconds')::interval)`,
    [sha256(token), userId, purpose, email, String(TOKEN_TTL[purpose])],
  )
  // Limpieza oportunista de enlaces vencidos o usados hace más de un día.
  await db.query(`DELETE FROM email_tokens WHERE expires_at < now() - interval '1 day' OR used_at < now() - interval '1 day'`)
  return token
}

export interface TokenInfo {
  userId: string
  /** Correo actual de la cuenta. */
  email: string
}

/** Mira si el token sirve (sin gastarlo). */
export async function peekEmailToken(db: Db, token: string, purpose: TokenPurpose): Promise<TokenInfo | null> {
  if (token.length < 20 || token.length > 100) return null
  const rows = await db.query<{ user_id: string; email: string }>(
    `SELECT t.user_id, u.email FROM email_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = $1 AND t.purpose = $2 AND t.used_at IS NULL AND t.expires_at > now() AND t.email = u.email`,
    [sha256(token), purpose],
  )
  return rows[0] ? { userId: rows[0].user_id, email: rows[0].email } : null
}

/** Gasta el token de forma atómica: dos peticiones a la vez no pueden usarlo las dos. */
export async function consumeEmailToken(db: Db, token: string, purpose: TokenPurpose): Promise<TokenInfo | null> {
  if (token.length < 20 || token.length > 100) return null
  const rows = await db.query<{ user_id: string; email: string }>(
    `UPDATE email_tokens t SET used_at = now() FROM users u
      WHERE u.id = t.user_id AND t.token_hash = $1 AND t.purpose = $2 AND t.used_at IS NULL AND t.expires_at > now() AND t.email = u.email
      RETURNING t.user_id, u.email`,
    [sha256(token), purpose],
  )
  return rows[0] ? { userId: rows[0].user_id, email: rows[0].email } : null
}
