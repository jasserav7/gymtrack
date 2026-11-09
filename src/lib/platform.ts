/** Detección de plataforma (pura, recibe los valores del navegador para poder probarla). */

/** iPhone, iPad e iPod; incluye iPadOS 13+ que se anuncia como Mac con pantalla táctil. */
export function isIOSDevice(userAgent: string, platform: string, maxTouchPoints: number): boolean {
  if (/iphone|ipad|ipod/i.test(userAgent)) return true
  return platform === 'MacIntel' && maxTouchPoints > 1
}

/** Chrome/Firefox/Edge en iOS no ofrecen "Añadir a pantalla de inicio" igual que Safari; las instrucciones cambian. */
export function isIOSSafari(userAgent: string): boolean {
  return /safari/i.test(userAgent) && !/crios|fxios|edgios|opios/i.test(userAgent)
}
