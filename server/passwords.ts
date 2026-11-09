// Contraseñas: hash argon2id con sal (parámetros mínimos recomendados por OWASP: 19 MiB, 2 pasadas, 1 hilo).
import { hash, verify } from '@node-rs/argon2'

export const PASSWORD_MIN = 10
export const PASSWORD_MAX = 128

const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const

/** Unicode normalizado (NFKC) para que la misma contraseña escrita con otro teclado dé el mismo hash. */
const prepare = (password: string) => password.normalize('NFKC')

export function hashPassword(password: string): Promise<string> {
  return hash(prepare(password), OPTIONS)
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, prepare(password))
  } catch {
    return false
  }
}

let dummyHash: Promise<string> | undefined

/** Verifica contra un hash falso: así un correo que no existe tarda lo mismo que uno que sí (no revela cuentas por tiempo). */
export async function verifyDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword('contraseña-falsa-solo-para-igualar-tiempos')
  await verifyPassword(await dummyHash, password)
}

export function passwordError(password: unknown, email: string): string | null {
  if (typeof password !== 'string') return 'La contraseña es obligatoria.'
  if (password.length < PASSWORD_MIN) return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`
  if (password.length > PASSWORD_MAX) return `La contraseña no puede pasar de ${PASSWORD_MAX} caracteres.`
  if (password.toLowerCase() === email.toLowerCase()) return 'La contraseña no puede ser igual a tu correo.'
  if (new Set(password).size < 4) return 'Usa una contraseña menos repetitiva.'
  return null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** Correo normalizado (minúsculas, sin espacios) o null si no es válido. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email.length <= 254 && EMAIL.test(email) ? email : null
}
