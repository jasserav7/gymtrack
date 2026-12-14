// Aviso de fin de descanso por notificación push (iPhone: con la app en segundo plano la página está congelada y
// no puede avisar sola). El dispositivo dice a qué hora termina el descanso; el servidor espera hasta ese momento
// y envía un push SIN contenido (no hace falta cifrar nada): el service worker muestra siempre el mismo aviso.
//
// Sin tablas nuevas: la «generación» por usuario (un contador en `rate_counters`) permite cancelar. Cada
// programación o cancelación la sube; al despertar, el servidor solo envía si su generación sigue siendo la actual
// (así «Saltar» o ±15 s dejan sin efecto el aviso anterior).
import { createPrivateKey, sign } from 'node:crypto'
import { waitUntil } from '@vercel/functions'
import { VAPID_X, VAPID_Y, vapidPublicKey } from '../src/platform/pushKey.ts'
import { getDb, type Db } from './db.ts'
import { crossSite, fail, json, readJson } from './http.ts'
import { takeSlot } from './rateLimit.ts'
import { readCookie, SESSION_COOKIE, userForToken } from './sessions.ts'

/** Espera máxima antes de enviar (la función puede vivir hasta 300 s). Descansos más largos solo avisa la propia app. */
export const PUSH_MAX_WAIT_MS = 280_000
/** Programaciones por usuario y hora (cada una mantiene viva una función: acota el abuso). */
const PUSH_PER_HOUR = 90

/**
 * Solo se envía a los servicios de push de los navegadores. Sin esta lista, el servidor llamaría a cualquier
 * dirección que un usuario ponga en `endpoint` (SSRF).
 */
function allowedHost(host: string): boolean {
  return (
    host === 'web.push.apple.com' ||
    host.endsWith('.push.apple.com') ||
    host === 'fcm.googleapis.com' ||
    host.endsWith('.push.services.mozilla.com') ||
    host.endsWith('.notify.windows.com')
  )
}

/** Devuelve la dirección si es un endpoint push permitido (https, sin usuario ni puerto raro); null si no. */
export function parsePushEndpoint(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 1000) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null
  return allowedHost(url.hostname) ? url.toString() : null
}

const b64url = (data: Buffer | string) =>
  Buffer.from(data).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Cabecera `Authorization` VAPID (RFC 8292): JWT ES256 firmado con la clave privada del servidor. */
export function vapidAuthorization(
  endpoint: string,
  privateKeyD: string,
  nowSec: number,
  subject: string,
  publicJwk: { x: string; y: string } = { x: VAPID_X, y: VAPID_Y },
): string {
  const header = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const payload = b64url(JSON.stringify({ aud: new URL(endpoint).origin, exp: nowSec + 12 * 3600, sub: subject }))
  const key = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x: publicJwk.x, y: publicJwk.y, d: privateKeyD }, format: 'jwk' })
  const signature = sign('sha256', Buffer.from(`${header}.${payload}`), { key, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${header}.${payload}.${b64url(signature)}, k=${vapidPublicKey()}`
}

async function bumpGeneration(db: Db, userId: string): Promise<number> {
  const rows = await db.query<{ count: string }>(
    `INSERT INTO rate_counters (bucket, window_start, count) VALUES ($1, now(), 1)
     ON CONFLICT (bucket) DO UPDATE SET count = rate_counters.count + 1, window_start = now()
     RETURNING count::text AS count`,
    [`pushgen:${userId}`],
  )
  return Number(rows[0]?.count ?? 1)
}

async function currentGeneration(db: Db, userId: string): Promise<number> {
  const rows = await db.query<{ count: string }>(`SELECT count::text AS count FROM rate_counters WHERE bucket = $1`, [`pushgen:${userId}`])
  return Number(rows[0]?.count ?? 0)
}

export interface PushDeps {
  /** Mantiene viva la función hasta terminar el envío (en Vercel: `waitUntil`). */
  defer(task: Promise<unknown>): void
  sleep(ms: number): Promise<void>
  /** Envía el push; devuelve el estado HTTP del servicio push. */
  send(endpoint: string): Promise<number>
  now(): number
}

const realDeps: PushDeps = {
  defer: (task) => waitUntil(task),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  send: async (endpoint) => {
    const privateKey = process.env.VAPID_PRIVATE_KEY
    if (!privateKey) throw new Error('Falta VAPID_PRIVATE_KEY.')
    const subject = process.env.APP_URL ?? 'https://gymtrack-mu-ten.vercel.app'
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: vapidAuthorization(endpoint, privateKey, Math.floor(Date.now() / 1000), subject),
        // Un aviso de descanso que llega tarde no sirve: el servicio lo descarta si no puede entregarlo en 1 minuto.
        TTL: '60',
        Urgency: 'high',
      },
      redirect: 'error', // nunca seguir una redirección hacia otra dirección
      signal: AbortSignal.timeout(10_000),
    })
    return res.status
  },
}

/** POST /api/push/schedule — `{ endpoint, endAt }` programa el aviso; `{ cancel: true }` lo cancela. */
export async function handlePushSchedule(request: Request, deps: PushDeps = realDeps): Promise<Response> {
  if (crossSite(request)) return fail(403, 'Petición no permitida.')
  const db = getDb()
  const user = await userForToken(db, readCookie(request, SESSION_COOKIE))
  if (!user) return fail(401, 'No has iniciado sesión.')
  // Cada aviso mantiene viva una función: solo para cuentas con el correo confirmado.
  if (!user.emailVerified) return fail(403, 'Confirma tu correo para recibir avisos con la app en segundo plano.')

  const body = await readJson(request)
  if (!body) return fail(400, 'Datos no válidos.')

  if (body.cancel === true) {
    await bumpGeneration(db, user.id)
    return json({ ok: true })
  }

  const endpoint = parsePushEndpoint(body.endpoint)
  if (!endpoint) return fail(400, 'Dirección de notificaciones no válida.')
  const endAt = body.endAt
  const delay = typeof endAt === 'number' && Number.isFinite(endAt) ? endAt - deps.now() : NaN
  if (!(delay >= -2000 && delay <= PUSH_MAX_WAIT_MS)) return fail(400, 'Hora de aviso no válida.')

  if (!(await takeSlot(db, `push:${user.id}`, PUSH_PER_HOUR, 3600))) return fail(429, 'Demasiados avisos. Espera un poco.')

  const generation = await bumpGeneration(db, user.id)
  deps.defer(
    (async () => {
      try {
        await deps.sleep(Math.max(0, delay))
        // Si mientras tanto se saltó, se ajustó o se programó otro, ya no toca avisar.
        if ((await currentGeneration(getDb(), user.id)) !== generation) return
        const status = await deps.send(endpoint)
        if (status >= 400) console.error('El servicio push rechazó el aviso:', status)
      } catch (error) {
        console.error('No se pudo enviar el aviso push:', error)
      }
    })(),
  )
  return json({ ok: true })
}
