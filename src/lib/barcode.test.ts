import { describe, expect, it } from 'vitest'
import { cleanBarcode, isValidBarcode } from './barcode'

describe('códigos de barras', () => {
  it('acepta EAN-13, UPC-A y EAN-8 válidos', () => {
    expect(isValidBarcode('4006381333931')).toBe(true) // EAN-13
    expect(isValidBarcode('036000291452')).toBe(true) // UPC-A
    expect(isValidBarcode('96385074')).toBe(true) // EAN-8
  })

  it('rechaza dígito de control erróneo o longitud rara', () => {
    expect(isValidBarcode('4006381333932')).toBe(false)
    expect(isValidBarcode('12345')).toBe(false)
    expect(isValidBarcode('')).toBe(false)
  })

  it('ignora espacios y guiones al teclearlo', () => {
    expect(cleanBarcode('4006 3813-33931')).toBe('4006381333931')
    expect(isValidBarcode('4006 3813 33931')).toBe(true)
  })
})
