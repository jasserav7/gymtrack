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

/**
 * Toma un turno del bucket de forma atómica: una sola sentencia incrementa el contador y devuelve el total.
 * Devuelve false si el bucket ya estaba lleno. El incremento se hace también al rechazar, para que una
 * ráfaga en paralelo no pueda leer un contador viejo y colarse entre la comprobación y el registro.
 */
export async function takeSlot(db: Db, bucket: string, max: number, windowSeconds: number, amount = 1): Promise<boolean> {
  const rows = await db.query<{ count: string }>(
    `INSERT INTO rate_counters (bucket, window_start, count)
     VALUES ($1, now(), $3::int)
     ON CONFLICT (bucket) DO UPDATE SET
       count = CASE
         WHEN rate_counters.window_start <= now() - ($2 || ' seconds')::interval THEN $3::int
         ELSE rate_counters.count + $3::int
       END,
       window_start = CASE
         WHEN rate_counters.window_start <= now() - ($2 || ' seconds')::interval THEN now()
         ELSE rate_counters.window_start
       END
     RETURNING count::text AS count`,
    [bucket, String(windowSeconds), amount],
  )
  // Limpieza oportunista de ventanas viejas (la más larga es de un día).
  await db.query(`DELETE FROM rate_counters WHERE window_start < now() - interval '2 days'`)
  return Number(rows[0]?.count ?? 1) <= max
}

/** Deja el bucket como recién creado (por ejemplo, tras un inicio de sesión correcto). */
export async function resetBucket(db: Db, bucket: string): Promise<void> {
  await db.query(`DELETE FROM rate_counters WHERE bucket = $1`, [bucket])
}

/**
 * Devuelve un turno tomado. Se usa cuando el intento resultó correcto: igual que antes,
 * un inicio de sesión bueno no debe gastar el cupo de la IP (solo cuentan los fallos).
 * Con `amount` negativo se carga de más (cuando lo gastado superó lo reservado).
 */
export async function refundSlot(db: Db, bucket: string, amount = 1): Promise<void> {
  await db.query(`UPDATE rate_counters SET count = GREATEST(count - $2::int, 0) WHERE bucket = $1`, [bucket, amount])
}

export interface SlotRequest {
  bucket: string
  max: number
  windowSeconds: number
}

/** Toma un turno de cada bucket, o de ninguno: si uno está lleno se devuelven los ya tomados. */
export async function takeSlots(db: Db, slots: SlotRequest[], amount = 1): Promise<boolean> {
  const taken: string[] = []
  for (const slot of slots) {
    if (!(await takeSlot(db, slot.bucket, slot.max, slot.windowSeconds, amount))) {
      // El rechazado también sumó: se devuelve para que el contador refleje solo lo concedido.
      for (const bucket of [...taken, slot.bucket]) await refundSlot(db, bucket, amount)
      return false
    }
    taken.push(slot.bucket)
  }
  return true
}
