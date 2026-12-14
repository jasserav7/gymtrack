// Límites contra abuso: cada prueba reproduce una forma concreta de saltárselos o de usarlos contra otra persona.
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { SYNC_LIMITS } from '../src/sync/protocol.ts'
import { handleForgotPassword, handleResendVerification } from './accountEmail.ts'
import { handleChangePassword, handleDeleteAccount, handleLogin, handleRegister } from './authHandlers.ts'
import { setDb, type Db } from './db.ts'
import { setMailer, type Mail } from './mailer.ts'
import { migrate } from './migrations.ts'
import { handlePushSchedule } from './push.ts'
import { SESSION_COOKIE } from './sessions.ts'
import { handleSync, SYNC_DOWNLOAD_BYTES_PER_HOUR, SYNC_PAGE_BYTES, SYNC_REQUESTS_PER_MINUTE, SYNC_UPLOAD_BYTES_PER_HOUR } from './syncHandler.ts'
import { handleUsdaSearch } from './usda.ts'

const pg = new PGlite()
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never }
const ORIGIN = 'https://gymtrack.test'
const PASSWORD = 'clave-larga-segura-1'

let outbox: Mail[] = []

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': '1.2.3.4', ...headers },
    body: JSON.stringify(body),
  })
}

async function signUp(email: string, verified = true): Promise<string> {
  const res = await handleRegister(post('/api/auth/register', { email, password: PASSWORD }, { 'x-real-ip': email }))
  if (verified) await pg.query('UPDATE users SET email_verified_at = now() WHERE email = $1', [email])
  return (res.headers.getSetCookie().find((c) => c.startsWith(SESSION_COOKIE)) ?? '').split(';')[0]!
}

const login = (email: string, password: string, ip: string) =>
  handleLogin(post('/api/auth/login', { email, password }, { 'x-real-ip': ip }))

beforeAll(async () => {
  setDb(db)
  await migrate(db)
  setMailer(async (mail) => void outbox.push(mail))
})
afterAll(() => {
  setDb(undefined)
  setMailer(undefined)
  delete process.env.USDA_API_KEY
})
beforeEach(async () => {
  await pg.query('DELETE FROM users')
  await pg.query('DELETE FROM auth_attempts')
  await pg.query('DELETE FROM rate_counters')
  outbox = []
})

describe('recuperar contraseña', () => {
  const ask = (email: string, tasks: Promise<unknown>[], ip = '1.2.3.4') =>
    handleForgotPassword(post('/api/auth/forgot', { email }, { 'x-real-ip': ip }), (task) => void tasks.push(task))

  it('una ráfaga en paralelo no supera el límite por dirección', async () => {
    await signUp('ana@correo.com')
    outbox = []
    const tasks: Promise<unknown>[] = []
    await Promise.all(Array.from({ length: 10 }, (_, i) => ask('ana@correo.com', tasks, `10.0.0.${i}`)))
    await Promise.all(tasks)
    expect(outbox).toHaveLength(3)
  })

  it('una misma dirección no recibe más de 5 correos al día aunque pasen las horas', async () => {
    await signUp('ana@correo.com')
    outbox = []
    for (let hour = 0; hour < 4; hour++) {
      const tasks: Promise<unknown>[] = []
      for (let i = 0; i < 3; i++) await ask('ana@correo.com', tasks, `10.0.${hour}.${i}`)
      await Promise.all(tasks)
      await pg.query(`UPDATE rate_counters SET window_start = window_start - interval '61 minutes' WHERE bucket NOT LIKE '%-day:%' AND bucket NOT LIKE 'mail:%'`)
    }
    expect(outbox).toHaveLength(5)
  })

  it('responde sin esperar a que se envíe el correo (el tiempo no delata qué cuentas existen)', async () => {
    await signUp('ana@correo.com')
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    setMailer(async (mail) => {
      await held
      outbox.push(mail)
    })
    outbox = []
    const tasks: Promise<unknown>[] = []
    try {
      expect((await ask('ana@correo.com', tasks)).status).toBe(200)
      expect(outbox).toHaveLength(0)
    } finally {
      release()
      await Promise.all(tasks)
      setMailer(async (mail) => void outbox.push(mail))
    }
    expect(outbox).toHaveLength(1)
  })
})

describe('reenvío de verificación', () => {
  it('una ráfaga en paralelo no supera las 3 por hora', async () => {
    const cookie = await signUp('ana@correo.com', false)
    outbox = []
    await Promise.all(Array.from({ length: 10 }, () => handleResendVerification(post('/api/auth/resend-verification', {}, { cookie }))))
    expect(outbox).toHaveLength(3)
  })
})

const fill = (bucket: string, count: number) =>
  pg.query(
    `INSERT INTO rate_counters (bucket, window_start, count) VALUES ($1, now(), $2)
     ON CONFLICT (bucket) DO UPDATE SET window_start = now(), count = $2`,
    [bucket, count],
  )

/** Envejece las ventanas de una hora sin tocar las diarias. */
const nextHour = () =>
  pg.query(`UPDATE rate_counters SET window_start = window_start - interval '61 minutes' WHERE bucket LIKE 'verify-mail:user:%'`)

describe('presupuesto de correo', () => {
  it('una dirección no recibe más de 5 verificaciones al día, ni borrando y creando la cuenta', async () => {
    let cookie = await signUp('ajeno@correo.com', false)
    for (let hour = 0; hour < 3; hour++) {
      for (let i = 0; i < 3; i++) await handleResendVerification(post('/api/auth/resend-verification', {}, { cookie }))
      await nextHour()
    }
    expect(outbox).toHaveLength(5)

    expect((await handleDeleteAccount(post('/api/auth/delete', { password: PASSWORD }, { cookie }))).status).toBe(204)
    cookie = await signUp('ajeno@correo.com', false)
    expect(outbox).toHaveLength(5)
  })

  it('una misma IP no envía más de 20 verificaciones al día', async () => {
    for (let i = 0; i < 26; i++) {
      await pg.query(`DELETE FROM rate_counters WHERE bucket LIKE 'register:%'`)
      await handleRegister(post('/api/auth/register', { email: `u${i}@correo.com`, password: PASSWORD }, { 'x-real-ip': '6.6.6.6' }))
    }
    expect(outbox).toHaveLength(20)
  })

  it('parte del cupo de restablecer queda para cuentas verificadas', async () => {
    await signUp('nueva@correo.com', false)
    await signUp('real@correo.com')
    outbox = []
    await fill('mail:reset-unverified:day', 60)
    const tasks: Promise<unknown>[] = []
    for (const [email, ip] of [['nueva@correo.com', '2.2.2.2'], ['real@correo.com', '3.3.3.3']] as const) {
      await handleForgotPassword(post('/api/auth/forgot', { email }, { 'x-real-ip': ip }), (task) => void tasks.push(task))
    }
    await Promise.all(tasks)
    expect(outbox.map((m) => m.to)).toEqual(['real@correo.com'])
  })
})

describe('transferencia y almacenamiento de sincronización', () => {
  const sync = (cookie: string, changes: unknown[] = [], cursor = 0, extra: Record<string, unknown> = {}) =>
    handleSync(post('/api/sync', { cursor, changes, ...extra }, { cookie }))
  const big = (id: string, size: number) => ({ tbl: 'foods', id, updatedAt: 1, data: { id, name: 'x'.repeat(size), updatedAt: 1 } })
  /** Filas grandes puestas directamente en la base (no caben en una sola petición). */
  const seed = async (count: number, size: number) => {
    await pg.query(
      `INSERT INTO records (user_id, tbl, id, data, updated_at, seq)
       SELECT (SELECT id FROM users LIMIT 1), 'foods', 'b' || g::text,
              jsonb_build_object('id', 'b' || g::text, 'name', repeat('x', $2)), 1, nextval('records_seq')
       FROM generate_series(1, $1) g`,
      [count, size],
    )
  }

  it('corta las páginas por tamaño y no pierde registros entre ellas', async () => {
    const cookie = await signUp('ana@correo.com')
    await seed(20, 220_000)
    const ids: string[] = []
    let cursor = 0
    let pages = 0
    for (let more = true; more; pages++) {
      const res = await sync(cookie, [], cursor)
      const text = await res.text()
      expect(text.length).toBeLessThan(SYNC_PAGE_BYTES + 256 * 1024)
      const body = JSON.parse(text) as { changes: { id: string }[]; cursor: number; hasMore: boolean }
      ids.push(...body.changes.map((c) => c.id))
      cursor = body.cursor
      more = body.hasMore
    }
    expect(pages).toBeGreaterThan(1)
    expect(new Set(ids).size).toBe(20)
  })

  it('limita lo descargado por hora y solo cuenta lo que de verdad se lee', async () => {
    const cookie = await signUp('ana@correo.com')
    for (let i = 0; i < 30; i++) expect((await sync(cookie)).status).toBe(200) // vacías: casi no gastan
    await seed(13, 220_000)
    const statuses: number[] = []
    for (let i = 0; i < 14; i++) statuses.push((await sync(cookie)).status)
    expect(statuses[0]).toBe(200)
    expect(statuses.at(-1)).toBe(429)
    const [row] = (await pg.query<{ count: number }>(`SELECT count FROM rate_counters WHERE bucket LIKE 'sync:down:%'`)).rows
    expect(row!.count).toBeLessThanOrEqual(SYNC_DOWNLOAD_BYTES_PER_HOUR + SYNC_PAGE_BYTES)
  })

  it('mide la cuota como la guarda la base: los números desmesurados no pasan', async () => {
    const cookie = await signUp('ana@correo.com')
    const huge = { tbl: 'foods', id: 'n', updatedAt: 1, data: { id: 'n', a: Array.from({ length: 5000 }, () => 1e308) } }
    expect((await sync(cookie, [huge])).status).toBe(400)
    expect((await pg.query('SELECT 1 FROM records')).rows).toHaveLength(0)
  })

  it('una cuenta por encima de la cuota todavía puede borrar', async () => {
    const cookie = await signUp('ana@correo.com')
    await seed(30, 220_000) // unos 6,3 MB
    expect((await sync(cookie, [big('nuevo', 10)])).status).toBe(413)
    expect((await sync(cookie, [{ tbl: 'foods', id: 'b1', data: null, updatedAt: 2 }])).status).toBe(200)
  })

  it('con la base llena no entran datos nuevos, pero sí se puede descargar y borrar', async () => {
    const cookie = await signUp('ana@correo.com')
    expect((await sync(cookie, [big('a', 10)])).status).toBe(200)
    process.env.SYNC_MAX_TOTAL_BYTES = '1'
    try {
      const res = await sync(cookie, [big('b', 10)])
      expect(res.status).toBe(413)
      expect((await res.json()).error).toMatch(/no tiene espacio/)
      expect((await sync(cookie)).status).toBe(200)
      expect((await sync(cookie, [{ tbl: 'foods', id: 'a', data: null, updatedAt: 2 }])).status).toBe(200)
    } finally {
      delete process.env.SYNC_MAX_TOTAL_BYTES
    }
  })

  it('rechaza un lote preparado para otra cuenta, sin leer ni escribir', async () => {
    const cookie = await signUp('ana@correo.com')
    const res = await sync(cookie, [big('a', 10)], 0, { userId: '00000000-0000-0000-0000-000000000000' })
    expect(res.status).toBe(409)
    expect((await pg.query('SELECT 1 FROM records')).rows).toHaveLength(0)
  })
})

describe('bloqueo de inicio de sesión', () => {
  it('quien falla desde otra IP no deja fuera al dueño de la cuenta', async () => {
    await signUp('ana@correo.com')
    for (let i = 0; i < 12; i++) await login('ana@correo.com', 'incorrecta-incorrecta', '6.6.6.6')
    expect((await login('ana@correo.com', PASSWORD, '6.6.6.6')).status).toBe(429)
    expect((await login('ana@correo.com', PASSWORD, '1.2.3.4')).status).toBe(200)
  })

  it('repartir los intentos entre muchas IP también se frena', async () => {
    await signUp('ana@correo.com')
    for (let i = 0; i < 30; i++) expect((await login('ana@correo.com', 'incorrecta-incorrecta', `10.1.0.${i}`)).status).toBe(401)
    expect((await login('ana@correo.com', 'incorrecta-incorrecta', '10.2.0.1')).status).toBe(429)
  })

  it('no bloquea cambiar la contraseña con la sesión ya iniciada', async () => {
    const cookie = await signUp('ana@correo.com')
    for (let i = 0; i < 30; i++) await login('ana@correo.com', 'incorrecta-incorrecta', `10.3.0.${i}`)
    const res = await handleChangePassword(post('/api/auth/change-password', { current: PASSWORD, next: 'otra-clave-nueva-2' }, { cookie }))
    expect(res.status).toBe(200)
  })
})

describe('límites de sincronización', () => {
  const sync = (cookie: string, changes: unknown[] = []) => handleSync(post('/api/sync', { cursor: 0, changes }, { cookie }))

  it('limita las peticiones por minuto y por cuenta', async () => {
    const ana = await signUp('ana@correo.com')
    const beto = await signUp('beto@correo.com')
    expect((await sync(ana)).status).toBe(200)
    await pg.query(`UPDATE rate_counters SET count = $1 WHERE bucket LIKE 'sync:req:%'`, [SYNC_REQUESTS_PER_MINUTE])
    expect((await sync(ana)).status).toBe(429)
    expect((await sync(beto)).status).toBe(200)
  })

  it('limita los bytes subidos por hora', async () => {
    const ana = await signUp('ana@correo.com')
    const change = { tbl: 'foods', id: 'f1', updatedAt: 1, data: { id: 'f1', name: 'Arroz', updatedAt: 1 } }
    expect((await sync(ana, [change])).status).toBe(200)
    await pg.query(`UPDATE rate_counters SET count = $1 WHERE bucket LIKE 'sync:bytes:%'`, [SYNC_UPLOAD_BYTES_PER_HOUR])
    expect((await sync(ana, [change])).status).toBe(429)
    // Descargar (sin cambios) no gasta bytes.
    expect((await sync(ana)).status).toBe(200)
    expect(SYNC_UPLOAD_BYTES_PER_HOUR).toBeGreaterThanOrEqual(SYNC_LIMITS.maxBytesPerUser)
  })
})

describe('cuentas sin correo verificado', () => {
  it('no pueden programar avisos push ni usar la búsqueda USDA', async () => {
    process.env.USDA_API_KEY = 'clave-de-prueba'
    const cookie = await signUp('ana@correo.com', false)
    const push = await handlePushSchedule(
      post('/api/push/schedule', { endpoint: 'https://web.push.apple.com/abc', endAt: Date.now() + 1000 }, { cookie }),
    )
    expect(push.status).toBe(403)
    const usda = await handleUsdaSearch(new Request(`${ORIGIN}/api/foods/usda?q=arroz`, { headers: { cookie } }))
    expect(usda.status).toBe(403)
  })
})
