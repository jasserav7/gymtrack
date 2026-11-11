// Códigos de barras de productos (EAN-13, EAN-8, UPC-A). Lógica pura: sin cámara ni red.

/** Deja solo los dígitos ("7 501 055 ..." → "7501055..."). */
export function cleanBarcode(raw: string): string {
  return raw.replace(/\D+/g, '')
}

/** Dígito de control GS1 (EAN-13, EAN-8 y UPC-A comparten el mismo algoritmo). */
function checkDigitOk(code: string): boolean {
  const digits = [...code].map(Number)
  const check = digits.pop()!
  // Desde la derecha, los pesos alternan 3, 1, 3, 1…
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === check
}

/**
 * ¿Es un código de producto válido? Longitud 8, 12 o 13 y dígito de control correcto.
 * Sirve para descartar lecturas erróneas de la cámara y errores al teclearlo a mano.
 */
export function isValidBarcode(raw: string): boolean {
  const code = cleanBarcode(raw)
  return [8, 12, 13].includes(code.length) && checkDigitOk(code)
}
