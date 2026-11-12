import { useState, type FormEvent } from 'react'
import { SegmentedControl } from '../components/SegmentedControl'
import { useAuth } from './AuthContext'
import { requestPasswordReset } from './authApi'

type Mode = 'login' | 'register'

const MIN_PASSWORD = 10
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** Pantalla de acceso: obligatoria antes de usar la app. */
export function AuthPage() {
  const { signIn, signUp, offline } = useAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [forgot, setForgot] = useState(false)

  const register = mode === 'register'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!EMAIL.test(email.trim())) return setError('Escribe un correo válido.')
    if (register && password.length < MIN_PASSWORD) return setError(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`)
    if (!register && password.length === 0) return setError('Escribe tu contraseña.')
    setError(null)
    setBusy(true)
    const message = await (register ? signUp : signIn)(email.trim(), password)
    setBusy(false)
    if (message) setError(message)
  }

  const changeMode = (next: Mode) => {
    setMode(next)
    setError(null)
  }

  if (forgot) return <ForgotPassword initialEmail={email} onBack={() => setForgot(false)} />

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <header>
        <h1 className="text-3xl font-bold text-emerald-400">GymTrack</h1>
        <p className="mt-1 text-zinc-400">Tus comidas y entrenamientos, guardados en tu cuenta.</p>
      </header>

      <SegmentedControl
        ariaLabel="Acceso"
        value={mode}
        options={[
          { value: 'login', label: 'Iniciar sesión' },
          { value: 'register', label: 'Crear cuenta' },
        ]}
        onChange={changeMode}
      />

      <form className="card space-y-4" onSubmit={(e) => void submit(e)} noValidate>
        <div>
          <label htmlFor="auth-email" className="label">
            Correo electrónico
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            className="input"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={error !== null && !EMAIL.test(email.trim())}
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="label">
            Contraseña
          </label>
          <div className="relative">
            <input
              id="auth-password"
              name="password"
              type={show ? 'text' : 'password'}
              className="input pr-20"
              autoComplete={register ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby={register ? 'auth-password-hint' : undefined}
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
          {!register && (
            <button type="button" className="mt-2 cursor-pointer text-sm font-medium text-emerald-400 underline-offset-2 hover:underline" onClick={() => setForgot(true)}>
              ¿Olvidaste tu contraseña?
            </button>
          )}
          {register && (
            <p id="auth-password-hint" className="mt-1 text-xs text-zinc-400">
              Mínimo {MIN_PASSWORD} caracteres. Se guarda como un hash seguro: nadie puede leerla.
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-200">
            {error}
          </p>
        )}
        {offline && !error && (
          <p role="status" className="rounded-lg bg-zinc-800 p-3 text-sm text-zinc-300">
            Sin conexión con el servidor. Necesitas internet para iniciar sesión.
          </p>
        )}

        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? (register ? 'Creando cuenta…' : 'Entrando…') : register ? 'Crear cuenta' : 'Iniciar sesión'}
        </button>
      </form>

      <p className="text-center text-xs text-zinc-400">
        Una vez iniciada la sesión, la app sigue funcionando sin internet.
      </p>
    </main>
  )
}

function ForgotPassword({ initialEmail, onBack }: { initialEmail: string; onBack: () => void }) {
  const [email, setEmail] = useState(initialEmail)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!EMAIL.test(email.trim())) return setError('Escribe un correo válido.')
    setError(null)
    setBusy(true)
    const r = await requestPasswordReset(email.trim())
    setBusy(false)
    if (r.ok) setSent(true)
    else setError(r.error)
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <header>
        <h1 className="text-3xl font-bold text-emerald-400">GymTrack</h1>
        <p className="mt-1 text-zinc-400">Recupera el acceso a tu cuenta.</p>
      </header>

      {sent ? (
        <section className="card space-y-3" aria-live="polite">
          <h2 className="text-lg font-semibold">Revisa tu correo</h2>
          <p className="text-sm text-zinc-300">
            Si hay una cuenta con <strong className="break-all text-zinc-100">{email.trim()}</strong>, te enviamos un enlace para elegir una contraseña nueva.
            Caduca en 30 minutos. Si no lo ves, mira en spam.
          </p>
          <button type="button" className="btn btn-primary w-full" onClick={onBack}>
            Volver a iniciar sesión
          </button>
        </section>
      ) : (
        <form className="card space-y-4" onSubmit={(e) => void submit(e)} noValidate>
          <div>
            <label htmlFor="forgot-email" className="label">
              Correo de tu cuenta
            </label>
            <input
              id="forgot-email"
              type="email"
              className="input"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={error !== null}
            />
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-red-950 p-3 text-sm text-red-200">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy ? 'Enviando…' : 'Enviar enlace'}
          </button>
          <button type="button" className="btn btn-ghost w-full" onClick={onBack}>
            Volver
          </button>
        </form>
      )}
    </main>
  )
}
