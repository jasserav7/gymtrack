import { useState, type ReactNode } from 'react'
import { repos } from '../hooks/data'
import { AuthPage } from './AuthPage'
import { readEmailLink } from './emailLink'
import { EmailLinkPage } from './EmailLinkPage'
import { useAuth } from './AuthContext'
import type { AuthUser } from './authApi'

const OWNER_KEY = 'gymtrack:data-owner'

function readOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY)
  } catch {
    return null
  }
}

function writeOwner(id: string): void {
  try {
    localStorage.setItem(OWNER_KEY, id)
  } catch {
    /* sin almacenamiento: se vuelve a pedir la próxima vez */
  }
}

/** Pantalla de carga mientras se comprueba la sesión (casi instantánea con conexión). */
function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-label="Cargando">
      <span className="text-2xl font-bold text-emerald-400">GymTrack</span>
    </div>
  )
}

/**
 * Acceso obligatorio. Los datos de este dispositivo pertenecen a una sola cuenta (la primera que inicia sesión aquí):
 * si entra otra distinta, no se mezclan ni se borran sin avisar.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  // Enlaces de los correos (restablecer contraseña / confirmar correo): funcionan con o sin sesión.
  const [emailLink] = useState(readEmailLink)
  if (emailLink) return <EmailLinkPage link={emailLink} />
  if (status === 'loading') return <Splash />
  if (status === 'anonymous' || !user) return <AuthPage />
  return <OwnerCheck user={user}>{children}</OwnerCheck>
}

function OwnerCheck({ user, children }: { user: AuthUser; children: ReactNode }) {
  // La primera cuenta que entra se queda con los datos que ya hubiera en el dispositivo.
  const [owner] = useState(() => {
    const current = readOwner()
    if (current) return current
    writeOwner(user.id)
    return user.id
  })
  if (owner !== user.id) return <OtherAccountData user={user} />
  return children
}

function OtherAccountData({ user }: { user: AuthUser }) {
  const { signOut } = useAuth()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  const wipe = async () => {
    setBusy(true)
    await repos.data.clearAll()
    writeOwner(user.id)
    window.location.reload()
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 px-4 py-10">
      <h1 className="text-2xl font-bold">Este dispositivo tiene datos de otra cuenta</h1>
      <p className="text-zinc-300">
        Iniciaste sesión como <strong className="break-all text-zinc-100">{user.email}</strong>, pero los datos guardados aquí pertenecen a otra cuenta.
        Para no mezclarlos, elige qué hacer:
      </p>
      <button type="button" className="btn btn-primary" onClick={() => void signOut({ keepData: true })}>
        Cerrar sesión y volver a la otra cuenta
      </button>
      {!confirming ? (
        <button type="button" className="btn" onClick={() => setConfirming(true)}>
          Borrar los datos de este dispositivo y usar esta cuenta
        </button>
      ) : (
        <div className="space-y-3 rounded-xl bg-red-950 p-4">
          <p role="alert" className="text-sm text-red-100">
            Se borrarán las comidas, rutinas y entrenamientos guardados en este dispositivo. Esta acción no se puede deshacer.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy}>
              Cancelar
            </button>
            <button type="button" className="btn btn-danger" onClick={() => void wipe()} disabled={busy}>
              Borrar y continuar
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
