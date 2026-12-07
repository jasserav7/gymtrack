const INT = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

/** Entero con punto de miles también en cifras de 4 dígitos («3.150»), como se escribe en LatAm. */
export function formatInt(n: number): string {
  return INT.format(Math.round(n))
}
