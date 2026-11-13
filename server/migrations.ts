// Esquema de la base de datos. Cada migración se aplica una sola vez (queda anotada en schema_migrations).
// Una sentencia por elemento: el driver HTTP de Neon no admite varias a la vez.
import type { Db } from './db.ts'

interface Migration {
  id: string
  statements: string[]
}

export const MIGRATIONS: Migration[] = [
  {
    id: '001_auth',
    statements: [
      `CREATE TABLE users (
         id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
         email text NOT NULL UNIQUE,
         password_hash text NOT NULL,
         created_at timestamptz NOT NULL DEFAULT now()
       )`,
      // Solo se guarda el hash SHA-256 del token: con la tabla filtrada no se puede iniciar sesión.
      `CREATE TABLE sessions (
         token_hash text PRIMARY KEY,
         user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         created_at timestamptz NOT NULL DEFAULT now(),
         expires_at timestamptz NOT NULL
       )`,
      `CREATE INDEX sessions_user_idx ON sessions (user_id)`,
      // Intentos fallidos / registros, para limitar la frecuencia (por correo y por IP, ambos con hash).
      `CREATE TABLE auth_attempts (
         id bigserial PRIMARY KEY,
         bucket text NOT NULL,
         created_at timestamptz NOT NULL DEFAULT now()
       )`,
      `CREATE INDEX auth_attempts_bucket_idx ON auth_attempts (bucket, created_at)`,
    ],
  },
  {
    id: '002_sync',
    statements: [
      `CREATE SEQUENCE records_seq`,
      // Un registro por (usuario, tabla, id). data = null es un borrado (se conserva para propagarlo a otros dispositivos).
      `CREATE TABLE records (
         user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         tbl text NOT NULL,
         id text NOT NULL,
         data jsonb,
         updated_at bigint NOT NULL,
         seq bigint NOT NULL,
         PRIMARY KEY (user_id, tbl, id)
       )`,
      `CREATE INDEX records_user_seq_idx ON records (user_id, seq)`,
    ],
  },
  {
    id: '003_email_tokens',
    statements: [
      `ALTER TABLE users ADD COLUMN email_verified_at timestamptz`,
      // Decisión del dueño: las cuentas que ya existían (él y sus amigos) cuentan como verificadas.
      `UPDATE users SET email_verified_at = now()`,
      // Enlaces de un solo uso (verificar correo / restablecer contraseña). Solo se guarda el hash SHA-256 del token.
      `CREATE TABLE email_tokens (
         token_hash text PRIMARY KEY,
         user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         purpose text NOT NULL CHECK (purpose IN ('verify', 'reset')),
         email text NOT NULL,
         created_at timestamptz NOT NULL DEFAULT now(),
         expires_at timestamptz NOT NULL,
         used_at timestamptz
       )`,
      `CREATE INDEX email_tokens_user_idx ON email_tokens (user_id, purpose)`,
    ],
  },
  {
    id: '004_auth_hardening',
    statements: [
      // Versión de la contraseña con la que se creó cada sesión. Al cambiarla o restablecerla sube,
      // y las sesiones viejas dejan de valer aunque su INSERT llegue después del DELETE de revocación.
      `ALTER TABLE users ADD COLUMN credential_version integer NOT NULL DEFAULT 0`,
      `ALTER TABLE sessions ADD COLUMN credential_version integer NOT NULL DEFAULT 0`,
      // Contador atómico por bucket (correo, IP, usuario). Una sola sentencia incrementa y devuelve el total,
      // así una ráfaga en paralelo no puede colarse entre la comprobación y el registro.
      `CREATE TABLE rate_counters (
         bucket text PRIMARY KEY,
         window_start timestamptz NOT NULL DEFAULT now(),
         count integer NOT NULL DEFAULT 0
       )`,
      `CREATE INDEX rate_counters_window_idx ON rate_counters (window_start)`,
    ],
  },
  {
    id: '005_sync_quota',
    statements: [
      // Momento en que el servidor aceptó el registro. `updated_at` es el reloj del cliente y puede ser
      // antiguo (o venir mal): no sirve para decidir cuándo caduca una lápida.
      `ALTER TABLE records ADD COLUMN updated_server_at timestamptz NOT NULL DEFAULT now()`,
      // La purga periódica busca lápidas viejas: el índice parcial evita recorrer toda la tabla.
      `CREATE INDEX records_tombstones_idx ON records (updated_server_at) WHERE data IS NULL`,
    ],
  },
  {
    id: '006_usda_cache',
    statements: [
      // Búsquedas repetidas: se guardan un día para no gastar la cuota compartida de USDA.
      `CREATE TABLE usda_cache (
         query text PRIMARY KEY,
         foods jsonb NOT NULL,
         fetched_at timestamptz NOT NULL DEFAULT now()
       )`,
      `CREATE INDEX usda_cache_fetched_idx ON usda_cache (fetched_at)`,
    ],
  },
]

/** Aplica las migraciones pendientes y devuelve los ids que aplicó. */
export async function migrate(db: Db): Promise<string[]> {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`)
  const done = new Set((await db.query<{ id: string }>(`SELECT id FROM schema_migrations`)).map((r) => r.id))
  const applied: string[] = []
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue
    for (const statement of m.statements) await db.query(statement)
    await db.query(`INSERT INTO schema_migrations (id) VALUES ($1)`, [m.id])
    applied.push(m.id)
  }
  return applied
}
