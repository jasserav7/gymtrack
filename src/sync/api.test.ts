import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpTransport } from './api'

const request = { cursor: 0, changes: [] }

afterEach(() => vi.unstubAllGlobals())

describe('transporte de sincronización', () => {
  it('distingue la cuota agotada de un fallo de red', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify({ error: 'Has alcanzado el límite de almacenamiento de tu cuenta.' }), {
          status: 413,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    )
    await expect(httpTransport(request)).rejects.toMatchObject({
      kind: 'quota',
      message: expect.stringContaining('límite de almacenamiento'),
    })
  })

  it('reconoce que falta verificar el correo y no lo trata como un fallo reintentable', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify({ error: 'Confirma tu correo para poder sincronizar.', code: 'email_unverified' }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    )
    await expect(httpTransport(request)).rejects.toMatchObject({
      kind: 'unverified',
      message: expect.stringContaining('Confirma tu correo'),
    })
  })
})
