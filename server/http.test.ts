import { describe, expect, it } from 'vitest'
import { readJson } from './http.ts'

const ORIGIN = 'https://gymtrack.test'

function jsonRequest(body: BodyInit, contentType = 'application/json'): Request {
  return new Request(`${ORIGIN}/api/x`, { method: 'POST', headers: { 'content-type': contentType }, body })
}

describe('readJson', () => {
  it('mide el tamaño en bytes UTF-8, no en caracteres', async () => {
    // 20 «á» ocupan 40 bytes: `String.length` (28) no basta para acotar el cuerpo.
    const body = JSON.stringify({ s: 'á'.repeat(20) })
    expect(body.length).toBeLessThanOrEqual(30)
    expect(await readJson(jsonRequest(body), 30)).toBeNull()
    expect(await readJson(jsonRequest(body), 100)).toEqual({ s: 'á'.repeat(20) })
  })

  it('rechaza cuerpos que no son UTF-8 válido', async () => {
    // {"a":<0xff>} — el 0xff no es un byte UTF-8 válido.
    const bad = new Uint8Array([0x7b, 0x22, 0x61, 0x22, 0x3a, 0xff, 0x7d])
    expect(await readJson(jsonRequest(bad))).toBeNull()
  })

  it('exige el tipo JSON y un objeto (no listas)', async () => {
    expect(await readJson(jsonRequest('{}', 'text/plain'))).toBeNull()
    expect(await readJson(jsonRequest('[]'))).toBeNull()
    expect(await readJson(jsonRequest('no es json'))).toBeNull()
    expect(await readJson(jsonRequest('{"a":1}'))).toEqual({ a: 1 })
  })
})
