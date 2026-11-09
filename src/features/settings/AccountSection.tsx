import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { useSync } from '../../sync/SyncContext'

/** «hace 3 min» a partir de una marca de tiempo. */
function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (s < 45) return 'hace unos segundos'
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  return `hace ${Math.round(s / 3600)} h`
}

/** Cuenta con la que se inició sesión, estado de la sincronización y cierre de sesión. */
export function AccountSection() {
  const { user, offline, signOut } = useAuth()
  const { status, lastSyncAt, error, syncNow } = useSync()
  const [busy, setBusy] = useState(false)
  if (!user) return null

  return (
    <section className="card space-y-3" aria-labelledby="s-account">
      <h2 id="s-account" className="font-semibold">
        Cuenta
      </h2>
      <p className="text-sm text-zinc-300">
        Sesión iniciada como <strong className="break-all text-zinc-100">{user.email}</strong>
      </p>
      {offline && (
        <p role="status" className="text-sm text-amber-300">
          Sin conexión con el servidor: se usa tu última sesión.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-zinc-950 p-3 text-sm" role="status" aria-live="polite">
        <span className="min-w-0 flex-1">
          {status === 'syncing' && <span className="text-zinc-300">Sincronizando…</span>}
          {status === 'idle' && (
            <span className="text-emerald-400">{lastSyncAt ? `Sincronizado ${ago(lastSyncAt)} ✓` : 'Tus datos se guardan en tu cuenta.'}</span>
          )}
          {(status === 'offline' || status === 'error') && <span className="text-amber-300">{error}</span>}
        </span>
        <button type="button" className="btn" disabled={status === 'syncing'} onClick={() => void syncNow()}>
          Sincronizar ahora
        </button>
      </div>

      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void signOut().finally(() => setBusy(false))
        }}
      >
        Cerrar sesión
      </button>
    </section>
  )
}
