import { useEffect, useRef, useState, type FormEvent } from 'react'
import { resetPassword, verifyEmail } from './authApi'
import { useAuth } from './AuthContext'
import type { EmailLink } from './emailLink'

const MIN_PASSWORD = 10

const goHome = () => window.location.assign('/')

/** Pantalla a la que lleva el enlace del correo. Funciona con o sin sesión iniciada. */
export function EmailLinkPage({ link }: { link: EmailLink }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <header>
        <h1 className="screen-title text-center">GymTrack</h1>
      </header>
      {link.kind === 'verify' ? <VerifyEmail token={link.token} /> : <ResetPassword token={link.token} />}
    </main>
  )
}

type VerifyState = { kind: 'working' } | { kind: 'login' } | { kind: 'done' } | { kind: 'error'; message: string }

const toState = (r: Awaited<ReturnType<typeof verifyEmail>>): VerifyState =>
  r.ok ? { kind: 'done' } : r.loginRequired ? { kind: 'login' } : { kind: 'error', message: r.error }

function VerifyEmail({ token }: { token: string }) {
  const [state, setState] = useState<VerifyState>({ kind: 'working' })
  // StrictMode ejecuta los efectos dos veces en desarrollo: el enlace es de un solo uso y no debe gastarse dos veces.
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    void verifyEmail(token).then((r) => setState(toState(r)))
  }, [token])

  if (state.kind === 'login') return <LoginToVerify token={token} onResult={setState} />

  return (
    <section className="card space-y-4" aria-live="polite">
      {state.kind === 'working' && <p role="status">Confirmando tu correo…</p>}
      {state.kind === 'done' && (
        <>
          <h2 className="text-lg font-semibold">Correo confirmado</h2>
          <p className="text-sm text-zinc-300">Listo: si algún día olvidas tu contraseña, podrás recuperarla desde este correo.</p>
        </>
      )}
      {state.kind === 'error' && (
        <>
          <h2 className="text-lg font-semibold">No se pudo confirmar</h2>
          <p role="alert" className="text-sm text-amber-300">
            {state.message}
          </p>
          <p className="text-sm text-zinc-400">Entra a la app y pide un correo nuevo desde Ajustes → Cuenta.</p>
        </>
      )}
      {state.kind !== 'working' && (
        <button type="button" className="btn btn-primary w-full" onClick={goHome}>
          Ir a GymTrack
        </button>
      )}
    </section>
  )
}

/** El enlace se abrió sin la sesión de esa cuenta (otro navegador o dispositivo): se pide entrar para confirmar. */
function LoginToVerify({ token, onResult }: { token: string; onResult: (state: VerifyState) => void }) {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    const failed = await signIn(email, password)
    if (failed) {
      setBusy(false)
      return setError(failed)
    }
    const next = toState(await verifyEmail(token))
    setBusy(false)
    if (next.kind === 'login') return setError('Este enlace es de otra cuenta. Entra con el correo al que llegó.')
    onResult(next)
  }

  return (
    <form className="card space-y-4" onSubmit={(e) => void submit(e)} noValidate>
      <h2 className="text-lg font-semibold">Inicia sesión para confirmar tu correo</h2>
      <p className="text-sm text-zinc-300">
        Usa la cuenta del correo donde recibiste este enlace. Si tú no la creaste, cierra esta página.
      </p>
      <div>
        <label htmlFor="verify-email" className="label">
          Correo
        </label>
        <input
          id="verify-email"
          type="email"
          className="input"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="verify-password" className="label">
          Contraseña
        </label>
        <input
          id="verify-password"
          type="password"
          className="input"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-200">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? 'Confirmando…' : 'Entrar y confirmar'}
      </button>
      <button type="button" className="btn btn-ghost w-full" onClick={goHome}>
        Volver al inicio
      </button>
    </form>
  )
}

function ResetPassword({ token }: { token: string }) {
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (password.length < MIN_PASSWORD) return setError(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`)
    setError(null)
    setBusy(true)
    const r = await resetPassword(token, password)
    setBusy(false)
    if (r.ok) setDone(true)
    else setError(r.error)
  }

  if (done) {
    return (
      <section className="card space-y-4" aria-live="polite">
        <h2 className="text-lg font-semibold">Contraseña cambiada</h2>
        <p className="text-sm text-zinc-300">Por seguridad cerramos tus sesiones abiertas. Inicia sesión con la contraseña nueva.</p>
        <button type="button" className="btn btn-primary w-full" onClick={goHome}>
          Iniciar sesión
        </button>
      </section>
    )
  }

  return (
    <form className="card space-y-4" onSubmit={(e) => void submit(e)} noValidate>
      <h2 className="text-lg font-semibold">Elige una contraseña nueva</h2>
      <div>
        <label htmlFor="reset-password" className="label">
          Contraseña nueva
        </label>
        <div className="relative">
          <input
            id="reset-password"
            type={show ? 'text' : 'password'}
            className="input pr-20"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby="reset-hint"
          />
          <button
            type="button"
            className="absolute inset-y-0 right-0 min-w-11 cursor-pointer rounded-r-lg px-3 text-sm font-medium text-zinc-300 hover:text-zinc-100"
            aria-pressed={show}
            onClick={() => setShow((s) => !s)}
          >
            {show ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>
        <p id="reset-hint" className="mt-1 text-xs text-zinc-400">
          Mínimo {MIN_PASSWORD} caracteres.
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-200">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? 'Guardando…' : 'Cambiar contraseña'}
      </button>
      <button type="button" className="btn btn-ghost w-full" onClick={goHome}>
        Volver al inicio
      </button>
    </form>
  )
}
