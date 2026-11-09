import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'

/** Cuenta con la que se inició sesión y cierre de sesión. */
export function AccountSection() {
  const { user, offline, signOut } = useAuth()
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
