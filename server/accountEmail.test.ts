import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { handleForgotPassword, handleResendVerification, handleResetPassword, handleVerifyEmail } from './accountEmail.ts'
import { handleLogin, handleMe, handleRegister } from './authHandlers.ts'
import { setDb, type Db, type Row } from './db.ts'
import { setMailer, type Mail } from './mailer.ts'
import { migrate } from './migrations.ts'
import { SESSION_COOKIE } from './sessions.ts'

const pg = new PGlite()
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never }
const ORIGIN = 'https://gymtrack.test'
const PASSWORD = 'clave-larga-segura-1'
const NEW_PASSWORD = 'otra-clave-nueva-2'

let outbox: Mail[] = []

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': '1.2.3.4', ...headers },
    body: JSON.stringify(body),
  })
}

const cookieOf = (res: Response) => (res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`)) ?? '').split(';')[0]!
const register = (email: string, headers?: Record<string, string>) => handleRegister(post('/api/auth/register', { email, password: PASSWORD }, headers))
const login = (email: string, password: string) => handleLogin(post('/api/auth/login', { email, password }))
// El enlace se envía después de responder: el test espera a esa tarea antes de mirar el buzón.
const forgot = async (email: unknown, headers?: Record<string, string>) => {
  const tasks: Promise<unknown>[] = []
  const res = await handleForgotPassword(post('/api/auth/forgot', { email }, headers), (task) => void tasks.push(task))
  await Promise.all(tasks)
  return res
}
const reset = (token: unknown, password: unknown, headers?: Record<string, string>) => handleResetPassword(post('/api/auth/reset', { token, password }, headers))
const verify = (token: unknown, cookie?: string) => handleVerifyEmail(post('/api/auth/verify', { token }, cookie ? { cookie } : {}))
const me = async (cookie: string) =>
  ((await (await handleMe(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie } }))).json()) as { user: { emailVerified: boolean } }).user

/** Token del último correo enviado (sale del enlace). */
const lastToken = () => /token=([\w-]+)/.exec(outbox.at(-1)?.text ?? '')?.[1] ?? ''

/** Filas de sincronización guardadas en el servidor para una cuenta. */
async function recordCount(email: string): Promise<number> {
  const [row] = (
    await pg.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM records r JOIN users u ON u.id = r.user_id WHERE u.email = $1`,
      [email],
    )
  ).rows
  return Number(row!.n)
}

beforeAll(async () => {
  setDb(db)
  await migrate(db)
  setMailer(async (mail) => void outbox.push(mail))
})
afterAll(() => {
  setDb(undefined)
  setMailer(undefined)
})
beforeEach(async () => {
  outbox = []
  setMailer(async (mail) => void outbox.push(mail))
  await pg.query('DELETE FROM sessions')
  await pg.query('DELETE FROM users')
  await pg.query('DELETE FROM auth_attempts')
  await pg.query('DELETE FROM rate_counters')
})

describe('enlaces de correo en producción', () => {
  it('sin APP_URL el registro falla en vez de usar el Host de la petición', async () => {
    const before = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      await expect(register('nueva@correo.com')).rejects.toThrow(/APP_URL/)
    } finally {
      process.env.NODE_ENV = before
    }
  })
})

describe('verificar correo', () => {
  it('el registro envía un enlace y al abrirlo la cuenta queda verificada', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    expect(outbox).toHaveLength(1)
    expect(outbox[0]!.to).toBe('ana@correo.com')
    expect(outbox[0]!.text).toContain(`${ORIGIN}/verificar?token=`)
    expect((await me(cookie)).emailVerified).toBe(false)

    expect((await verify(lastToken(), cookie)).status).toBe(200)
    expect((await me(cookie)).emailVerified).toBe(true)
  })

  it('sin la sesión de esa cuenta no verifica ni gasta el enlace', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    const token = lastToken()
    const other = cookieOf(await register('beto@correo.com', { 'x-real-ip': '9.9.9.9' }))

    for (const res of [await verify(token), await verify(token, other)]) {
      expect(res.status).toBe(401)
      expect(await res.json()).toMatchObject({ code: 'login_required' })
    }
    expect((await me(cookie)).emailVerified).toBe(false)
    expect((await verify(token, cookie)).status).toBe(200)
  })

  it('el enlace sirve una sola vez y de él solo se guarda el hash', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    const token = lastToken()
    const [row] = (await pg.query<{ token_hash: string }>('SELECT token_hash FROM email_tokens')).rows
    expect(row!.token_hash).not.toBe(token)
    expect(row!.token_hash).toMatch(/^[0-9a-f]{64}$/)
    expect((await verify(token, cookie)).status).toBe(200)
    expect((await verify(token, cookie)).status).toBe(400)
  })

  it('rechaza tokens inventados, vencidos o de otro tipo', async () => {
    await register('ana@correo.com')
    const token = lastToken()
    expect((await verify('inventado-inventado-inventado')).status).toBe(400)
    expect((await verify(123)).status).toBe(400)
    await pg.query(`UPDATE email_tokens SET expires_at = now() - interval '1 minute'`)
    expect((await verify(token)).status).toBe(400)
    // Un enlace de verificar no sirve para restablecer la contraseña.
    await register('beto@correo.com', { 'x-real-ip': '9.9.9.9' })
    expect((await reset(lastToken(), NEW_PASSWORD)).status).toBe(400)
  })

  it('reenviar exige sesión, avisa si ya está verificada y limita a 3 por hora', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    const resend = () => handleResendVerification(post('/api/auth/resend-verification', {}, { cookie }))
    expect((await handleResendVerification(post('/api/auth/resend-verification', {}))).status).toBe(401)

    outbox = []
    expect((await resend()).status).toBe(200)
    expect((await resend()).status).toBe(200)
    expect((await resend()).status).toBe(200)
    expect((await resend()).status).toBe(429)
    expect(outbox).toHaveLength(3)

    // Solo vale el último enlace.
    const first = /token=([\w-]+)/.exec(outbox[0]!.text)![1]!
    expect((await verify(first)).status).toBe(400)
    expect((await verify(lastToken(), cookie)).status).toBe(200)
    expect(await (await resend()).json()).toEqual({ ok: true, alreadyVerified: true })
  })

  it('si el envío falla, el registro se completa igual', async () => {
    setMailer(async () => {
      throw new Error('Brevo caído')
    })
    const res = await register('ana@correo.com')
    setMailer(async (mail) => void outbox.push(mail))
    expect(res.status).toBe(201)
  })
})

describe('olvidé mi contraseña', () => {
  beforeEach(async () => {
    await register('ana@correo.com')
    outbox = []
    await pg.query('DELETE FROM auth_attempts')
    await pg.query('DELETE FROM rate_counters')
  })

  it('responde igual exista o no la cuenta y solo envía a las que existen', async () => {
    const known = await forgot('Ana@Correo.com')
    const unknown = await forgot('nadie@correo.com')
    expect(known.status).toBe(200)
    expect(await known.json()).toEqual(await unknown.json())
    expect(outbox).toHaveLength(1)
    expect(outbox[0]!.to).toBe('ana@correo.com')
    expect(outbox[0]!.text).toContain(`${ORIGIN}/restablecer?token=`)
  })

  it('rechaza correos inválidos y peticiones de otro sitio', async () => {
    expect((await forgot('no-es-correo')).status).toBe(400)
    expect((await forgot('ana@correo.com', { origin: 'https://malo.example' })).status).toBe(403)
    expect(outbox).toHaveLength(0)
  })

  it('no manda más de 3 correos por hora a la misma dirección, sin delatarlo', async () => {
    for (let i = 0; i < 5; i++) expect((await forgot('ana@correo.com')).status).toBe(200)
    expect(outbox).toHaveLength(3)
  })

  it('limita las peticiones por IP', async () => {
    for (let i = 0; i < 10; i++) await forgot(`u${i}@correo.com`)
    expect((await forgot('otro@correo.com')).status).toBe(429)
  })
})

describe('restablecer contraseña', () => {
  let oldCookie = ''
  beforeEach(async () => {
    oldCookie = cookieOf(await register('ana@correo.com'))
    outbox = []
    await pg.query('DELETE FROM auth_attempts')
    await pg.query('DELETE FROM rate_counters')
    await forgot('ana@correo.com')
  })

  it('cambia la clave, cierra las sesiones abiertas y verifica el correo', async () => {
    expect((await reset(lastToken(), NEW_PASSWORD)).status).toBe(200)
    expect((await login('ana@correo.com', PASSWORD)).status).toBe(401)
    const fresh = await login('ana@correo.com', NEW_PASSWORD)
    expect(fresh.status).toBe(200)
    expect((await handleMe(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: oldCookie } }))).status).toBe(401)
    expect((await me(cookieOf(fresh))).emailVerified).toBe(true)
    const [row] = (await pg.query<{ password_hash: string }>('SELECT password_hash FROM users')).rows
    expect(row!.password_hash.startsWith('$argon2id$')).toBe(true)
  })

  it('un login que empezó antes del restablecimiento no crea una sesión válida', async () => {
    // Regresión de la pista 3: antes, el INSERT de la sesión llegaba después del DELETE y sobrevivía.
    const token = lastToken()
    let armed = true
    let reached!: () => void
    const reachedP = new Promise<void>((resolve) => (reached = resolve))
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const gated: Db = {
      query: async <T extends Row = Row>(text: string, params?: unknown[]) => {
        const rows = await db.query<T>(text, params)
        if (armed && /SELECT id, email, password_hash/.test(text)) {
          armed = false
          reached()
          await gate
        }
        return rows
      },
    }

    let released = false
    const releaseOnce = () => {
      if (released) return
      released = true
      release()
    }

    setDb(gated)
    try {
      const loginP = login('ana@correo.com', PASSWORD) // clave vieja, en vuelo
      await reachedP
      expect((await reset(token, NEW_PASSWORD)).status).toBe(200)
      releaseOnce()
      expect((await loginP).status).toBe(401)
    } finally {
      releaseOnce()
      setDb(db)
    }
  })

  it('el enlace sirve una sola vez', async () => {
    const token = lastToken()
    expect((await reset(token, NEW_PASSWORD)).status).toBe(200)
    expect((await reset(token, 'una-clave-distinta-3')).status).toBe(400)
    expect((await login('ana@correo.com', NEW_PASSWORD)).status).toBe(200)
  })

  it('una contraseña floja se rechaza sin gastar el enlace', async () => {
    const token = lastToken()
    expect((await reset(token, 'corta')).status).toBe(400)
    expect((await reset(token, 'ana@correo.com')).status).toBe(400)
    expect((await reset(token, NEW_PASSWORD)).status).toBe(200)
  })

  it('un enlace vencido o inventado no sirve', async () => {
    const token = lastToken()
    expect((await reset('inventado-inventado-inventado', NEW_PASSWORD)).status).toBe(400)
    await pg.query(`UPDATE email_tokens SET expires_at = now() - interval '1 minute'`)
    expect((await reset(token, NEW_PASSWORD)).status).toBe(400)
    expect((await login('ana@correo.com', PASSWORD)).status).toBe(200)
  })

  it('pedir otro correo invalida el enlace anterior', async () => {
    const first = lastToken()
    await forgot('ana@correo.com')
    expect(lastToken()).not.toBe(first)
    expect((await reset(first, NEW_PASSWORD)).status).toBe(400)
    expect((await reset(lastToken(), NEW_PASSWORD)).status).toBe(200)
  })

  it('levanta el bloqueo por intentos fallidos', async () => {
    for (let i = 0; i < 5; i++) await login('ana@correo.com', 'incorrecta-incorrecta')
    expect((await login('ana@correo.com', PASSWORD)).status).toBe(429)
    await reset(lastToken(), NEW_PASSWORD)
    expect((await login('ana@correo.com', NEW_PASSWORD)).status).toBe(200)
  })

  it('bloquea a quien prueba muchos enlaces falsos y rechaza otro sitio', async () => {
    expect((await reset(lastToken(), NEW_PASSWORD, { origin: 'https://malo.example' })).status).toBe(403)
    for (let i = 0; i < 20; i++) await reset(`falso-falso-falso-falso-${i}`, NEW_PASSWORD, { 'x-real-ip': '7.7.7.7' })
    expect((await reset(lastToken(), NEW_PASSWORD, { 'x-real-ip': '7.7.7.7' })).status).toBe(429)
  })

  it('si la cuenta nunca se verificó, el restablecimiento descarta los datos del servidor', async () => {
    await pg.query(
      `INSERT INTO records (user_id, tbl, id, data, updated_at, seq)
       SELECT id, 'foods', 'PLANTADO', '{"id":"PLANTADO","name":"x"}'::jsonb, 1, nextval('records_seq')
       FROM users WHERE email = 'ana@correo.com'`,
    )
    expect(await recordCount('ana@correo.com')).toBe(1)
    expect((await reset(lastToken(), NEW_PASSWORD)).status).toBe(200)
    expect(await recordCount('ana@correo.com')).toBe(0)
  })

  it('si la cuenta ya estaba verificada, el restablecimiento conserva sus datos', async () => {
    await pg.query(`UPDATE users SET email_verified_at = now() WHERE email = 'ana@correo.com'`)
    await pg.query(
      `INSERT INTO records (user_id, tbl, id, data, updated_at, seq)
       SELECT id, 'foods', 'MIO', '{"id":"MIO","name":"x"}'::jsonb, 1, nextval('records_seq')
       FROM users WHERE email = 'ana@correo.com'`,
    )
    expect((await reset(lastToken(), NEW_PASSWORD)).status).toBe(200)
    expect(await recordCount('ana@correo.com')).toBe(1)
  })

  it('al borrar la cuenta se borran sus enlaces', async () => {
    await pg.query('DELETE FROM users')
    expect((await pg.query('SELECT 1 FROM email_tokens')).rows).toHaveLength(0)
  })
})

describe('tope global de correos', () => {
  const fill = (bucket: string, count: number) =>
    pg.query(
      `INSERT INTO rate_counters (bucket, window_start, count) VALUES ($1, now(), $2)
       ON CONFLICT (bucket) DO UPDATE SET window_start = now(), count = $2`,
      [bucket, count],
    )

  it('al agotarse el presupuesto global el registro no envía correo, pero la cuenta se crea', async () => {
    await fill('mail:global:day', 999)
    expect((await register('beto@correo.com')).status).toBe(201)
    expect(outbox).toHaveLength(0)
  })

  it('el correo de restablecer conserva su margen aunque el de verificación esté agotado', async () => {
    await register('ana@correo.com')
    expect(outbox).toHaveLength(1)
    await fill('mail:verify:day', 999)

    expect((await register('beto@correo.com')).status).toBe(201)
    expect(outbox).toHaveLength(1) // el registro no pudo enviar

    expect((await forgot('ana@correo.com')).status).toBe(200)
    expect(outbox).toHaveLength(2) // el restablecimiento sí
    expect(outbox[1]!.to).toBe('ana@correo.com')
  })

  it('reenviar verificación avisa cuando el tope lo impide', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    await fill('mail:verify:day', 999)
    const res = await handleResendVerification(
      post('/api/auth/resend-verification', {}, { cookie, 'x-real-ip': '9.9.9.9' }),
    )
    expect(res.status).toBe(429)
    expect((await res.json()).error).toMatch(/más correos/)
  })

  it('si Brevo falla, el turno no se gasta', async () => {
    setMailer(async () => {
      throw new Error('Brevo caído')
    })
    expect((await register('ana@correo.com')).status).toBe(201)
    const counts = (
      await pg.query<{ count: string }>(`SELECT count::text FROM rate_counters WHERE bucket LIKE 'mail:%'`)
    ).rows
    expect(counts.every((c) => c.count === '0')).toBe(true)
  })
})
