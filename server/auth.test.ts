import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { handleDeleteAccount, handleLogin, handleLogout, handleMe, handleRegister } from './authHandlers.ts'
import { setDb, type Db } from './db.ts'
import { migrate } from './migrations.ts'
import { SESSION_COOKIE } from './sessions.ts'

const pg = new PGlite()
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never }
const ORIGIN = 'https://gymtrack.test'
const PASSWORD = 'clave-larga-segura-1'

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': '1.2.3.4', ...headers },
    body: JSON.stringify(body),
  })
}

/** Extrae "gt_session=valor" de la respuesta para reenviarlo como cookie. */
function cookieOf(res: Response): string {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`)) ?? ''
  return raw.split(';')[0]!
}

const me = (cookie?: string) => handleMe(new Request(`${ORIGIN}/api/auth/me`, { headers: cookie ? { cookie } : {} }))
const register = (email: string, password = PASSWORD, headers?: Record<string, string>) =>
  handleRegister(post('/api/auth/register', { email, password }, headers))
const login = (email: string, password: string) => handleLogin(post('/api/auth/login', { email, password }))

beforeAll(async () => {
  setDb(db)
  await migrate(db)
})
afterAll(() => setDb(undefined))
beforeEach(async () => {
  await pg.query('DELETE FROM sessions')
  await pg.query('DELETE FROM users')
  await pg.query('DELETE FROM auth_attempts')
  await pg.query('DELETE FROM rate_counters')
})

describe('migraciones', () => {
  it('son idempotentes', async () => {
    expect(await migrate(db)).toEqual([])
  })
})

describe('registro', () => {
  it('crea la cuenta, normaliza el correo e inicia sesión con una cookie httpOnly', async () => {
    const res = await register('  Ana@Correo.COM ')
    expect(res.status).toBe(201)
    expect(((await res.json()) as { user: { email: string } }).user.email).toBe('ana@correo.com')
    const setCookie = res.headers.getSetCookie()[0]!
    expect(setCookie).toMatch(/HttpOnly/)
    expect(setCookie).toMatch(/SameSite=Lax/)
    expect(setCookie).toMatch(/Secure/)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('guarda solo un hash argon2id con sal, nunca la contraseña', async () => {
    await register('a@b.co')
    const [row] = (await pg.query<{ password_hash: string }>('SELECT password_hash FROM users')).rows
    expect(row!.password_hash.startsWith('$argon2id$')).toBe(true)
    expect(row!.password_hash).not.toContain(PASSWORD)
    // Dos cuentas con la misma contraseña no comparten hash (sal distinta).
    await register('c@d.co')
    const hashes = (await pg.query<{ password_hash: string }>('SELECT password_hash FROM users')).rows.map((r) => r.password_hash)
    expect(new Set(hashes).size).toBe(2)
  })

  it('del token de sesión solo se guarda su hash', async () => {
    const res = await register('a@b.co')
    const token = cookieOf(res).split('=')[1]!
    const rows = (await pg.query<{ token_hash: string }>('SELECT token_hash FROM sessions')).rows
    expect(rows).toHaveLength(1)
    expect(rows[0]!.token_hash).not.toBe(token)
    expect(rows[0]!.token_hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it.each([
    ['correo inválido', { email: 'no-es-correo', password: PASSWORD }],
    ['contraseña corta', { email: 'a@b.co', password: 'corta' }],
    ['contraseña repetitiva', { email: 'a@b.co', password: 'aaaaaaaaaaaa' }],
    ['contraseña igual al correo', { email: 'abcdefghij@b.co', password: 'abcdefghij@b.co' }],
    ['sin contraseña', { email: 'a@b.co' }],
  ])('rechaza %s', async (_name, body) => {
    expect((await handleRegister(post('/api/auth/register', body))).status).toBe(400)
  })

  it('rechaza un correo ya registrado (aunque cambien mayúsculas)', async () => {
    await register('a@b.co')
    expect((await register('A@B.co')).status).toBe(409)
  })

  it('rechaza peticiones de otro sitio y cuerpos que no son JSON', async () => {
    expect((await register('a@b.co', PASSWORD, { origin: 'https://malo.example' })).status).toBe(403)
    const notJson = new Request(`${ORIGIN}/api/auth/register`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'text/plain' }, body: 'x' })
    expect((await handleRegister(notJson)).status).toBe(400)
  })

  it('limita los registros por IP', async () => {
    for (let i = 0; i < 10; i++) await register(`u${i}@b.co`)
    expect((await register('otro@b.co')).status).toBe(429)
  })
})

describe('inicio de sesión', () => {
  beforeEach(async () => {
    await register('ana@correo.com')
    await pg.query('DELETE FROM auth_attempts')
    await pg.query('DELETE FROM rate_counters')
  })

  it('entra con la contraseña correcta y la sesión funciona en /me', async () => {
    const res = await login('ANA@correo.com', PASSWORD)
    expect(res.status).toBe(200)
    const who = await me(cookieOf(res))
    expect(who.status).toBe(200)
    expect(((await who.json()) as { user: { email: string } }).user.email).toBe('ana@correo.com')
  })

  it('da el mismo error con contraseña incorrecta y con un correo que no existe', async () => {
    const wrong = await login('ana@correo.com', 'otra-clave-muy-larga')
    const unknown = await login('nadie@correo.com', 'otra-clave-muy-larga')
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(await wrong.json()).toEqual(await unknown.json())
  })

  it('bloquea tras 5 fallos, incluso con la contraseña correcta', async () => {
    for (let i = 0; i < 5; i++) expect((await login('ana@correo.com', 'incorrecta-incorrecta')).status).toBe(401)
    const locked = await login('ana@correo.com', PASSWORD)
    expect(locked.status).toBe(429)
    expect(locked.headers.get('retry-after')).toBe('900')
  })

  it('una ráfaga en paralelo no supera el límite de 5 fallos por correo', async () => {
    // Regresión de la pista 5: antes, comprobar y registrar eran dos pasos y una ráfaga colaba más de 5.
    const burst = await Promise.all(Array.from({ length: 12 }, () => login('ana@correo.com', 'incorrecta-incorrecta')))
    const statuses = burst.map((res) => res.status)
    expect(statuses.filter((s) => s === 401)).toHaveLength(5)
    expect(statuses.filter((s) => s === 429)).toHaveLength(7)
    // Una vez agotado el cupo, ni la contraseña correcta entra.
    expect((await login('ana@correo.com', PASSWORD)).status).toBe(429)
  })

  it('un inicio correcto reinicia el contador de fallos', async () => {
    for (let i = 0; i < 4; i++) await login('ana@correo.com', 'incorrecta-incorrecta')
    expect((await login('ana@correo.com', PASSWORD)).status).toBe(200)
    expect((await login('ana@correo.com', 'incorrecta-incorrecta')).status).toBe(401)
  })
})

describe('sesión', () => {
  it('sin cookie, con cookie falsa o vencida: 401', async () => {
    expect((await me()).status).toBe(401)
    expect((await me(`${SESSION_COOKIE}=inventada`)).status).toBe(401)

    const res = await register('a@b.co')
    await pg.query(`UPDATE sessions SET expires_at = now() - interval '1 minute'`)
    expect((await me(cookieOf(res))).status).toBe(401)
  })

  it('cerrar sesión invalida el token en el servidor y borra la cookie', async () => {
    const cookie = cookieOf(await register('a@b.co'))
    const out = await handleLogout(post('/api/auth/logout', {}, { cookie }))
    expect(out.status).toBe(204)
    expect(out.headers.getSetCookie()[0]).toMatch(/Max-Age=0/)
    expect((await me(cookie)).status).toBe(401)
  })

  it('al borrar un usuario se borran sus sesiones', async () => {
    await register('a@b.co')
    await pg.query('DELETE FROM users')
    expect((await pg.query('SELECT 1 FROM sessions')).rows).toHaveLength(0)
  })
})

describe('eliminar cuenta', () => {
  const del = (cookie: string | undefined, password: unknown, headers: Record<string, string> = {}) =>
    handleDeleteAccount(post('/api/auth/delete', { password }, { ...(cookie ? { cookie } : {}), ...headers }))

  it('con la contraseña correcta borra el usuario, sus sesiones y sus datos, y limpia la cookie', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    await register('beto@correo.com', PASSWORD, { 'x-real-ip': '5.5.5.5' })
    await pg.query(`INSERT INTO records (user_id, tbl, id, data, updated_at, seq) SELECT id, 'foods', 'f1', '{"id":"f1"}', 1, nextval('records_seq') FROM users`)

    const res = await del(cookie, PASSWORD)
    expect(res.status).toBe(204)
    expect(res.headers.getSetCookie()[0]).toMatch(/Max-Age=0/)
    expect((await pg.query(`SELECT 1 FROM users WHERE email = 'ana@correo.com'`)).rows).toHaveLength(0)
    expect((await me(cookie)).status).toBe(401)
    // Solo se borra lo de esa cuenta.
    expect((await pg.query('SELECT 1 FROM users')).rows).toHaveLength(1)
    expect((await pg.query('SELECT 1 FROM records')).rows).toHaveLength(1)
    expect((await login('ana@correo.com', PASSWORD)).status).toBe(401)
  })

  it('con una contraseña incorrecta no borra nada (y cuenta como intento fallido)', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    expect((await del(cookie, 'otra-clave-muy-larga')).status).toBe(401)
    expect((await pg.query('SELECT 1 FROM users')).rows).toHaveLength(1)
    for (let i = 0; i < 4; i++) await del(cookie, 'otra-clave-muy-larga')
    expect((await del(cookie, PASSWORD)).status).toBe(429) // bloqueada tras 5 fallos
    expect((await pg.query('SELECT 1 FROM users')).rows).toHaveLength(1)
  })

  it('exige sesión, contraseña y mismo sitio', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    expect((await del(undefined, PASSWORD)).status).toBe(401)
    expect((await del(cookie, '')).status).toBe(400)
    expect((await del(cookie, undefined)).status).toBe(400)
    expect((await del(cookie, PASSWORD, { origin: 'https://malo.example' })).status).toBe(403)
    expect((await pg.query('SELECT 1 FROM users')).rows).toHaveLength(1)
  })
})
