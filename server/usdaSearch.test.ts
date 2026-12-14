import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleRegister } from './authHandlers.ts'
import { setDb, type Db } from './db.ts'
import { migrate } from './migrations.ts'
import { SESSION_COOKIE } from './sessions.ts'
import { handleUsdaSearch } from './usda.ts'

const pg = new PGlite()
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never }
const ORIGIN = 'https://gymtrack.test'
const PASSWORD = 'clave-larga-segura-1'

const USDA_BODY = {
  foods: [
    {
      fdcId: 1,
      description: 'Chicken, breast, cooked',
      foodNutrients: [
        { nutrientNumber: '208', value: 165 },
        { nutrientNumber: '203', value: 31 },
        { nutrientNumber: '204', value: 3.6 },
        { nutrientNumber: '205', value: 0 },
      ],
    },
  ],
}

async function signUp(email: string, ip: string): Promise<string> {
  const res = await handleRegister(
    new Request(`${ORIGIN}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': ip },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  )
  await pg.query('UPDATE users SET email_verified_at = now() WHERE email = $1', [email])
  return (res.headers.getSetCookie().find((c) => c.startsWith(SESSION_COOKIE)) ?? '').split(';')[0]!
}

const search = (cookie: string, q: string) =>
  handleUsdaSearch(new Request(`${ORIGIN}/api/foods/usda?q=${encodeURIComponent(q)}`, { headers: { cookie } }))

let ana: string
let beto: string

beforeAll(async () => {
  process.env.USDA_API_KEY = 'clave-de-prueba'
  setDb(db)
  await migrate(db)
})
afterAll(() => {
  setDb(undefined)
  delete process.env.USDA_API_KEY
})
afterEach(() => vi.unstubAllGlobals())
beforeEach(async () => {
  await pg.query('DELETE FROM users')
  await pg.query('DELETE FROM auth_attempts')
  await pg.query('DELETE FROM rate_counters')
  await pg.query('DELETE FROM usda_cache')
  ana = await signUp('ana@correo.com', '10.0.0.1')
  beto = await signUp('beto@correo.com', '10.0.0.2')
})

describe('búsqueda USDA', () => {
  it('una búsqueda repetida sale de caché y no vuelve a llamar a USDA', async () => {
    const fetchMock = vi.fn(async (_url: URL, _init?: RequestInit) => new Response(JSON.stringify(USDA_BODY), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const first = await search(ana, 'pechuga de pollo')
    expect(first.status).toBe(200)
    const second = await search(beto, 'Pechuga de pollo') // misma consulta normalizada, otra cuenta
    expect(second.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await second.json()).toEqual({ foods: [{ id: 'usda-1', name: 'Chicken, breast, cooked', per100: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 } }] })

    // La clave viaja en la URL: no debe seguir una redirección a otro host.
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ redirect: 'error' })
  })

  it('el tope global de USDA se comparte entre cuentas', async () => {
    await pg.query(
      `INSERT INTO rate_counters (bucket, window_start, count) VALUES ('usda:global:minute', now(), 999)`,
    )
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(USDA_BODY), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const res = await search(ana, 'algo nuevo')
    expect(res.status).toBe(429)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('una cuenta no pasa de 100 consultas nuevas por hora; las de caché siguen funcionando', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(USDA_BODY), { status: 200 })))
    expect((await search(ana, 'arroz')).status).toBe(200)
    await pg.query(`UPDATE rate_counters SET count = 100 WHERE bucket LIKE 'usda:hour:%'`)

    expect((await search(ana, 'algo nuevo')).status).toBe(429)
    expect((await search(ana, 'arroz')).status).toBe(200) // en caché
    expect((await search(beto, 'algo nuevo')).status).toBe(200) // otra cuenta
  })

  it('el tope global por hora queda por debajo de la cuota de la clave', async () => {
    await pg.query(`INSERT INTO rate_counters (bucket, window_start, count) VALUES ('usda:global:hour', now(), 800)`)
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(USDA_BODY), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect((await search(ana, 'algo nuevo')).status).toBe(429)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('si USDA falla, el turno global no se gasta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('caído', { status: 500 })))
    expect((await search(ana, 'arroz')).status).toBe(502)

    const [row] = (
      await pg.query<{ count: string }>(`SELECT coalesce(sum(count), 0)::text AS count FROM rate_counters WHERE bucket = 'usda:global:minute'`)
    ).rows
    expect(Number(row!.count)).toBe(0)
  })
})
