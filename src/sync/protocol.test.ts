import { describe, expect, it } from 'vitest'
import { PK_OF, SYNC_TABLES } from './protocol'

describe('PK_OF', () => {
  it('mapea cada tabla sincronizada a su clave primaria', () => {
    for (const t of SYNC_TABLES) expect(PK_OF[t.name]).toBe(t.pk)
  })

  it('no hereda del prototipo: una tabla desconocida no devuelve nada', () => {
    expect(Object.getPrototypeOf(PK_OF)).toBeNull()
    expect((PK_OF as Record<string, unknown>)['__proto__']).toBeUndefined()
    expect((PK_OF as Record<string, unknown>).constructor).toBeUndefined()
  })
})
