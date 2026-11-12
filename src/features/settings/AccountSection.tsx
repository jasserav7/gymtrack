import { useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { changePassword, resendVerification } from '../../auth/authApi'
import { Modal } from '../../components/Modal'
import { repos } from '../../hooks/data'
import { useSync } from '../../sync/SyncContext'

/** «hace 3 min» a partir de una marca de tiempo. */
function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (s < 45) return 'hace unos segundos'
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  return `hace ${Math.round(s / 3600)} h`
}

type Dialog = { kind: 'logout'; unsynced: boolean; active: boolean } | { kind: 'delete' } | { kind: 'password' } | null

/** Cuenta con la que se inició sesión, estado de la sincronización, cierre de sesión y eliminación de la cuenta. */
export function AccountSection() {
  const { user, offline, signOut, recheck } = useAuth()
  const { status, lastSyncAt, error, syncNow } = useSync()
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [mailState, setMailState] = useState<{ busy: boolean; message?: string; failed?: boolean }>({ busy: false })
  if (!user) return null

  const resend = async () => {
    setMailState({ busy: true })
    const r = await resendVerification()
    if (r.ok && r.alreadyVerified) return void (await recheck())
    setMailState(r.ok ? { busy: false, message: 'Te enviamos un correo. Abre el enlace y vuelve aquí.' } : { busy: false, message: r.error, failed: true })
  }

  // Al cerrar sesión se borran los datos de este dispositivo: antes se comprueba que todo esté en la cuenta.
  const logOut = async () => {
    setBusy(true)
    const active = (await repos.sessions.getActive()) !== undefined
    const synced = await syncNow()
    if (synced && !active) await signOut()
    else setDialog({ kind: 'logout', unsynced: !synced, active })
    setBusy(false)
  }

  return (
    <section className="card space-y-3" aria-labelledby="s-account">
      <h2 id="s-account" className="font-semibold">
        Cuenta
      </h2>
      <p className="text-sm text-zinc-300">
        Sesión iniciada como <strong className="break-all text-zinc-100">{user.email}</strong>
      </p>
      {user.emailVerified === false && !offline && (
        <div className="space-y-2 rounded-lg bg-zinc-950 p-3 text-sm">
          <p className="text-amber-300">Falta confirmar tu correo. Sin eso no podrías recuperar la cuenta si olvidas la contraseña.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" disabled={mailState.busy} onClick={() => void resend()}>
              {mailState.busy ? 'Enviando…' : 'Reenviar correo'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void recheck()}>
              Ya lo confirmé
            </button>
          </div>
          {mailState.message && (
            <p role={mailState.failed ? 'alert' : 'status'} className={mailState.failed ? 'text-amber-300' : 'text-zinc-300'}>
              {mailState.message}
            </p>
          )}
        </div>
      )}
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

      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn" disabled={busy} onClick={() => void logOut()}>
          {busy ? 'Guardando y cerrando…' : 'Cerrar sesión'}
        </button>
        <button type="button" className="btn" onClick={() => setDialog({ kind: 'password' })}>
          Cambiar contraseña
        </button>
        <button type="button" className="btn btn-ghost text-red-300" onClick={() => setDialog({ kind: 'delete' })}>
          Eliminar cuenta
        </button>
      </div>
      <p className="text-xs text-zinc-400">Al cerrar sesión se borran los datos de este dispositivo (siguen en tu cuenta).</p>

      {dialog?.kind === 'logout' && (
        <Modal title="¿Cerrar sesión de todos modos?" onClose={() => setDialog(null)}>
          <div className="space-y-3">
            {dialog.unsynced && (
              <p role="alert" className="text-sm text-amber-200">
                No pudimos enviar tus últimos cambios a tu cuenta (revisa tu conexión). Si cierras sesión ahora, se perderán.
              </p>
            )}
            {dialog.active && (
              <p role="alert" className="text-sm text-amber-200">
                Tienes un entrenamiento en curso. Termínalo y guárdalo primero, o se perderá al cerrar sesión.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className="btn btn-primary" onClick={() => setDialog(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void signOut()}>
                Cerrar y perderlos
              </button>
            </div>
          </div>
        </Modal>
      )}

      {dialog?.kind === 'password' && <ChangePasswordDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete' && <DeleteAccountDialog email={user.email} onClose={() => setDialog(null)} />}
    </section>
  )
}

function DeleteAccountDialog({ email, onClose }: { email: string; onClose: () => void }) {
  const { deleteAccount } = useAuth()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || password.length === 0) return
    setBusy(true)
    setError(null)
    // Si sale bien, la app pasa a la pantalla de acceso y este diálogo desaparece con ella.
    const message = await deleteAccount(password)
    if (message) {
      setError(message)
      setBusy(false)
    }
  }

  return (
    <Modal title="Eliminar cuenta" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <p className="text-sm text-zinc-300">
          Se borrarán la cuenta <strong className="break-all text-zinc-100">{email}</strong> y todos sus datos (rutinas, historial, comidas,
          peso y ajustes) de nuestros servidores y de este dispositivo. <strong className="text-red-300">No se puede deshacer.</strong>
        </p>
        <p className="text-sm text-zinc-400">Si quieres conservar algo, exporta una copia en «Copia de seguridad» antes de continuar.</p>
        <div>
          <label htmlFor="delete-password" className="label">
            Escribe tu contraseña para confirmar
          </label>
          <input
            id="delete-password"
            type="password"
            className="input"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={error !== null}
          />
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-200">
            {error}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-danger" disabled={busy || password.length === 0}>
            {busy ? 'Eliminando…' : 'Eliminar mi cuenta'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

const MIN_PASSWORD = 10

function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (current.length === 0) return setError('Escribe tu contraseña actual.')
    if (next.length < MIN_PASSWORD) return setError(`La contraseña nueva debe tener al menos ${MIN_PASSWORD} caracteres.`)
    setBusy(true)
    setError(null)
    const r = await changePassword(current, next)
    setBusy(false)
    if (r.ok) setDone(true)
    else setError(r.error)
  }

  if (done) {
    return (
      <Modal title="Contraseña cambiada" onClose={onClose}>
        <div className="space-y-4">
          <p className="text-sm text-zinc-300">Listo. Por seguridad cerramos la sesión de tu cuenta en los demás dispositivos; esta sigue abierta.</p>
          <button type="button" className="btn btn-primary w-full" onClick={onClose}>
            Entendido
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title="Cambiar contraseña" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)} noValidate>
        <div>
          <label htmlFor="pw-current" className="label">
            Contraseña actual
          </label>
          <input id="pw-current" type={show ? 'text' : 'password'} className="input" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div>
          <label htmlFor="pw-next" className="label">
            Contraseña nueva
          </label>
          <input
            id="pw-next"
            type={show ? 'text' : 'password'}
            className="input"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            aria-describedby="pw-hint"
          />
          <p id="pw-hint" className="mt-1 text-xs text-zinc-400">
            Mínimo {MIN_PASSWORD} caracteres.
          </p>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" className="size-5 accent-emerald-500" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Mostrar contraseñas
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-200">
            {error}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Guardando…' : 'Cambiar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
