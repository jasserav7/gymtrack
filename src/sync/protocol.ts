// Protocolo de sincronización: lo comparten la app y el servidor (solo tipos y constantes, sin DOM ni Dexie).

/** Tablas que se sincronizan y el campo que identifica cada registro. El temporizador de descanso no. */
export const SYNC_TABLES = [
  { name: 'settings', pk: 'id' },
  { name: 'foods', pk: 'id' },
  { name: 'mealEntries', pk: 'id' },
  { name: 'dayOverrides', pk: 'date' },
  { name: 'exercises', pk: 'id' },
  { name: 'templates', pk: 'id' },
  { name: 'sessions', pk: 'id' },
  { name: 'bodyLogs', pk: 'id' },
] as const

export type SyncTableName = (typeof SYNC_TABLES)[number]['name']

export const SYNC_TABLE_NAMES: readonly string[] = SYNC_TABLES.map((t) => t.name)

// Sin prototipo: si algún día `tbl` no pasara la validación, `PK_OF['__proto__']` no debe devolver nada heredado.
export const PK_OF: Record<string, string> = Object.assign(
  Object.create(null) as Record<string, string>,
  Object.fromEntries(SYNC_TABLES.map((t) => [t.name, t.pk])),
)

/** Un cambio: `data: null` significa «borrado». `updatedAt` en ms (reloj del dispositivo). */
export interface SyncChange {
  tbl: string
  id: string
  data: Record<string, unknown> | null
  updatedAt: number
}

export interface SyncRequest {
  /**
   * Cuenta para la que se preparó el lote. El servidor lo rechaza si la cookie es de otra cuenta (pestaña antigua).
   * Opcional: las versiones anteriores de la app no lo envían.
   */
  userId?: string
  /** Último cambio del servidor que este dispositivo ya aplicó (0 = nada). */
  cursor: number
  changes: SyncChange[]
}

export interface SyncResponse {
  /** Cambios del servidor posteriores al cursor (incluye los que acaba de enviar este dispositivo). */
  changes: SyncChange[]
  cursor: number
  /** Hay más cambios por descargar: pedir otra vez con el nuevo cursor. */
  hasMore: boolean
}

export const SYNC_LIMITS = {
  /** Cambios que acepta el servidor en una sola petición. */
  maxChanges: 500,
  /** Cambios que devuelve el servidor por página. */
  pageSize: 500,
  /** Tamaño máximo de un registro (JSON). */
  maxRecordBytes: 256 * 1024,
  /** Tamaño máximo del cuerpo de la petición. */
  maxBodyBytes: 2 * 1024 * 1024,
  /** Margen que se tolera a un reloj adelantado: no puede «ganar» siempre un dispositivo con la hora mal puesta. */
  maxClockSkewMs: 5 * 60 * 1000,
  /** Registros vivos (sin lápidas) que puede guardar una cuenta. */
  maxRecordsPerUser: 20_000,
  /** Filas totales por cuenta, incluidas las lápidas pendientes de purgar. */
  maxRowsPerUser: 25_000,
  /** Tamaño aproximado (bytes) de los datos vivos que puede guardar una cuenta. */
  maxBytesPerUser: 5 * 1024 * 1024,
  /** Tiempo que se conservan las lápidas del servidor para que otros dispositivos vean los borrados. */
  tombstoneRetentionDays: 30,
} as const
