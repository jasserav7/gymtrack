import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { SYNC_LIMITS, type SyncChange, type SyncResponse } from '../src/sync/protocol.ts'
import { handleRegister } from './authHandlers.ts'
import { setDb, type Db } from './db.ts'
import { migrate } from './migrations.ts'
import { SESSION_COOKIE } from './sessions.ts'
import { handleSync } from './syncHandler.ts'

const pg = new PGlite()
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never }
const ORIGIN = 'https://gymtrack.test'
const PASSWORD = 'clave-larga-segura-1'

async function signUp(email: string, ip: string): Promise<string> {
  const res = await handleRegister(
    new Request(`${ORIGIN}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': ip },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  )
  return (res.headers.getSetCookie().find((c) => c.startsWith(SESSION_COOKIE)) ?? '').split(';')[0]!
}

const sync = (cookie: string | undefined, body: unknown, headers: Record<string, string> = {}) =>
  handleSync(
    new Request(`${ORIGIN}/api/sync`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...(cookie ? { cookie } : {}), ...headers },
      body: JSON.stringify(body),
    }),
  )

const ok = async (cookie: string, cursor: number, changes: SyncChange[] = []) => {
  const res = await sync(cookie, { cursor, changes })
  expect(res.status).toBe(200)
  return (await res.json()) as SyncResponse
}

const food = (id: string, name: string, updatedAt: number): SyncChange => ({ tbl: 'foods', id, updatedAt, data: { id, name, updatedAt } })
const bigFood = (id: string, size: number, updatedAt = 1): SyncChange => ({ tbl: 'foods', id, updatedAt, data: { id, name: 'x'.repeat(size), updatedAt } })

let ana: string
let beto: string

beforeAll(async () => {
  setDb(db)
  await migrate(db)
})
afterAll(() => setDb(undefined))
beforeEach(async () => {
  await pg.query('DELETE FROM users')
  await pg.query('DELETE FROM auth_attempts')
  await pg.query('DELETE FROM rate_counters')
  ana = await signUp('ana@correo.com', '10.0.0.1')
  beto = await signUp('beto@correo.com', '10.0.0.2')
  // Los tests parten de cuentas que ya abrieron el enlace del correo; el caso sin verificar tiene su propio test.
  await pg.query('UPDATE users SET email_verified_at = now()')
})

describe('sincronización: subir y bajar', () => {
  it('lo que sube un dispositivo lo baja otro con cursor 0', async () => {
    await ok(ana, 0, [food('f1', 'Arroz', 100), food('f2', 'Pollo', 100)])
    const other = await ok(ana, 0)
    expect(other.changes.map((c) => c.id).sort()).toEqual(['f1', 'f2'])
    expect(other.changes[0]!.data).toMatchObject({ name: expect.any(String) })
    expect(other.hasMore).toBe(false)
  })

  it('con el cursor solo se reciben los cambios nuevos', async () => {
    const first = await ok(ana, 0, [food('f1', 'Arroz', 100)])
    await ok(ana, first.cursor, [food('f2', 'Pollo', 100)])
    const next = await ok(ana, first.cursor)
    expect(next.changes.map((c) => c.id)).toEqual(['f2'])
    expect((await ok(ana, next.cursor)).changes).toEqual([])
  })

  it('gana el cambio más reciente, venga en el orden que venga', async () => {
    await ok(ana, 0, [food('f1', 'Nuevo', 200)])
    await ok(ana, 0, [food('f1', 'Viejo', 100)]) // llega tarde pero es anterior: se ignora
    expect((await ok(ana, 0)).changes[0]!.data).toMatchObject({ name: 'Nuevo' })
    await ok(ana, 0, [food('f1', 'Más nuevo', 300)])
    expect((await ok(ana, 0)).changes[0]!.data).toMatchObject({ name: 'Más nuevo' })
  })

  it('un borrado se propaga y no lo revive un cambio anterior', async () => {
    await ok(ana, 0, [food('f1', 'Arroz', 100)])
    await ok(ana, 0, [{ tbl: 'foods', id: 'f1', data: null, updatedAt: 200 }])
    await ok(ana, 0, [food('f1', 'Arroz', 150)])
    const all = await ok(ana, 0)
    expect(all.changes).toHaveLength(1)
    expect(all.changes[0]!.data).toBeNull()
  })

  it('un reloj adelantado no puede imponerse para siempre', async () => {
    const res = await ok(ana, 0, [food('f1', 'Futuro', Date.now() + 10 * 24 * 3600 * 1000)])
    expect(res.changes[0]!.updatedAt).toBeLessThanOrEqual(Date.now() + SYNC_LIMITS.maxClockSkewMs + 1000)
  })

  it('pagina cuando hay más cambios que el tamaño de página', async () => {
    const many = Array.from({ length: SYNC_LIMITS.maxChanges }, (_, i) => food(`a${i}`, 'x', 1))
    await ok(ana, 0, many)
    await ok(ana, 0, [food('extra1', 'x', 1), food('extra2', 'x', 1)])
    const page1 = await ok(ana, 0)
    expect(page1.changes).toHaveLength(SYNC_LIMITS.pageSize)
    expect(page1.hasMore).toBe(true)
    const page2 = await ok(ana, page1.cursor)
    expect(page2.changes).toHaveLength(2)
    expect(page2.hasMore).toBe(false)
  })

  it('acepta el mismo registro repetido en una petición (queda el más reciente)', async () => {
    await ok(ana, 0, [food('f1', 'A', 100), food('f1', 'B', 200), food('f1', 'C', 150)])
    expect((await ok(ana, 0)).changes[0]!.data).toMatchObject({ name: 'B' })
  })
})

describe('sincronización: aislamiento entre usuarios', () => {
  it('cada usuario solo ve sus datos', async () => {
    await ok(ana, 0, [food('f1', 'De Ana', 100)])
    await ok(beto, 0, [food('f1', 'De Beto', 100)]) // mismo id, otra cuenta: no se pisan
    expect((await ok(ana, 0)).changes.map((c) => c.data)).toEqual([expect.objectContaining({ name: 'De Ana' })])
    expect((await ok(beto, 0)).changes.map((c) => c.data)).toEqual([expect.objectContaining({ name: 'De Beto' })])
  })

  it('un borrado de un usuario no afecta al otro', async () => {
    await ok(ana, 0, [food('f1', 'x', 100)])
    await ok(beto, 0, [food('f1', 'x', 100)])
    await ok(beto, 0, [{ tbl: 'foods', id: 'f1', data: null, updatedAt: 500 }])
    expect((await ok(ana, 0)).changes[0]!.data).not.toBeNull()
  })

  it('al borrar la cuenta se borran sus datos', async () => {
    await ok(ana, 0, [food('f1', 'x', 100)])
    await pg.query(`DELETE FROM users WHERE email = 'ana@correo.com'`)
    expect((await pg.query('SELECT 1 FROM records')).rows).toHaveLength(0)
  })
})

describe('sincronización: seguridad y validación', () => {
  it('exige sesión', async () => {
    expect((await sync(undefined, { cursor: 0, changes: [] })).status).toBe(401)
    expect((await sync(`${SESSION_COOKIE}=inventada`, { cursor: 0, changes: [] })).status).toBe(401)
  })

  it('rechaza peticiones de otro sitio', async () => {
    expect((await sync(ana, { cursor: 0, changes: [] }, { origin: 'https://malo.example' })).status).toBe(403)
  })

  it.each([
    ['tabla desconocida', { tbl: 'users', id: 'x', data: { id: 'x' }, updatedAt: 1 }],
    ['id vacío', { tbl: 'foods', id: '', data: { id: '' }, updatedAt: 1 }],
    ['id que no coincide con los datos', { tbl: 'foods', id: 'a', data: { id: 'b' }, updatedAt: 1 }],
    ['fecha negativa', { tbl: 'foods', id: 'a', data: { id: 'a' }, updatedAt: -1 }],
    ['fecha no numérica', { tbl: 'foods', id: 'a', data: { id: 'a' }, updatedAt: 'ayer' }],
    ['datos que son una lista', { tbl: 'foods', id: 'a', data: [], updatedAt: 1 }],
    ['registro enorme', { tbl: 'foods', id: 'a', data: { id: 'a', x: 'y'.repeat(SYNC_LIMITS.maxRecordBytes) }, updatedAt: 1 }],
    ['id con carácter nulo', { tbl: 'foods', id: 'a\u0000b', data: { id: 'a\u0000b' }, updatedAt: 1 }],
    ['datos con carácter nulo', { tbl: 'foods', id: 'a', data: { id: 'a', name: 'x\u0000y' }, updatedAt: 1 }],
  ])('rechaza %s', async (_name, change) => {
    expect((await sync(ana, { cursor: 0, changes: [change] })).status).toBe(400)
    expect((await ok(ana, 0)).changes).toEqual([]) // y no guarda nada
  })

  it('rechaza cursores y listas no válidos', async () => {
    expect((await sync(ana, { cursor: -1, changes: [] })).status).toBe(400)
    expect((await sync(ana, { cursor: 'x', changes: [] })).status).toBe(400)
    expect((await sync(ana, { cursor: 0, changes: 'no' })).status).toBe(400)
    const tooMany = Array.from({ length: SYNC_LIMITS.maxChanges + 1 }, (_, i) => food(`f${i}`, 'x', 1))
    expect((await sync(ana, { cursor: 0, changes: tooMany })).status).toBe(400)
  })

  it('las dayOverrides se identifican por su fecha y las settings por «main»', async () => {
    const res = await ok(ana, 0, [
      { tbl: 'dayOverrides', id: '2026-11-09', data: { date: '2026-11-09', dayType: 'entreno' }, updatedAt: 1 },
      { tbl: 'settings', id: 'main', data: { id: 'main' }, updatedAt: 1 },
    ])
    expect(res.changes).toHaveLength(2)
  })
})

describe('sincronización: correo sin verificar', () => {
  it('no guarda ni devuelve nada hasta verificar; después sincroniza con normalidad', async () => {
    const cookie = await signUp('sinverificar@correo.com', '10.0.0.9')
    const blocked = await sync(cookie, { cursor: 0, changes: [food('f1', 'Arroz', 100)] })
    expect(blocked.status).toBe(403)
    expect(await blocked.json()).toMatchObject({ code: 'email_unverified' })
    expect((await pg.query('SELECT 1 FROM records')).rows).toHaveLength(0)

    // Abrir el enlace del correo marca la cuenta como verificada.
    await pg.query(`UPDATE users SET email_verified_at = now() WHERE email = 'sinverificar@correo.com'`)
    const res = await ok(cookie, 0, [food('f1', 'Arroz', 100)])
    expect(res.changes.map((c) => c.id)).toEqual(['f1'])
  })
})

describe('sincronización: cuota por cuenta', () => {
  it('rechaza cuando se supera el máximo de registros y no guarda nada', async () => {
    await pg.query(
      `INSERT INTO records (user_id, tbl, id, data, updated_at, seq)
       SELECT (SELECT id FROM users WHERE email = 'ana@correo.com'), 'foods', 'f-' || g::text,
              jsonb_build_object('id', 'f-' || g::text), 1, nextval('records_seq')
       FROM generate_series(1, $1) g`,
      [SYNC_LIMITS.maxRecordsPerUser],
    )
    const res = await sync(ana, { cursor: 0, changes: [food('extra', 'x', 2)] })
    expect(res.status).toBe(413)
    expect((await res.json()).error).toMatch(/límite de almacenamiento/)
    const [row] = (await pg.query<{ n: string }>('SELECT count(*)::text AS n FROM records')).rows
    expect(Number(row!.n)).toBe(SYNC_LIMITS.maxRecordsPerUser)
  })

  it('permite borrar aunque la cuenta esté al límite', async () => {
    await pg.query(
      `INSERT INTO records (user_id, tbl, id, data, updated_at, seq)
       SELECT (SELECT id FROM users WHERE email = 'ana@correo.com'), 'foods', 'f-' || g::text,
              jsonb_build_object('id', 'f-' || g::text), 1, nextval('records_seq')
       FROM generate_series(1, $1) g`,
      [SYNC_LIMITS.maxRecordsPerUser],
    )
    const res = await sync(ana, { cursor: 0, changes: [{ tbl: 'foods', id: 'f-1', data: null, updatedAt: 2 }] })
    expect(res.status).toBe(200)
  })

  it('rechaza cuando se supera el tamaño máximo y no guarda nada', async () => {
    const [user] = (await pg.query<{ id: string }>("SELECT id FROM users WHERE email = 'ana@correo.com'")).rows
    const payload = { id: 'big', name: 'x'.repeat(240_000), updatedAt: 1 }
    for (let i = 0; i < 88; i++) {
      await pg.query(
        `INSERT INTO records (user_id, tbl, id, data, updated_at, seq) VALUES ($1, 'foods', $2, $3::jsonb, 1, nextval('records_seq'))`,
        [user!.id, `b-${i}`, JSON.stringify({ ...payload, id: `b-${i}` })],
      )
    }
    const res = await sync(ana, { cursor: 0, changes: [bigFood('over', 120_000, 2)] })
    expect(res.status).toBe(413)
    expect((await ok(ana, 0)).changes.filter((c) => c.id === 'over')).toEqual([])
  })

  it('la cuota es por cuenta: no afecta a otros usuarios', async () => {
    await pg.query(
      `INSERT INTO records (user_id, tbl, id, data, updated_at, seq)
       SELECT (SELECT id FROM users WHERE email = 'ana@correo.com'), 'foods', 'f-' || g::text,
              jsonb_build_object('id', 'f-' || g::text), 1, nextval('records_seq')
       FROM generate_series(1, $1) g`,
      [SYNC_LIMITS.maxRecordsPerUser],
    )
    expect((await sync(ana, { cursor: 0, changes: [food('extra', 'x', 2)] })).status).toBe(413)
    expect((await sync(beto, { cursor: 0, changes: [food('b1', 'ok', 2)] })).status).toBe(200)
  })

  it('también limita las lápidas acumuladas', async () => {
    await pg.query(
      `INSERT INTO records (user_id, tbl, id, data, updated_at, seq)
       SELECT (SELECT id FROM users WHERE email = 'ana@correo.com'), 'foods', 't-' || g::text,
              NULL, 1, nextval('records_seq')
       FROM generate_series(1, $1) g`,
      [SYNC_LIMITS.maxRowsPerUser],
    )
    const res = await sync(ana, { cursor: 0, changes: [{ tbl: 'foods', id: 'nueva', data: null, updatedAt: 2 }] })
    expect(res.status).toBe(413)
  })

  it('purga las lápidas viejas del servidor, pero no las recientes', async () => {
    const [user] = (await pg.query<{ id: string }>("SELECT id FROM users WHERE email = 'ana@correo.com'")).rows
    const old = Date.now() - 31 * 24 * 3600 * 1000
    // Lápida con fecha de cliente antigua pero aceptada ahora: no debe borrarse (el reloj del cliente no manda).
    await pg.query(
      `INSERT INTO records (user_id, tbl, id, data, updated_at, seq) VALUES ($1, 'foods', 'recent', NULL, $2, nextval('records_seq'))`,
      [user!.id, old],
    )
    await pg.query(
      `INSERT INTO records (user_id, tbl, id, data, updated_at, updated_server_at, seq)
       VALUES ($1, 'foods', 'gone', NULL, 1, now() - interval '31 days', nextval('records_seq'))`,
      [user!.id],
    )
    expect((await sync(ana, { cursor: 0, changes: [] })).status).toBe(200)
    const rows = (await pg.query<{ id: string }>('SELECT id FROM records ORDER BY id')).rows.map((r) => r.id)
    expect(rows).toEqual(['recent'])
  })
})
