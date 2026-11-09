import { describe, expect, it } from 'vitest'
import { isIOSDevice, isIOSSafari } from './platform'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36'
const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15'

describe('platform', () => {
  it('detecta iPhone/iPad', () => {
    expect(isIOSDevice(IPHONE_SAFARI, 'iPhone', 5)).toBe(true)
    expect(isIOSDevice(IPHONE_CHROME, 'iPhone', 5)).toBe(true)
  })

  it('detecta iPadOS que se hace pasar por Mac, pero no un Mac real', () => {
    expect(isIOSDevice(MAC_SAFARI, 'MacIntel', 5)).toBe(true)
    expect(isIOSDevice(MAC_SAFARI, 'MacIntel', 0)).toBe(false)
  })

  it('Android no es iOS', () => {
    expect(isIOSDevice(ANDROID, 'Linux armv8l', 5)).toBe(false)
  })

  it('distingue Safari de otros navegadores en iOS', () => {
    expect(isIOSSafari(IPHONE_SAFARI)).toBe(true)
    expect(isIOSSafari(IPHONE_CHROME)).toBe(false)
  })
})
