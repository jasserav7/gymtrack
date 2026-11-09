// Límite de frecuencia con la propia base de datos (las funciones serverless no comparten memoria).
import { createHash } from 'node:crypto'
import type { Db } from './db.ts'

export const hashKey = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32)

/** ¿Ya se llegó al máximo de eventos en la ventana? */
export async function isLimited(db: Db, bucket: string, max: number, windowSeconds: number): Promise<boolean> {
  const rows = await db.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM auth_attempts WHERE bucket = $1 AND created_at > now() - ($2 || ' seconds')::interval`,
    [bucket, String(windowSeconds)],
  )
  return Number(rows[0]?.n ?? 0) >= max
}

export async function recordAttempt(db: Db, bucket: string): Promise<void> {
  await db.query(`INSERT INTO auth_attempts (bucket) VALUES ($1)`, [bucket])
  await db.query(`DELETE FROM auth_attempts WHERE created_at < now() - interval '1 day'`)
}

export async function clearAttempts(db: Db, bucket: string): Promise<void> {
  await db.query(`DELETE FROM auth_attempts WHERE bucket = $1`, [bucket])
}
