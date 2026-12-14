// Sincronización: el dispositivo envía sus cambios y recibe los del servidor, en una sola petición.
// Regla de conflicto: gana el cambio con `updatedAt` más reciente (por registro).
import { PK_OF, SYNC_LIMITS, SYNC_TABLE_NAMES, type SyncChange, type SyncResponse } from '../src/sync/protocol.ts'
import { getDb, type Db } from './db.ts'
import { crossSite, fail, json, readJson } from './http.ts'
import { takeSlot } from './rateLimit.ts'
import { readCookie, SESSION_COOKIE, userForToken } from './sessions.ts'

/** Muy por encima de lo que pide una primera sincronización completa (unas 140 peticiones). */
export const SYNC_REQUESTS_PER_MINUTE = 300
/** Tres veces la cuota de la cuenta. Acota además cuánto se puede rebasar la cuota con peticiones en paralelo. */
export const SYNC_UPLOAD_BYTES_PER_HOUR = 3 * SYNC_LIMITS.maxBytesPerUser
const SLOW_DOWN = 'Demasiadas sincronizaciones seguidas. Se reintentará en un momento.'

const QUOTA_EXCEEDED = 'Has alcanzado el límite de almacenamiento de tu cuenta. Borra datos para poder seguir sincronizando.'

/**
 * ¿Hay algún carácter nulo (U+0000) en los datos? Postgres no admite nulos en texto/jsonb, y el separador de la
 * clave de deduplicación es `\u0000`: se rechaza antes de tocar la base para no romper nada.
 */
function hasNul(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('\u0000')
  if (Array.isArray(value)) return value.some(hasNul)
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.includes('\u0000') || hasNul(v)) return true
    }
  }
  return false
}

/** Valida los cambios recibidos; devuelve el motivo del primer error o null. */
function validateChanges(raw: unknown, now: number): { changes: SyncChange[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: 'Cambios no válidos.' }
  if (raw.length > SYNC_LIMITS.maxChanges) return { error: `Demasiados cambios a la vez (máximo ${SYNC_LIMITS.maxChanges}).` }

  // Si el mismo registro viene dos veces, se queda el más reciente (Postgres no admite filas repetidas en un mismo INSERT).
  const byKey = new Map<string, SyncChange>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') return { error: 'Cambio no válido.' }
    const { tbl, id, data, updatedAt } = item as Record<string, unknown>
    if (typeof tbl !== 'string' || !SYNC_TABLE_NAMES.includes(tbl)) return { error: 'Tabla no válida.' }
    if (typeof id !== 'string' || id.length === 0 || id.length > 200 || id.includes('\u0000')) return { error: 'Identificador no válido.' }
    if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt < 0) return { error: 'Fecha de cambio no válida.' }
    if (data !== null) {
      if (typeof data !== 'object' || Array.isArray(data)) return { error: 'Datos no válidos.' }
      if (hasNul(data)) return { error: 'Datos no válidos.' }
      if (JSON.stringify(data).length > SYNC_LIMITS.maxRecordBytes) return { error: 'Un registro es demasiado grande.' }
      // El identificador del registro debe coincidir con el de sus datos: no se puede escribir en otra fila.
      if ((data as Record<string, unknown>)[PK_OF[tbl]!] !== id) return { error: 'Los datos no coinciden con su identificador.' }
    }
    const change: SyncChange = {
      tbl,
      id,
      data: data as Record<string, unknown> | null,
      // Un reloj adelantado no puede imponerse para siempre: se limita a «ahora + margen».
      updatedAt: Math.min(Math.floor(updatedAt), now + SYNC_LIMITS.maxClockSkewMs),
    }
    const key = `${tbl}\u0000${id}`
    const previous = byKey.get(key)
    if (!previous || previous.updatedAt <= change.updatedAt) byKey.set(key, change)
  }
  return { changes: [...byKey.values()] }
}

async function applyChanges(db: Db, userId: string, changes: SyncChange[]): Promise<void> {
  if (changes.length === 0) return
  await db.query(
    `INSERT INTO records (user_id, tbl, id, data, updated_at, updated_server_at, seq)
     SELECT $1::uuid, c.tbl, c.id, c.data, c.updated_at, now(), nextval('records_seq')
     FROM jsonb_to_recordset($2::jsonb) AS c(tbl text, id text, data jsonb, updated_at bigint)
     ON CONFLICT (user_id, tbl, id) DO UPDATE
       SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at, updated_server_at = now(), seq = EXCLUDED.seq
       WHERE records.updated_at <= EXCLUDED.updated_at`,
    [userId, JSON.stringify(changes.map((c) => ({ tbl: c.tbl, id: c.id, data: c.data, updated_at: c.updatedAt })))],
  )
}

async function pull(db: Db, userId: string, cursor: number): Promise<SyncResponse> {
  const rows = await db.query<{ tbl: string; id: string; data: Record<string, unknown> | null; updated_at: string; seq: string }>(
    `SELECT tbl, id, data, updated_at::text AS updated_at, seq::text AS seq
     FROM records WHERE user_id = $1 AND seq > $2 ORDER BY records.seq LIMIT $3`,
    [userId, cursor, SYNC_LIMITS.pageSize + 1],
  )
  const hasMore = rows.length > SYNC_LIMITS.pageSize
  const page = hasMore ? rows.slice(0, SYNC_LIMITS.pageSize) : rows
  return {
    changes: page.map((r) => ({ tbl: r.tbl, id: r.id, data: r.data, updatedAt: Number(r.updated_at) })),
    cursor: page.length ? Number(page[page.length - 1]!.seq) : cursor,
    hasMore,
  }
}

// Lápidas viejas: ya no hacen falta para propagar el borrado a otros dispositivos.
// Se mide con la hora del servidor, no con `updated_at` (que es el reloj del dispositivo).
async function purgeOldTombstones(db: Db): Promise<void> {
  await db.query(
    `DELETE FROM records
     WHERE data IS NULL
       AND updated_server_at < now() - ($1 || ' days')::interval`,
    [String(SYNC_LIMITS.tombstoneRetentionDays)],
  )
}

const utf8 = new TextEncoder()
const keyOf = (tbl: string, id: string) => `${tbl}\u0000${id}`

// Comprueba la cuota contando los registros vivos (filas y bytes) y todas las filas, incluidas las lápidas.
// Dos syncs en paralelo pueden pasarse un poco: no hay transacción interactiva con Neon HTTP,
// así que el siguiente se rechaza en cuanto la cuenta vuelve a estar por encima.
async function overQuota(db: Db, userId: string, changes: SyncChange[]): Promise<boolean> {
  if (changes.length === 0) return false

  const [counts] = await db.query<{ rows: string; total: string; bytes: string }>(
    `SELECT count(*) FILTER (WHERE data IS NOT NULL)::text AS rows,
            count(*)::text AS total,
            coalesce(sum(octet_length(data::text)), 0)::text AS bytes
     FROM records WHERE user_id = $1`,
    [userId],
  )
  let rows = Number(counts?.rows ?? 0)
  let total = Number(counts?.total ?? 0)
  let bytes = Number(counts?.bytes ?? 0)

  // Una sola consulta para saber qué registros del lote ya existen (y con qué tamaño).
  const existing = await db.query<{ tbl: string; id: string; bytes: string; updated_at: string }>(
    `SELECT r.tbl, r.id, octet_length(r.data::text)::text AS bytes, r.updated_at::text AS updated_at
     FROM records r
     JOIN jsonb_to_recordset($2::jsonb) AS c(tbl text, id text) ON r.tbl = c.tbl AND r.id = c.id
     WHERE r.user_id = $1`,
    [userId, JSON.stringify(changes.map((c) => ({ tbl: c.tbl, id: c.id })))],
  )
  const current = new Map(existing.map((r) => [keyOf(r.tbl, r.id), r]))

  for (const change of changes) {
    const previous = current.get(keyOf(change.tbl, change.id))
    // Un cambio más viejo que el guardado no se aplica, así que tampoco cuenta para la cuota.
    if (previous && change.updatedAt < Number(previous.updated_at)) continue
    const previousBytes = Number(previous?.bytes ?? 0)
    if (change.data === null) {
      // Crear una lápida nueva ocupa fila; convertir una viva en lápida, no.
      if (!previous) total += 1
      else if (previousBytes > 0) {
        rows -= 1
        bytes -= previousBytes
      }
      continue
    }
    const nextBytes = utf8.encode(JSON.stringify(change.data)).length
    if (previous) {
      // Resucitar una lápida suma un registro vivo, pero la fila ya existía.
      if (previousBytes === 0) rows += 1
      bytes += nextBytes - previousBytes
    } else {
      rows += 1
      total += 1
      bytes += nextBytes
    }
  }

  return rows > SYNC_LIMITS.maxRecordsPerUser || total > SYNC_LIMITS.maxRowsPerUser || bytes > SYNC_LIMITS.maxBytesPerUser
}

export async function handleSync(request: Request): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const user = await userForToken(db, readCookie(request, SESSION_COOKIE))
  if (!user) return fail(401, 'No has iniciado sesión.')

  // Sin correo verificado no se guarda nada en la cuenta: si alguien se registró con la dirección de otra persona,
  // no puede llenarle la cuenta de datos. Mientras tanto la app sigue funcionando en local.
  if (!user.emailVerified) {
    return json(
      { error: 'Confirma tu correo para poder sincronizar. Tus datos se guardan en este dispositivo mientras tanto.', code: 'email_unverified' },
      403,
    )
  }

  if (!(await takeSlot(db, `sync:req:${user.id}`, SYNC_REQUESTS_PER_MINUTE, 60))) return fail(429, SLOW_DOWN, { 'Retry-After': '60' })

  const body = await readJson(request, SYNC_LIMITS.maxBodyBytes)
  if (!body) return fail(400, 'Datos no válidos.')
  const cursor = body.cursor
  if (typeof cursor !== 'number' || !Number.isInteger(cursor) || cursor < 0) return fail(400, 'Cursor no válido.')

  const checked = validateChanges(body.changes, Date.now())
  if ('error' in checked) return fail(400, checked.error)

  if (checked.changes.length > 0) {
    const size = utf8.encode(JSON.stringify(checked.changes)).length
    if (!(await takeSlot(db, `sync:bytes:${user.id}`, SYNC_UPLOAD_BYTES_PER_HOUR, 3600, size))) {
      return fail(429, SLOW_DOWN, { 'Retry-After': '3600' })
    }
  }

  // Todas las consultas van acotadas al usuario de la sesión: nunca se ve ni se toca lo de otra cuenta.
  await purgeOldTombstones(db)
  if (await overQuota(db, user.id, checked.changes)) return fail(413, QUOTA_EXCEEDED)
  await applyChanges(db, user.id, checked.changes)
  return json(await pull(db, user.id, cursor))
}
