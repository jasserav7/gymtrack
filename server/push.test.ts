import { generateKeyPairSync, verify } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { handleRegister } from './authHandlers.ts'
import { setDb, type Db } from './db.ts'
import { migrate } from './migrations.ts'
import { handlePushSchedule, parsePushEndpoint, PUSH_MAX_WAIT_MS, vapidAuthorization, type PushDeps } from './push.ts'
import { SESSION_COOKIE } from './sessions.ts'

const pg = new PGlite()
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never }
const ORIGIN = 'https://gymtrack.test'
const APPLE = 'https://web.push.apple.com/QGrAbC123'

async function signUp(email: string, ip: string): Promise<string> {
  const res = await handleRegister(
    new Request(`${ORIGIN}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': ip },
      body: JSON.stringify({ email, password: 'clave-larga-segura-1' }),
    }),
  )
  await pg.query('UPDATE users SET email_verified_at = now() WHERE email = $1', [email])
  return (res.headers.getSetCookie().find((c) => c.startsWith(SESSION_COOKIE)) ?? '').split(';')[0]!
}

let now = 1_000_000
let sent: string[] = []
let tasks: Promise<unknown>[] = []
// La «espera» hasta la hora de fin se controla a mano: los avisos solo despiertan cuando el test llama a `flush()`.
let wake: () => void = () => {}
let gate: Promise<void> = Promise.resolve()
const deps: PushDeps = {
  defer: (t) => void tasks.push(t),
  sleep: () => gate,
  send: async (endpoint) => {
    sent.push(endpoint)
    return 201
  },
  now: () => now,
}

const call = (cookie: string | undefined, body: unknown, headers: Record<string, string> = {}) =>
  handlePushSchedule(
    new Request(`${ORIGIN}/api/push/schedule`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...(cookie ? { cookie } : {}), ...headers },
      body: JSON.stringify(body),
    }),
    deps,
  )
const flush = async () => {
  wake()
  await Promise.all(tasks)
  tasks = []
}

let ana: string

beforeAll(async () => {
  setDb(db)
  await migrate(db)
  ana = await signUp('ana.push.test@example.com', '10.9.0.1')
})
beforeEach(() => {
  sent = []
  tasks = []
  gate = new Promise<void>((resolve) => (wake = resolve))
})

describe('parsePushEndpoint', () => {
  it('acepta los servicios de push conocidos', () => {
    expect(parsePushEndpoint(APPLE)).toBe(APPLE)
    expect(parsePushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBeTruthy()
    expect(parsePushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBeTruthy()
    expect(parsePushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=abc')).toBeTruthy()
  })
  it('rechaza cualquier otra dirección (SSRF)', () => {
    for (const bad of [
      'http://web.push.apple.com/x',
      'https://evil.example.com/x',
      'https://web.push.apple.com.evil.com/x',
      'https://evilpush.apple.com/x', // no termina en «.push.apple.com»
      'https://user:pass@web.push.apple.com/x',
      'https://web.push.apple.com:8443/x',
      'https://127.0.0.1/x',
      'https://169.254.169.254/latest/meta-data',
      'javascript:alert(1)',
      '',
      42,
      null,
    ]) {
      expect(parsePushEndpoint(bad)).toBeNull()
    }
  })
})

describe('vapidAuthorization', () => {
  it('firma un JWT ES256 válido para el origen del endpoint', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const jwk = privateKey.export({ format: 'jwk' })
    const header = vapidAuthorization(APPLE, jwk.d!, 1_700_000_000, 'https://gymtrack.test', { x: jwk.x!, y: jwk.y! })
    const jwt = /t=([^,]+),/.exec(header)![1]!
    const [h, p, sig] = jwt.split('.') as [string, string, string]
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(JSON.parse(Buffer.from(p, 'base64url').toString())).toEqual({
      aud: 'https://web.push.apple.com',
      exp: 1_700_000_000 + 12 * 3600,
      sub: 'https://gymtrack.test',
    })
    const ok = verify('sha256', Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'))
    expect(ok).toBe(true)
    expect(header).toMatch(/, k=[A-Za-z0-9_-]{87}$/) // punto público sin comprimir: 65 bytes
  })
})

describe('POST /api/push/schedule', () => {
  it('exige sesión y mismo sitio', async () => {
    expect((await call(undefined, { endpoint: APPLE, endAt: now + 1000 })).status).toBe(401)
    expect((await call(ana, { endpoint: APPLE, endAt: now + 1000 }, { origin: 'https://otro.example' })).status).toBe(403)
  })

  it('valida la dirección y la hora', async () => {
    expect((await call(ana, { endpoint: 'https://evil.example.com/x', endAt: now + 1000 })).status).toBe(400)
    expect((await call(ana, { endpoint: APPLE, endAt: 'ya' })).status).toBe(400)
    expect((await call(ana, { endpoint: APPLE, endAt: now - 60_000 })).status).toBe(400)
    expect((await call(ana, { endpoint: APPLE, endAt: now + PUSH_MAX_WAIT_MS + 1000 })).status).toBe(400)
    await flush()
    expect(sent).toEqual([])
  })

  it('envía el aviso al terminar el descanso', async () => {
    expect((await call(ana, { endpoint: APPLE, endAt: now + 90_000 })).status).toBe(200)
    await flush()
    expect(sent).toEqual([APPLE])
  })

  it('reprogramar deja sin efecto el aviso anterior (solo sale el último)', async () => {
    await call(ana, { endpoint: APPLE, endAt: now + 90_000 })
    await call(ana, { endpoint: APPLE, endAt: now + 105_000 })
    await flush()
    expect(sent).toEqual([APPLE])
  })

  it('cancelar evita el envío', async () => {
    await call(ana, { endpoint: APPLE, endAt: now + 90_000 })
    expect((await call(ana, { cancel: true })).status).toBe(200)
    await flush()
    expect(sent).toEqual([])
  })

  it('cada usuario cancela solo lo suyo', async () => {
    const beto = await signUp('beto.push.test@example.com', '10.9.0.2')
    await call(ana, { endpoint: APPLE, endAt: now + 90_000 })
    await call(beto, { cancel: true })
    await flush()
    expect(sent).toEqual([APPLE])
  })

  it('limita las programaciones por usuario', async () => {
    const carla = await signUp('carla.push.test@example.com', '10.9.0.3')
    let last = 200
    for (let i = 0; i < 95 && last === 200; i++) last = (await call(carla, { endpoint: APPLE, endAt: now + 1000 })).status
    expect(last).toBe(429)
    await flush()
  })
})
