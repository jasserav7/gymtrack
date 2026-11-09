// Acceso a Postgres (Neon). Una interfaz mínima para poder probar con un Postgres en memoria (PGlite).
import { neon } from '@neondatabase/serverless'

export type Row = Record<string, unknown>

export interface Db {
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>
}

let current: Db | undefined

/** Solo para tests: sustituye la conexión real. */
export function setDb(db: Db | undefined): void {
  current = db
}

export function getDb(): Db {
  if (current) return current
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Falta la variable de entorno DATABASE_URL.')
  const sql = neon(url)
  current = {
    query: async <T extends Row = Row>(text: string, params: unknown[] = []) => (await sql.query(text, params)) as T[],
  }
  return current
}
