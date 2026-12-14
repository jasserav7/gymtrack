import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { handleChangePassword, handleLogin, handleMe, handleRegister } from './authHandlers.ts'
import { setDb, type Db, type Row } from './db.ts'
import { migrate } from './migrations.ts'
import { SESSION_COOKIE } from './sessions.ts'

const pg = new PGlite()
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never }
const ORIGIN = 'https://gymtrack.test'
const PASSWORD = 'clave-larga-segura-1'
const NEW_PASSWORD = 'otra-clave-nueva-2'

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': '1.2.3.4', ...headers },
    body: JSON.stringify(body),
  })
}

const cookieOf = (res: Response) => (res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`)) ?? '').split(';')[0]!
const register = (email: string) => handleRegister(post('/api/auth/register', { email, password: PASSWORD }, { 'x-real-ip': email }))
const login = (email: string, password: string) => handleLogin(post('/api/auth/login', { email, password }))
const change = (cookie: string | undefined, body: unknown, headers: Record<string, string> = {}) =>
  handleChangePassword(post('/api/auth/change-password', body, { ...(cookie ? { cookie } : {}), ...headers }))
const alive = async (cookie: string) => (await handleMe(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie } }))).status === 200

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

describe('cambiar contraseña', () => {
  it('con la actual correcta cambia la clave y cierra las demás sesiones, no esta', async () => {
    const here = cookieOf(await register('ana@correo.com'))
    const other = cookieOf(await login('ana@correo.com', PASSWORD))
    expect(await alive(here)).toBe(true)
    expect(await alive(other)).toBe(true)

    expect((await change(here, { current: PASSWORD, next: NEW_PASSWORD })).status).toBe(200)
    expect(await alive(here)).toBe(true)
    expect(await alive(other)).toBe(false)
    expect((await login('ana@correo.com', PASSWORD)).status).toBe(401)
    expect((await login('ana@correo.com', NEW_PASSWORD)).status).toBe(200)
    const [row] = (await pg.query<{ password_hash: string }>('SELECT password_hash FROM users')).rows
    expect(row!.password_hash.startsWith('$argon2id$')).toBe(true)
  })

  it('un login que empezó antes del cambio de contraseña no crea una sesión válida', async () => {
    // Misma carrera que con el restablecimiento: el INSERT de la sesión no puede sobrevivir a la versión nueva.
    const here = cookieOf(await register('ana@correo.com'))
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
      const loginP = login('ana@correo.com', PASSWORD)
      await reachedP
      expect((await change(here, { current: PASSWORD, next: NEW_PASSWORD })).status).toBe(200)
      releaseOnce()
      expect((await loginP).status).toBe(401)
    } finally {
      releaseOnce()
      setDb(db)
    }
    expect(await alive(here)).toBe(true)
  })

  it('si la clave se restableció mientras tanto, el cambio no la pisa', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    let armed = true
    const gated: Db = {
      query: async <T extends Row = Row>(text: string, params?: unknown[]) => {
        // Justo antes de escribir: otra petición deja una clave distinta (lo que hace el restablecimiento).
        if (armed && /UPDATE users SET password_hash/.test(text)) {
          armed = false
          await db.query(`UPDATE users SET password_hash = 'la-del-restablecimiento', credential_version = credential_version + 1`)
        }
        return db.query<T>(text, params)
      },
    }
    setDb(gated)
    try {
      expect((await change(cookie, { current: PASSWORD, next: NEW_PASSWORD })).status).toBe(409)
    } finally {
      setDb(db)
    }
    const [row] = (await pg.query<{ password_hash: string }>('SELECT password_hash FROM users')).rows
    expect(row!.password_hash).toBe('la-del-restablecimiento')
  })

  it('con una actual incorrecta no cambia nada y cuenta como intento fallido (bloquea a los 5)', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    for (let i = 0; i < 5; i++) expect((await change(cookie, { current: 'equivocada-equivocada', next: NEW_PASSWORD })).status).toBe(401)
    expect((await change(cookie, { current: PASSWORD, next: NEW_PASSWORD })).status).toBe(429)
    // Ese límite es de la cuenta con sesión: no impide iniciar sesión.
    expect((await login('ana@correo.com', PASSWORD)).status).toBe(200)
  })

  it('rechaza la contraseña nueva floja, repetida o igual a la actual', async () => {
    const cookie = cookieOf(await register('ana@correo.com'))
    expect((await change(cookie, { current: PASSWORD, next: 'corta' })).status).toBe(400)
    expect((await change(cookie, { current: PASSWORD, next: 'aaaaaaaaaaaa' })).status).toBe(400)
    expect((await change(cookie, { current: PASSWORD, next: 'ana@correo.com' })).status).toBe(400)
    expect((await change(cookie, { current: PASSWORD, next: PASSWORD })).status).toBe(400)
    expect((await change(cookie, { current: PASSWORD })).status).toBe(400)
    expect((await change(cookie, { next: NEW_PASSWORD })).status).toBe(400)
    expect((await login('ana@correo.com', PASSWORD)).status).toBe(200)
  })

  it('exige sesión y mismo sitio, y solo toca la cuenta de la sesión', async () => {
    const ana = cookieOf(await register('ana@correo.com'))
    await register('beto@correo.com')
    expect((await change(undefined, { current: PASSWORD, next: NEW_PASSWORD })).status).toBe(401)
    expect((await change(ana, { current: PASSWORD, next: NEW_PASSWORD }, { origin: 'https://malo.example' })).status).toBe(403)
    expect((await change(ana, { current: PASSWORD, next: NEW_PASSWORD })).status).toBe(200)
    expect((await login('beto@correo.com', PASSWORD)).status).toBe(200)
  })
})
