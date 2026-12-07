import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { GET, POST } from '../api/auth/[action].ts'
import { setDb, type Db } from './db.ts'
import { migrate } from './migrations.ts'

const pg = new PGlite()
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never }
const ORIGIN = 'https://gymtrack.test'

beforeAll(async () => {
  setDb(db)
  await migrate(db)
})

const post = (action: string, body: unknown = {}) =>
  POST(new Request(`${ORIGIN}/api/auth/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify(body) }))

describe('/api/auth/[action] (todas las rutas de auth en una función)', () => {
  it('reparte a cada manejador según la ruta', async () => {
    expect((await GET(new Request(`${ORIGIN}/api/auth/me`))).status).toBe(401) // handleMe: sin sesión
    expect((await post('login', { email: 'nadie.test@example.com', password: 'clave-larga-segura-1' })).status).toBe(401) // handleLogin
    expect((await post('register', { email: 'rutas.test@example.com', password: 'clave-larga-segura-1' })).status).toBe(201) // handleRegister
  })

  it('rutas desconocidas dan 404 y métodos equivocados 405', async () => {
    expect((await post('inexistente')).status).toBe(404)
    expect((await post('constructor')).status).toBe(404) // no se confunde con propiedades del objeto
    expect((await post('me')).status).toBe(405)
    expect((await GET(new Request(`${ORIGIN}/api/auth/login`))).status).toBe(405)
  })
})
