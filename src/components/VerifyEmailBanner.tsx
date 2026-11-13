import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { resendVerification } from '../auth/authApi'

/**
 * Aviso fijo mientras la cuenta no tenga el correo verificado: la app funciona, pero nada se guarda en la cuenta
 * (el servidor rechaza la sincronización). Reenviar el correo se hace desde aquí sin tener que ir a Ajustes.
 */
export function VerifyEmailBanner() {
  const { user, recheck } = useAuth()
  const [state, setState] = useState<{ busy: boolean; message?: string; failed?: boolean }>({ busy: false })
  if (!user || user.emailVerified !== false) return null

  const resend = async () => {
    setState({ busy: true })
    const r = await resendVerification()
    if (r.ok && r.alreadyVerified) return void (await recheck())
    setState(
      r.ok
        ? { busy: false, message: 'Te enviamos un correo. Abre el enlace y vuelve aquí.' }
        : { busy: false, message: r.error, failed: true },
    )
  }

  return (
    <aside
      className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-950/40 p-4"
      aria-label="Confirma tu correo"
    >
      <h2 className="font-semibold text-amber-300">Confirma tu correo para sincronizar</h2>
      <p className="mt-1 text-sm text-zinc-300">
        Tus datos se guardan solo en este dispositivo hasta que verifiques la cuenta. Abre el enlace del correo que te
        enviamos al registrarte y todo se subirá automáticamente.
      </p>
      {state.message && (
        <p role={state.failed ? 'alert' : 'status'} className={`mt-2 text-sm ${state.failed ? 'text-red-300' : 'text-emerald-300'}`}>
          {state.message}
        </p>
      )}
      <button type="button" className="btn btn-primary mt-3" onClick={() => void resend()} disabled={state.busy}>
        {state.busy ? 'Enviando…' : 'Reenviar correo'}
      </button>
    </aside>
  )
}
